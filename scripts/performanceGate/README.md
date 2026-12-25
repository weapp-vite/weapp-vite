# 性能 CI：PR 冒烟与 Nightly 验收

原生 PR CI 在审批后对相关变更运行 `Performance Smoke`，也可通过 `gh workflow run ci-performance.yml --ref main -f pr-number=<PR 编号>` 单独启动。冒烟只验证冻结的 HEAD 的正确性，目标 10 分钟内完成，Ubuntu / Node 24 job 硬上限 15 分钟。它不准备基线、不计算统计回退、不触发确认。构建产物与 classic/stateful 的连续两次编辑/恢复覆盖原生、Wevu、Tailwind/TDesign 三个模板；自动导入只执行 1、69 个组件的手动/自动配置。启动、操作、完整恢复和 stateful 发布协议断言沿用正常 CLI 驱动，失败保存证据后立即结束。纯文档等无关路径返回“无需冒烟”，重命名同时检查原路径。

`Nightly Performance` 每天北京时间 03:35（UTC 19:35）运行，也可在 Actions 手动填写 `pr-number`。定时和未填写编号的手动运行只检查 main，标签不会自动选择或排队 PR。显式填写 `pr-number` 才将对应 PR 的冻结 HEAD/base 加入完整验收；AI 可执行 `gh workflow run nightly-performance.yml --ref main -f pr-number=<PR 编号>`。Nightly 不作为普通 PR 的必需检查。

`Candidate Performance` 用于要求完整验收先于 PR 的候选提交。维护者显式推送 `codex/performance-candidate/<完整 SHA>` 标签，且标签名中的 SHA 必须等于实际执行提交；合入默认分支后也可手动 dispatch，填写等于所选工作流提交的 `candidate-sha`。仅解析本仓该提交，不查询 main 或 PR 队列，计划标记 `execution: candidate` 并保存触发事件、ref 和完整提交身份，不将候选记录为 main。

候选入口复用同一固定基线、场景清单、27 分片、7/20 对样本、唯一确认和持久去重键，并与 Nightly 共用 workflow 串行队列。重新推送标签或 rerun 不重新采集已有尝试。已有 pending、失败或取消记录继续保留；复用成功记录时重新下载原始运行的计划和全部分片，核对来源并复算，状态或原始证据缺失、过期均不能通过。采集 job 只有读权限，规划和状态发布只在维护者显式选择的本仓候选上运行；发布前核对真实运行事件、仓库、ref、driver/head SHA、登记状态和全部原始分片，不发布 PR 评论。Nightly 的默认分支规划与高权限报告路径保持原有约束。

## 冒烟报告兼容性

PR 生成冒烟报告后，默认分支的发布器负责校验并回写。只要单侧正确性检查的指标、证据格式与恢复判定不变，冒烟报告的 `samplingContract` 保持 `paired-v5-runtime-profile`，`collectorContract` 单独记录实际采集器版本。历史单字段报告继续按已知版本校验。要修改冒烟格式，先将兼容的读取端合入默认分支，再升级写入端。

Nightly 和 Candidate 的完整采样仍按 `policy.samplingContract` 冻结、去重与汇总。冒烟产物不参与完整采样或 5% 判定。

## 固定基线与去重

批准基线在 [policy.json](./policy.json) 中维护，初始为 `e7862e61dd83e3b9e356ac1e176267b31ab298af`，main 与所有 PR（包括 #1076）均使用它。禁止自动滚动到 merge-base、修改基线源码或删除失败场景。更新比较对象必须显式提交策略配置变更。

固定历史基线仅支持 SIGINT/SIGTERM，且样式输出阶段可能在 Vite 已关闭预处理池后重新创建 Sass 编译器。可信驱动只对 baseline 侧与该精确 SHA 启用关闭兼容：完成采样后通过既有 inspector 触发 SIGINT，并等待已加载 Sass 实例的官方 `dispose()`。实例查询扫描完整 JS 堆；URL 发现、连接、查询和 Sass 释放共用 85 秒工作预算，另留 1 秒释放调试保活、4 秒自然退出，总退出窗口仍为 90 秒。实例查询、编译封锁和释放都发生在停止阶段，不预加载模块、不改写基线源码，也不计入耗时或内存样本。停止后再编译、释放异常、非零退出或残留进程仍使采集失败；候选及其他基线维持原 IPC 关闭验收。

