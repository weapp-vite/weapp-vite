# PR CI 人工批准与手动诊断

新建 PR、推送新提交和重新打开 PR 时，`PR CI` 会在 PR 的 Checks 区域出现，并等待人工批准。等待审批期间不分配 runner，不 checkout、不安装依赖、不启动构建或测试，也没有持续轮询的报告 runner。

维护者通过批准数量，把有限的并发资源集中到当前关注的少数 PR；已批准的检查保留原有矩阵并行，不增加全局串行锁或固定活跃 PR 上限。AI 只验证用户或维护者选中的 PR，禁止为了“全部跑绿”批量批准无人关注的 PR，也不能批量启动独立手动诊断来绕过准入。

从 PR 检查详情进入这次运行，点击 **Review deployments**，选择 `pr-ci-approval`，再点击 **Approve and deploy**。这个 GitHub 按钮只放行本轮 CI，不会部署生产环境。审批人任意一位批准即可，维护者可以批准自己的运行。

批准后，CI、Policy、E2E 及适用的专项检查会按原有路径条件和系统矩阵运行；各 job 的排队、运行、成功、失败、跳过和取消直接显示在 PR 的原生检查列表中。完整 Nightly Performance 仍须单独手动启动，不随普通 PR 批准运行。

同一 PR 的新提交会取消旧运行并重新等待批准，其他 PR 不受影响。普通 PR 的审批绑定触发事件中的不可变 merge；base 和 head 从该 merge 的有序父提交冻结，文件选择也使用这两个固定提交的比较结果。审批等待期间仅 main tip 或 canonical merge ref 更新，不会把旧运行换测新目标，也不再使 Freeze 阶段失败；PR head、目标分支或仓库身份变化仍拒绝执行。统一入口只上传一份 `pr-context`，普通检查使用固定 merge，性能和体积比较使用固定 head。候选任务只有只读权限，性能评论仍由可信主线独立发布。

关闭 PR 会通过独立的 `pull_request: closed` 工作流取消同一并发组中的旧运行；该工作流只运行固定哨兵 job，不执行候选代码、不占用重型验证 runner。重新打开后需要重新批准。GitHub 取消运行和必要进程清理可能需要短暂收尾；常规检查取消后不再启动后续验证、报告或 artifact 上传。唯一例外是固定的终态结果裁决：拒绝、失败或取消路径仅执行失败状态校验，不 checkout、不安装依赖、不运行候选脚本或上传产物。普通失败仍保留日志和产物，完整 Nightly Performance 的证据策略保持原样。

## 固定快照与合并期新鲜度

### 新鲜度前置检查与 Merge Queue

PR CI 在解析冻结上下文后先执行轻量 preflight。它会检查当前 PR 身份、当前 main tip、canonical merge 以及 changeset 联动规则。`weapp-vite`、`wevu` 或模板发布缺少 `create-weapp-vite` changeset 时，preflight 会在构建前直接失败。若只是 main 在冻结后推进，状态标记为 `STALE_BASE`，不会启动 macOS、E2E 和性能任务；最终 `PR snapshot checks` 会显示失败并提示重新验证。这表示快照过期、检查未执行，不表示 PR 代码测试失败。

冻结快照仍记录本轮实际验证的 `[base, head, merge]`，用于复现和审计。它不因 main 后续推进而被改写。当前主线兼容性由 main 的 Merge Queue 负责，最终检查运行在 GitHub 提供的 `merge_group` 提交上，并使用 `merge_group.base_sha` 与 `merge_group.head_sha` 作为唯一验证边界。只有 `Merge Group Gate` 是合并所需的最终队列检查，`PR snapshot checks` 保持非必需历史证据检查。

Merge Queue 初始采用 FIFO、单个合并组大小为 1。前序 PR 合并后，队列会重新生成后续 PR 的合并组，后续 PR 不会因为旧快照的 base SHA 变化而被误报为代码失败。

普通 CI 成功只证明本轮已批准的 `[base, head, merge]` 快照，不证明它仍基于最新 main。终端 **PR snapshot checks** 汇总本轮冻结选择：批准及 plan 必须成功，选中的 profile 必须成功，未选中的 profile 必须按条件跳过；缺失、失败、取消或意外跳过不能产生成功裁决。`STALE_BASE` 也会失败并提示重验，避免跳过所有选中检查后仍显示通过。文档专用切片也使用同一裁决。终态 job 始终收尾，只有批准且成功规划、未取消的路径才执行 checkout 和完整快照脚本，异常路径只以固定状态检查返回失败。关闭事件仍全部跳过，不分配 runner。该检查保留为 CI 结果，但不再阻止 PR 合并。