可信 planner 一次性解析完整的 driver、baseline、HEAD SHA，按驱动版本中的固定场景清单生成 `performance-plan`。采集只 checkout 已冻结的 SHA，并核验实际 git HEAD 与 OS。驱动变更如果影响初始化方式、计时、样本或场景语义，必须更新 `samplingContract`，不能用版本号不变的驱动变更偷偷重新采样。

`paired-v3-profile-capability` 对已核验的历史基线 `e7862e61dd83e3b9e356ac1e176267b31ab298af` 的 stateful 管线显式记录 `unavailable / historical-stateful-producer-absent`，因为该提交没有 stateful profile producer。只对这个 SHA 的 baseline 侧关闭可选 profile 等待；候选、classic 和其他 SHA 仍启用采集。启动前写入能力身份，每轮样本保留相同元数据，可信汇总按冻结 SHA/runtime 重算并拒绝伪造的能力例外。不可用阶段不伪造编译耗时，产物/patch 超时仍作为采集失败。

旧契约每个基线会话的 16 个编辑/恢复阶段各空等 15 秒，20 对首批加唯一 20 对确认合计空等 160 分钟。取消这些不存在的 profile 等待会改变阶段间隔，因此使用新采样契约创建新尝试，保留旧尝试及不完整结果，禁止混合旧样本。模板内仍使用同一个 dev 会话及原场景顺序，九个逻辑分片、20 对采样及唯一等量确认、各级 deadline 均不变。

`paired-v4-template-consumption` 保留上述 profile 能力规则，并修正 stateful 模板消费者的批次确认顺序。等待真实目标产物期间，单个消费者持续接收并确认发布批次；不再等到目标文件出现后才开始确认。否则前一批等待确认时，后一批产物无法提交，客户端会和发布队列相互等待。目标文件的完整恢复、marker、单调计时及原期限继续生效，消费者出错也会使测量失败。确认时机影响队列等待和 profile 发布边界，因此 v3 原始样本保留且不能混入 v4；固定基线、输入、场景数、配对数和 5% 门槛不变。

`paired-v5-runtime-profile` 修正请求 runtime 与实际执行管线混淆的问题。请求 `stateful-experimental` 的会话可在配置或样式更新后回退 classic；旧采集器继续只匹配 stateful profile，丢弃后续真实 standard 记录，令每轮编辑、恢复分别空等 15 秒，并耗尽 smoke 总采集预算。现在每个编辑和恢复阶段分别记录请求 runtime 与实际管线，按实际管线关联源文件和 profile，保留 stateful 发布协议及完整产物恢复校验。首次触发回退的阶段若没有完整 profile，仍记录缺失、内部耗时未知，不伪造记录、不用 wall 耗时填充，也不关闭候选采集。

自动导入 HMR 的模板标记还可能触发 `native-registration` 回退，导致旧 stateful transport 返回 410。v5 只接受同一开发进程的该原因转换、对应 classic ready、已释放的 stateful 控制产物及通过检查的完整 classic 入口；410 或控制文件缺失本身均不能作为成功证据。每次编辑和恢复继续验证 marker 或对应模式的完整原始产物，并在原始报告保留前后 runtime、回退原因和 ready 核验结果。metric id、样本数和测量边界不变；独立诊断遇到回退仍显式失败，不伪造 stateful 证据。

stateful 初始模板包含用于稳定 CSS 变量运行时的样式绑定槽，classic 会正常移除这些槽，因此跨模式恢复不能直接与 stateful 初始字节比较。v5 在首次 source mutation 前，用被测 checkout 的公开 `wevu/compiler` 对原始源码生成两种模式的内存参考；先要求初始模式参考与真实 emitted WXML 逐字节相等，否则立即失败。仅在严格确认回退后，恢复阶段才选择预先冻结的 classic 参考并做完整字节比较；不会删属性做规范化，也不会从本次恢复产物反推基线。原始报告记录源码、两份参考的 SHA-256/字节数、编译器仓库相对来源/版本和参考准备耗时。该准备位于原测量区间外，仍计入既有 collector 总预算，不新增 CLI 构建，不修改既定源码输入。

减少无效 profile 等待会改变阶段间隔，因此使用 v5 契约，禁止与旧契约样本混合。固定基线、模板和场景顺序、7/20 对采样、唯一等量确认、5% 门槛、15 秒 profile 等待以及所有准备、分片和总 deadline 均不变。本次迁移只验证正确性冒烟，不触发 Nightly / Candidate 完整性能重新采样；正式完整验收仍通过既有显式选择入口运行。

升级时已登记的 v3 / v4 计划可由可信报告器按自身契约完成原状态登记，继续使用原状态键并核验冻结计划、27 个分片及全部原始证据；旧计划不能消费 v5 分片，v5 计划也不能消费旧分片。旧结果不得覆盖同一 HEAD 的 v5 评论。planner 只为当前契约创建尝试，不因支持旧报告而重新采集历史样本。

持久去重键包含 HEAD、baseline、采样契约、模板场景、OS 和配置。planner 先在被测提交上登记 `Performance Nightly / <key>` 状态，再启动只读采集。成功、失败和未完成的旧尝试均复用原运行链接，不依赖会过期的 artifact；取消任务也不会自动重新采样。下一次 schedule 或手动指定同一版本不重置确认次数，GitHub 的原运行 rerun 也不启动采集。只有提交、批准基线或采样契约改变才创建新尝试。旧 artifact 到期后保留运行记录，但不能把已丢失证据重新宣称为完整验收。

当前 `paired-v6-artifact-inspection` 在单次解析中读取同一载荷的身份与模块图，仅为协议参数建立求值作用域。原来每次拉取会对包含应用工厂的完整脚本重复解析和建立作用域，这部分开销计入发布等待。仍须核对 build、session、query 和批次版本，读取全部图更新后才允许确认。v5 的已登记报告仍可独立汇总，不能与 v6 混用。基线、样本数、场景顺序、恢复条件及门槛保持不变。

## 分片与 deadline

每个目标按三 OS × 九类任务产生 27 个分片：普通构建、三个模板各自的 classic/stateful HMR、自动导入构建、自动导入 HMR。一个工作流最多运行 27 个分片，不在同一 runner 并发跑成对样本。各分片独立准备两份 checkout，并在同一 runner、相同初始化方式下完成首批及所需的唯一确认；失败不取消其他分片。

模板确认只重跑涉及的模板/runtime，保留该模板全部前置场景顺序；自动导入确认在启动子进程前筛选组件数/模式，保留首次、重复、编辑、恢复。内部多执行的前置阶段不成为新的确认候选，确认计划在确认批次启动前落盘。首批每轮交替 baseline→HEAD、HEAD→baseline，确认批次使用相同顺序。

job 硬上限 180 分钟；准备子进程 20 分钟，采集器每侧最多 15 分钟，并受 165 分钟分片总 deadline 约束，为清理和上传留出时间。smoke 的准备最多 6 分钟，采集最多 5 分钟，单侧最多 2 分钟，另受 15 分钟 job 上限约束。这些是超时失败边界，不是缩短真实计时或采样数。进度立即输出目标、配置、轮次、当前侧、SHA 和已用时间，无输出时每 30 秒输出心跳。清理复用进程身份所有权：根句柄退出后撤销其权限，只释放已登记且重新核验启动代次和可执行文件的后代；Windows 精确派发 PID，不使用 `/T`，Unix 逐个释放已核验进程。日志持续落盘，每侧保存 checkpoint。异常退出和缺失报告均保留为失败证据。