终态取消检测使用 GitHub 支持的 `if: cancelled()` 固定失败步骤，不在 `env` 中调用状态函数。修改此 workflow 时必须验证 Actions 的表达式可用位置；YAML 能解析或合成状态测试通过，不代表 GitHub 能接受 workflow。

`main` 的经典分支保护和所有适用的 active ruleset 都不得将 **PR snapshot checks** 设为必需状态检查。该约束记录在 `.github/pr-admission.json` 的 `mergeProtection.forbiddenRequiredStatusCheck`。`pnpm check:pr-admission --live` 会读取经典分支保护和适用规则集，确认这个检查未被强制要求。仓库已有的其他保护规则和必需检查保持原样。权限、网络或 API 响应不完整时，核验结果为未完成，不得记为通过。

main 推进后，已完成的快照结果保留为历史证据。可信完成报告在发布前仍会检查当前 PR/head 和冻结 merge 父提交，不能把旧快照包装成最新基线通过。需要重新验证时必须创建并批准真正的新目标，不能 rerun 旧事件来更换其 SHA。已失败运行也不会因为后来提交了脚本修复而变为成功，应观察修复提交触发的新运行。

启用这套流程还需要在仓库 Settings 的 Rules / Branch protection 中为 `main` 打开 Merge queue，并将 `Merge Group Gate` 设为队列的必需检查，同时移除 `PR snapshot checks` 的必需约束。代码和 `.github/pr-admission.json` 只声明预期配置，不会替代仓库管理员修改远端设置。

Benchmark 证据归档同样认证运行的不可变 invocation 和实际 merge 父提交，不把关联 PR 元数据中的 `base.sha` 当作冻结基线；缺失或被替换的 invocation proof 仍然拒绝。

## 失败重跑

同一快照内的 flaky 或环境性失败，用 `gh run rerun <run-id> --failed` 只重跑失败的 job；默认分支上的报告缺失同理。不要用不带 `--failed` 的全量重跑，也不要新建运行来绕过失败步骤。重跑沿用原事件与冻结 SHA，不会刷新基线，也不会自动获得审批 Environment 的批准——需要重新审批时按提示重新确认，或按审批流程发起新的运行。只重跑失败 job 时，已通过的分片、Node 版本和 Dashboard 证据仍保留在本次运行内：聚合按每个逻辑分片选择该运行内最新的尝试报告，已通过的旧尝试继续有效，冻结的 `prepare` 计划直接复用。

重跑只对"快照仍等于当前 head"的情况有意义：head 已推进时，旧运行的结论不能代表新提交，应等新提交触发的新运行；基线推进后需要重新验证时，走「受保护的原生重验入口」为同一 PR 创建新运行。已失败运行不会因为后续提交了脚本修复而变为成功。

## 受保护的原生重验入口

入口必须先落到默认分支 `main` 才能使用。基线变化后，可从默认分支为当前 PR 创建新的原生 `PR CI` 运行，而不是重跑旧运行或用独立诊断替代原生验证。请求必须固定四个字符串：PR 编号、当前 head SHA、当前 base 分支 tip SHA、GitHub 当前 canonical merge ref SHA；SHA 必须是完整的小写 40 位值。

```bash
gh workflow run ci-pr.yml --ref main -f pr-number=<PR编号> -f head-sha=<当前headSHA> -f base-sha=<当前baseSHA> -f merge-sha=<当前mergeSHA>
```

必须先读取并核对当前 PR、实际 base tip 和 canonical merge ref，且 merge 的有序父提交必须恰为 `[base, head]`。GitHub 尚未生成符合当前基线的候选时，请求不可准入；不会使用旧 base、祖先替代或自行合成候选。base/head/ref 再次变化时，重新读取全部 pins 并新建请求。

调度仅允许默认分支的 branch ref，不允许其他分支或 tag；新运行仍需自己的一次 `pr-ci-approval` 审批，批准前没有 checkout、解析或候选任务。主线控制 SHA 与被测 merge SHA 分开记录，运行标题绑定全部 pins，artifact 不能替代这些绑定。新请求与普通 PR 运行共享 PR 并发组；旧运行保持原有失败记录，不复用旧批准。成功后走同一可信原生完成报告，不发布独立诊断状态。