取消或无法确认资源终结时，checkpoint 同时保留已有样本和结构化 `stop`，立即停止后续侧、轮次及确认批次。普通局部 HMR 错误在资源清理完成后仍沿用原采集与唯一确认策略。首错和独立清理错误同时保留，不以盲杀或后续采集覆盖现场。

## 完整验收不变

- 每个模板的首次、重复构建分别采集 7 对。首次清理项目输出；重复保留输出，两次都新建 CLI 进程，不声称清空 OS 缓存。
- classic 和 stateful 的每个 HMR 场景分别采集 20 对。每对新建 dev 会话，在会话中分别保留首次编辑、恢复、连续编辑和恢复；以真实可达产物确认完成，不选两者中的较快值。
- 自动导入保留 1、20、50、69 个组件（当前解析表共 69 个；旧驱动请求 100 时实际也只覆盖 69 个），分别比较两份提交的手动注册和自动导入。支持文件保持正常配置。同提交的自动导入开销单列，并保留 25% 且 200 ms 的既有功能预算。
- CLI 日志先移除 ANSI，再提取内部构建时间。端到端耗时、CLI 内部、CLI 外部、可用的 compiler profile 分别保留；缺失 profile 不用端到端数字冒充。
- 构建 RSS 是采样到的进程树峰值；HMR RSS 和堆为 dev 进程 GC 后的快照。RSS 不等同于堆，也不宣称离散采样捕获了瞬时真实峰值。

所有同配置跨提交场景使用中位数比较。当前减基线，正数表示成本增加。超过 5% 的场景只执行一次固定等量确认：两批都超过阈值则失败；确认回到阈值内则标为不稳定，同样失败。没有绝对毫秒豁免，也不自动重试到通过。P95 和成对增量保留在 JSON 中，不用整体平均值抵消个别场景退化。

构建、两种 HMR 和自动导入分别采集。单个 HMR 场景失败时保留同轮其他已完成场景，继续固定轮数的采集，不为失败场景伪造时间；进程级故障则停止该类别，继续其他独立类别，并对完整且越线的类别执行规定的唯一复核；总门禁仍然失败。这样基线 HMR 出错不会掩盖已发现的构建回退。

模板基准保留正常的侧车文件监听，两侧使用相同的 120 ms 输入轮询与 25 ms 输出确认轮询。恢复模板、样式和 JSON 时必须匹配编辑前的完整产物，不能把暂时清空文件或标记消失当作恢复完成。脚本按实际可达模块和 stateful 发布协议确认，不比较会随 HMR 变化的版本字段。JSON 使用合法展示字段作为标记，不改写 sitemap 依赖路径。

计时前发现并冻结两侧模板和场景清单。缺少模板、runtime、编辑/恢复阶段、有效样本，或基线、产物检查、关闭进程失败，均不可通过。独立完整性检查从原始样本重算结论，不只读取保存的 `gate.status`。每侧完成后落盘 checkpoint，失败不会抹去已采集数据。

驱动 checkout 与被测 baseline/head 分别准备依赖，后两者的构建不能补齐驱动自身的 `dist`。collector 在准备开始前就会静态加载清理，因此进程身份检查独立为只依赖 Node 与 `execa` 的模块，保留原查询、预算和 `host` 导出兼容边界；启动闭包回归确认不会经过 DevTools 目标解析或工作区包的未构建入口。其他 driver 运行时依赖仍在计时外按 pnpm 闭包准备，不构建 IDE CLI、被测 CLI 或模板，不改变采样契约。

构建计时外记录每一轮的页面集合、模板内容和 app/页面配置摘要，跨提交不一致或缺少证据时标为不可比较，不能将少发页面/模板误判为变快。JSON 只忽略键顺序；模板不忽略内容或属性差异。JS 检查实际文件存在且非空，语义由既有构建/运行时回归保障，不绑定压缩变量名或 chunk hash。

## 报告与权限

内部报告增加 `schemaVersion: 2` 与 `purpose: smoke | full`。smoke 明确写入 `fullAcceptance: not-run`，不含 `gate`；完整分片附带目标 PR、baseline/head/driver SHA、OS、分片、采样契约、场景清单、首批和唯一确认执行计划。既有历史报告格式与读取入口继续保留。

最终汇总要求每个目标的 27 个预期分片齐全，逐项校验身份、场景、轮次唯一性、交替顺序和产物证据，并从原始样本重算门禁，不能信任上传的 `gate.status`。任一分片、SHA 或生命周期证据缺失均不能通过。报告按 OS 和场景逐行展示，🔴 标记回退、不稳定或不完整，🟢 标记已通过场景的耗时下降；同提交自动导入启用成本单列。

完整分片的 JSON、Markdown 与日志增加诊断：`runtimeSummary` 将冻结计划请求的 HMR runtime 与原始 `runtimeBefore`、`runtimeAfter`、`profilePipeline` 分开，按首批/确认、baseline/optimized 统计每个场景阶段的产物观测数；历史报告缺失字段记为 `unknown`，不从请求值或 profile 可用性推断实际管线。`failureReasons` 区分跨提交结论、采集失败所属侧/轮次、采集停止和功能预算所属侧。可信汇总从已校验的原始采样和重算的门禁、预算重新生成诊断，不采信上传的派生字段；基线侧采集失败、功能预算越线和安全回退的原判定均保留，诊断不改变采样、基线、门槛或退出语义。

所有执行被测代码的 job 只有 `contents: read`，checkout 不保留凭据，不注入写权限 token 或业务 secrets。planner 的提交状态登记和 `workflow_run` 评论分别在可信任务中完成；高权限报告任务只 checkout main，以 Node 24 直接执行只依赖核心模块的脚本，不安装/执行 PR 的报告代码。报告重新校验来源运行、冻结计划、可信状态登记和原始分片。手动 PR 运行另上传 `pr-context`，分别记录可信调度 SHA 与被测 head/base；报告核对实际 run id、默认分支、事件和固定上下文，不能把 dispatch 的 main SHA 当作 PR HEAD。发布 PR 评论前两次检查最新 HEAD/base，过期结果只留在历史提交状态和 artifact，不覆盖当前 PR。

PR 评论明确区分正确性冒烟与完整性能“未运行（需手动启动） / 运行中 / 已完成”；成功采集、smoke 通过或 GitHub 没有 required 元数据都不代表通过 5% 门禁。

## 验证与迁移

```sh
pnpm exec vitest run scripts/performanceGate scripts/benchmarkTemplatesHmr scripts/benchmarkTemplatesPerformance/measuredBuild.test.ts scripts/pr-actions/performance-comment-workflow.test.ts
```

定向测试覆盖触发与权限边界、队列/去重、启动前配置过滤、交替串行顺序、重复/缺样本/错误身份、三 OS 缺分片、smoke 与完整结论隔离、进程 deadline/退出失败/Windows 清理以及过期 PR HEAD。此类编排测试不属于正式性能验收。Nightly 和其高权限报告入口必须合入默认分支后才生效；提交合并前的正式验收只通过维护者显式选择的候选入口，不改变 Nightly 的可信来源。

PR #1076 原有 Windows/macOS 唯一采集在结束并保全证据后才推送迁移，不能用新工作流取消它们。既有回退、不稳定和固定基线 Wevu sitemap 缺陷继续保留；迁移执行时机不代表 #1076 达到 5% 要求。

旧诊断入口 `scripts/performanceGate/index.ts` 保留。其缩短轮次开关只能用于诊断，完整判据仍要求 7/20 对，不得把诊断结果作为 Nightly 验收。

维护范围：新增编排按契约、调度、进程、采样、汇总与发布拆分，单个新增文件低于 300 行。既有超过 300 行的 `compare-templates-performance.ts`、`benchmark-templates-hmr.ts` 和两个自动导入脚本只增加准备导出、入口保护、配置筛选、fail-fast 与证据 checkpoint；沿用原初始化/生命周期实现，避免在迁移同时重写采集语义。本次不改产品 API，无产品 changeset 或脚手架联动。