设置 `run-name` 后，GitHub REST 的 `run.name` 也会随显示标题变化，不是固定的 workflow 名称。原生消费者按服务端的 `.github/workflows/ci-pr.yml` 路径分类，再核对事件、仓库、run/attempt、控制 ref 及标题 pins；不能用固定的 `run.name === 'PR CI'` 拒绝合法运行。静态 `workflow_run.workflows` 仍选择 YAML 中的 workflow 名称。

fork PR 还必须先通过 GitHub 原生外部贡献者 workflow 审核：系统会查找并核验与当前 head 精确绑定的原始 `pull_request` 原生运行，其服务端调用 ref 必须证明对应 PR，且已有真实的 `Approve PR checks` job（等待、运行或完成）。没有该准入凭据时不能通过默认分支调度绕过 `all_external_contributors`；无需增加第五个输入。同仓库 PR 不需要这份额外凭据。该凭据仅证明 GitHub 原生审核已放行，不复用原运行的 Environment 批准；重验仍需自己的一次审批，完成报告也会重新核验凭据。

以上命令仅说明入口，不授权实际调度、审批、合并或发布。

## 审批 Environment

启用入口前，在仓库 **Settings → Environments** 配置 `pr-ci-approval`，将 `sonofmagic`、`daguanren21`、`Airkro` 和 `drayeasy-ray` 设为 required reviewers。允许 self review，关闭管理员绕过，不配置 secrets、等待计时器或分支限制。仅创建同名空 Environment 不会强制人工审批，必须核验 required reviewers 保护规则。当前配置任意一位指定审批人批准即可。

仓库 **Settings → Actions → General** 的 fork PR 审核策略必须为 `all_external_contributors`（所有外部贡献者均需审核），配置后通过 API 回读核验。已有贡献记录的外部账号也不能通过修改 workflow 直接启动 runner。fork PR 需要先通过 GitHub 原生 workflow 审核，再通过本轮 CI 的 Environment 审批。

## 准入规则核验

预期审批配置统一记录在 `.github/pr-admission.json`。修改审批人或其他保护规则时，需要一起更新这份配置并审阅差异。workflow 的 Environment 必须与配置一致。

```bash
pnpm check:pr-admission
pnpm check:pr-admission --live
pnpm check:pr-admission --live --repo weapp-vite/weapp-vite
```

默认命令离线核对当前 checkout 的 workflow：唯一 PR 入口、审批及冻结目标的依赖关系、关闭事件跳过全部任务、PR 并发隔离、完整性能验收独立，以及原生报告只在成功后自动运行。核验保护结构和约定的报告条件，不执行 YAML 中的表达式；改写这些条件时需同步审阅核验逻辑及回归测试。

`--live` 额外通过已登录的 `gh` 查询指定 Environment、fork 审核和 main 的分支保护，分别核对审批人、自行批准、管理员绕过、等待计时器、分支限制及 **PR snapshot checks** 未被设为必需状态检查。省略 `--repo` 时使用当前仓库。所有 API 请求均为 GET，不会批准 PR、调度任务或修改仓库设置；本地 workflow 的核验结果仍属于当前 checkout，不代表远端分支的文件内容。

每项结果输出预期值和实际值。退出码 `0` 表示全部通过，`1` 表示规则偏离，`2` 表示参数、文件、认证、权限或接口问题导致核验未完成。出现 `1` 时，根据具体差异修复 workflow 或前述 GitHub Settings；出现 `2` 时先修复所报问题，线上查询需要能读取这些管理配置的账号权限，不能把未完成核验视为通过。

`test:pr-actions` 包含当前 workflow 的离线核验及回归测试，沿用现有 CI Policy。快照裁决是审批后才启动的只读终端 job，不增加定时任务、审批前入口或候选任务管理权限。线上核验由维护者按需执行。

## 原生运行的完成报告

只有整体成功的原生 `PR CI` 运行会自动发布性能和体积评论报告。失败、取消、拒绝和审批过期不发布这两类报告，但完成报告入口仍会写回 CI 概览（未通过门禁、耗时与重跑提示），结果仍以 PR Checks 为准。

需要为已完成的失败运行补充评论时，从默认分支显式指定运行 ID：

```bash
gh workflow run ci-pr-status.yml --ref main -f run-id=<运行ID>
```

该入口与手动状态回写共用同一个完成报告 workflow，会同时刷新该运行对应的手动 PR 状态。

该入口只生成报告，不重跑验证。下载 artifact 前先核对运行来自本仓库的原生 `PR CI`、已完成、审批与冻结 job 均成功；缺少批准上下文时不发布评论。发布前继续核验冻结提交、真实子 job、分页结果及当前 PR/head/base，拒绝过期提交和旧运行覆盖新结果。自动及手动报告代码来自默认分支，入口改动需合并后再完成线上联动验收。

## 独立手动诊断与历史状态

按需单独重跑某项诊断时继续使用原来的手动入口。它与常规 PR 原生审批流程独立：

在 GitHub 的 **Actions** 页面选择对应 workflow，点击 **Run workflow**，选择 `main`，在 `pr-number` 中填写 PR 编号。原有诊断参数仍然可用。AI 或命令行使用相同入口：

```bash
gh workflow run ci.yml --ref main -f pr-number=123
gh workflow run ci-policy.yml --ref main -f pr-number=123
gh workflow run ci-e2e.yml --ref main -f pr-number=123
```

常规 PR CI 及其原生刷新选中 CI E2E 时，Web Component Behavior 复用 Ubuntu 工作区产物，在 Chromium 执行 Wot UI 和 uview-plus 全组件的移动端与桌面端行为断言。该检查不占用 macOS runner。定时任务继续在 macOS 执行完整 Web 套件与视觉基线比对。

`ci-e2e.yml` 的独立手动完整诊断（`hmr-diagnostic=full`，默认值）包含完整矩阵中的共享编译器宿主、web 项目构建、Firefox/WebKit 冒烟、Web E2E 基线、miniapp 平台、workspace HMR 和 Bun CLI，填写 `pr-number` 后仍验证该 PR 的冻结合并候选。常规 PR CI 及原生刷新根据冻结的变更路径选择各组任务，跳过 Bun CLI。只有 `ci-e2e` 的 `anyJobScopes` 中所有范围都明确未命中时，才整组跳过已匹配路径的 E2E 工作流。范围缺失时保留对应检查，截断的变更清单和基准 PR 保留全部适用范围。定时验证和独立手动完整诊断保持各自的完整矩阵，其他定向诊断保持原有范围。

根据修改范围补充原有专项检查，如 `ci-vite-host-consumer.yml`、`native-addon-correctness.yml`、`ci-tutorial-e2e.yml`、`ci-create-weapp-vite.yml`、`ci-acceptance.yml`、`ci-acceptance-http.yml`、`ci-vscode-extension.yml`、`ci-dimina.yml`、`deploy-website.yml`、`ci-performance.yml` 和 `wevu-runtime-size.yml`。原有 PR 路径条件仍生效，无关修改会在目标解析摘要中说明并跳过对应检查。

每轮运行先解析并固定 PR 的 head/base SHA。普通检查沿用原有 PR 检查的合并候选语义：核对 GitHub 合并候选的两个父提交与固定 base/head 一致，再 checkout 该候选 SHA，构建产物也记录该提交。这样，切换前创建的 PR 也能使用主线新增的 CI 脚本；有合并冲突时先处理冲突，再手动验证。性能和运行时体积比较仍分别 checkout 固定的 PR head 与基线。

主线上的 workflow 调度 SHA 与实际被测 SHA 分别记录。通过运行摘要和 `pr-context` artifact 的 `context.json` 确认 head、base 与 checkout SHA，再核对 PR 当前提交和基线。运行期间更新 PR 或基线后，应重新触发受影响的检查，不能把旧提交的结果计为新提交通过。

独立手动诊断会把 `Manual PR / <workflow 名称>` 状态写到被测 PR 的 head 提交，GitHub 的 pulls 列表和 PR 检查区域因此能显示运行中、成功或失败，并链接到实际运行。状态在目标解析任务获得 runner 并解析 PR 后出现；解析任务尚在排队或 PR 尚未手动验证时，不显示检查状态。路径或分支条件不适用时会显示跳过说明，合并冲突等目标解析失败也会显示错误。

完成状态由可信主线报告任务依据 GitHub 的真实运行结果回写。候选代码任务没有状态写入权限；报告核对首次状态记录与冻结上下文，拒绝把旧运行覆盖到更新的一轮验证。缺少首次状态的历史运行会核对可信解析 job 日志中的 artifact ID、摘要和 checkout 身份，再下载该不可变 artifact。运行中基线变化会标记为需要重新验证；PR head 更新后，旧结果仍归属旧提交。

GitHub 的 PR API 可能保留旧 base 快照；preflight 以实际 base 分支 tip 和 canonical merge 为准。快照落后时标记为 `STALE_BASE`，保留历史证据并跳过重型任务，`PR snapshot checks` 以失败提示重新验证。当前主线兼容性由 Merge Queue 的 `merge_group` 检查负责。

若完成状态回写任务失败，修复后可以单独重新运行报告，无需重跑构建矩阵：

```bash
gh workflow run ci-pr-status.yml --ref main -f run-id=<运行ID>
gh workflow run ci-pr-status.yml --ref main -f pr-number=123
```

`run-id` 和 `pr-number` 二选一。入口会先解析输入模式与来源运行，再只调用对应的发布器：`run-id` 指向原生 PR CI 运行时发布原生报告，指向可信的默认分支手动检查时只同步该运行的状态；`pr-number` 只做状态同步。参数缺失、两者同时提供或运行来源不受信任时任务直接失败，不会先执行一个发布器再被另一个拒绝。同一控制提交上的多次手动检查按来源运行分别回写，不会互相取消。

按 PR 同步会扫描 PR 创建后的手动运行（最多最近 1000 条），为当前 head 补齐每个 workflow 最近一次可信运行的状态，不重新运行构建或测试。历史检查失败会显示失败；旧基线上的成功会显示需要重验。尚未运行的 workflow 不会凭空显示通过。若扫描被截断，任务输出中的 `truncated` 为 `true`，可以用 `run-id` 补同步更早的具体运行。

`pr-number` 留空时，保留各 workflow 原有的独立或全量检查模式；性能冒烟和运行时体积是 PR 专属检查，需要填写编号。PR 网站验证只构建、测试和检查部署产物，生产发布仍由主线触发。

主线定时检查、合并后的发布与网站部署继续运行。夜间性能定时任务只检查主线；需要对指定 PR 做完整性能验收时，显式运行：

```bash
gh workflow run nightly-performance.yml --ref main -f pr-number=123
```

完整性能验收保留既有固定基线、采样范围和重复采样约束。普通 PR 冒烟通过不等于完整性能验收通过。

已有的独立手动运行不会被迁移或自动取消；它们仍使用原有汇总状态。配置生效后，PR 下一次创建、更新提交或重新打开会进入原生审批流程。需要取消旧任务时，先核对具体运行 ID 和归属，不影响其他 PR、定时检查、生产发布和手动诊断。

修改触发配置、PR 上下文或报告流程后，运行 `pnpm test:pr-actions` 校验入口和提交归属合约。CI Policy 同样执行这组回归。

Native Addon Correctness 从调度 `main` 使用可信 driver，读取被测候选的 `packages/ast-native/correctness.manifest.json`。新增 native 能力时，在这份清单中一起增加实际 addon 导出、suite 及最低断言数、需要的 workspace 构建闭包；不再修改 YAML 中的测试列表。候选必须包含 driver 的基础覆盖，构建目标仅允许 `@wevu/compiler...` 和 `weapp-vite...`，用 `--force --concurrency=1` 按单个依赖图重新构建后运行全部声明的 suite。最低断言数用于拒绝部分报告，所有实际断言仍须通过且不能 skip/todo。

缺少清单的旧分支应先合并最新 `main` 并补齐自身能力的清单增量；workflow 会拒绝缺失或缩减覆盖，不自动退回旧测试集合。证据记录实际 tested commit、driver commit、原始 manifest SHA256、构建闭包和执行 suite，同时固定实际加载的候选 addon 二进制及入口的相对路径和 SHA256，前后核对不能替换文件。`binding.json` 与 `summary.json` 继续只输出可移植数据。新增专项测试使用 `pnpm exec vitest run --config scripts/vitest.config.mjs scripts/verify-native-addon-correctness.test.mjs scripts/nativeAddonCorrectness`。
