# 2026-12-16 依赖升级与 Rolldown HMR 协议迁移

## 范围与版本决策

本轮扫描 313 份 manifest 和 catalog 输入，查询 285 个注册表依赖条目。升级可兼容的稳定版本，并同步锁文件、脚手架模板 catalog、Rust 依赖及发布变更说明。用于测试历史输入的 fixture 与公开 peer 支持范围按各自语义保留。

编译工具链使用以下精确版本。

| 依赖 | 版本 | 配对约束 |
| --- | --- | --- |
| Vite | 8.4.4 | 使用 Rolldown 1.5.0，迁移工作区 watcher ready 补丁 |
| Rolldown | 1.5.0 | catalog 与 override 统一，公开包树仅一个版本 |
| tsdown | 0.23.10 | 与 Rolldown 1.5.0 配套 |
| rolldown-plugin-dts | 0.31.2 | 与 Rolldown 1.5.0 配套 |
| Vite+ | 1.11.0 | 脚手架和独立消费者共用配对配置 |
| @voidzero-dev/vite-plus-core | 8.4.4000 | 使用该宿主导出的内置引擎及 runtime |
| Vitest 及配套测试包 | 5.1.2 | 保持测试包版本一致 |
| TypeScript | 6.0.3 | 两个 catalog 均精确固定 |
| Oxc | 0.163.0 | JavaScript 类型与 Rust crate 同步升级 |

Vite+ 配对依据 [v1.11.0 官方发布记录](https://github.com/voidzero-dev/vite-plus/releases/tag/v1.11.0)。公开 Rolldown 的单版本检查不覆盖 Vite+ 私有引擎的版本身份，后者通过实际宿主导出解析和独立消费者验证。

其余升级覆盖 Babel、AI SDK、Devframes、Vue 语言工具、Playwright、Inquirer、Oxfmt 和日常构建工具。Devframes 主包及间接插件同时更新至 1.5.0，避免旧插件精确 peer 与新版主包冲突。

### 保留与待迁移项

- TypeScript 7.0.2 暂缓。当前 `@volar/typescript@2.4.33` 要求 TypeScript <7，仓库还直接使用旧编译器 API。按本轮确认的策略保留 6.0.3。
- `vite-tsconfig-paths` 保留并精确固定已有的 7.0.0-rc.3。稳定版 6.1.1 会重新引入 tsconfck 的 TypeScript 6 peer 冲突。VitePress 保留已有 2.0.0-alpha.21 基线。
- 原有三项 peer 告警仍存在。socket-io-chat 的 GraphQL 17 超出 graphql-request 的 14–16 声明，网站 Mermaid 12 与 VitePress 2 超出 vitepress-plugin-mermaid 的声明。这些版本在升级前已存在，本轮保留并记录，未通过放宽 peer 检查掩盖。
- 原生优化路径继续保持既有启用策略，未扩大默认使用范围。

## HMR 根因与实现

[PR #1491 的问题评论](https://github.com/weapp-vite/weapp-vite/pull/1491#issuecomment-7759547313)描述了 Ubuntu 和 Windows 下 `wv stateful-dev` 启动时的 `engine.registerClient is not a function`。

原调用方按旧协议注册客户端，但 Vite 8.4.4 实际解析到的 Rolldown 1.5.0 已移除 `registerClient`，改为 `Changed` 通知和 `renderPatch` 拉取。顶层 Rolldown 版本无法代表 Vite 的嵌套引擎，Vite+ 也有独立的引擎导出。

本轮修复包含以下边界。

- 从实际 Vite 宿主解析 DevEngine、原生输出写出入口和基础 runtime，支持嵌套安装及 Vite+ alias，禁止加载失败后回退到另一套引擎。
- 通过能力检测兼容新拉取协议与旧注册协议，按构建代次处理通知、模块工厂补全和运行时就绪。
- 通过现有 bundler 发布队列串行交付补丁，独立确认发布、执行与释放。客户端替换、完整重建及关闭时取消过期请求。
- 将异步更新完成屏障传递到 headless transport、模拟器 fixture 与浏览器测试，继续验证原页面和组件状态语义。
- 适配 Vite 8.4 的顶层 tsconfig 选择，保留用户显式指定的底层配置路径。

该修复与 PR #1491 的 Windows 监听路径规范化分开验证。相同启动回归在旧实现下失败，迁移后通过。现有 transport 用例扩展覆盖过期会话、关闭取消和串行交付，原有状态、产物与生命周期断言继续保留。

实现期间同步主线至 `90df5eabd`，保留主线动态引用共享模块和 CI 隔离修复。主线为避开同一协议问题，临时将独立消费者的 Vite 固定为 8.4.3。本轮移除这条限制，Vite 消费者直接使用候选发布包声明的版本，独立 `wv` 消费者使用自身依赖树，Vite+ 继续使用精确配对配置。

扩展已有 `consumerToolchains.test.ts`，验证发布包声明会进入消费者安装且没有额外宿主 override，覆盖精确 8.4.4 和已有范围输入。相同用例在保留临时限制的实现上出现 5 项预期失败，移除限制后通过。同步后的相关 4 个测试文件共 70 项测试通过，33 项依赖构建重新完成。

同步主线至 `d0eb5dad0` 后，保留新增的引擎启动保护，将其能力判断扩展为支持 `renderPatch` 或 `registerClient`。现有 Rolldown 宿主用例在原保护条件下出现 1 项预期失败，修正后与缺少两种协议时禁止启动、关闭恢复的生命周期用例一起验证。同步更新主线临时版本固定的 changeset，避免发布说明继续引导使用旧版本。

## 验证记录

大范围包测试、公开类型和专项 runtime 验证在同步主线前完成。同步主线后，重新执行上述 70 项相关测试和 33 项依赖构建，重新打包验证 Vite 与 Vite+ 两套隔离消费者，并对最终工作区执行 quick 和冻结安装检查。下表保留各入口实际覆盖的范围。

| 验证范围 | 本轮结果 |
| --- | --- |
| 包构建 | 33/33 任务通过 |
| HMR 与相关包测试 | 598 个文件、7,087 项测试通过 |
| 原生相关测试 | 9 个文件、189 项测试通过 |
| 公开类型验证 | 95/95 任务通过 |
| weapp-vite 源码类型检查 | 通过 |
| create-weapp-vite | 构建、类型检查及 29 个文件、399 项测试通过 |
| Rust/Oxc | 更新后 cargo check 通过 |
| stateful headless 专项 | 10 项测试通过 |
| 模拟器浏览器专项 | 10 个文件、18 项测试通过 |
| 真实 DevTools stateful HMR 专项 | 10/10 项测试通过，严格模式下捕获 47/47 个 DOM 检查点 |
| 共享 IDE 启动约束 | 238 个文件检查通过 |
| Vite 独立 tarball 消费 | 同步主线后重新打包，严格安装、公开导出、构建、开发更新和样式恢复通过 |
| Vite+ 1.11.0 独立 tarball 消费 | 同步主线后重新打包，严格安装、公开导出、构建及 classic/stateful 更新与恢复通过 |
| 锁文件与生成数据 | frozen install、catalog 同步及 Rolldown 单版本检查通过 |
| 最终 quick | 同步主线后 71/71 项适用任务通过，整体状态为 `partial` |

真实 DevTools 专项使用 Stable `2.02.2612010`，运行时观察到的 IDE 版本同为 `2.02.2612010`，基础库为 `3.16.3`。官方版本查询时间为 `2026-12-16T08:31:58.090Z`，依据[微信开发者工具官方版本配置](https://devtools.wxqcloud.qq.com.cn/WechatWebDev/nightly/versions/config.json)，所选安装与官方 Stable 一致。

该专项仅使用一个受管项目窗口，通过 `reLaunch` 复用页面。47 个 DOM 检查点均完成，无验收错误和 case violation。补丁执行期间存在 Rolldown 模块重复执行警告，严格套件仍通过，不能表述为无警告。结束后取得原生窗口关闭和 webContents 销毁证据，官方 `quit` 成功，所选安装进程、登记端口和机器租约均已终结。本轮未保留宿主峰值 RSS 样本，专项通过不补足正式资源矩阵。

首次真实 IDE 入口在测试收集前遇到构建产物解析错误，没有执行 runtime 断言。补齐依赖构建后完整重跑通过，首次失败证据继续保留。

同步主线前后的串行 quick 检查均为 71/71 项适用任务通过，整体按验证器职责记录为 `partial`。此前一次 quick 在另一构建并行运行时遇到共享 dist 解析失败，后续串行重跑通过，保留首次失败且不据此认定唯一根因。完整消费者、公开类型和 runtime 由各自独立入口验证，quick 的 `partial` 不代表全仓门禁通过。

### 现有验收例外

Vite 的五项必需产品契约通过，完整六项清单中的 Web optimizer 关闭仍留下 `deps_temp_*`。结果为 `accepted-with-waivers`，例外仅适用于 Vite 8.4.4 / Rolldown 1.5.0，不扩展到 Vite+ 内置引擎。Rolldown 七项产品契约通过。

正式内存与连续构建资源矩阵仍处于已有例外范围，尚未完成。本轮没有声称修复 optimizer 清理、原生引用生命周期或内存增长。详见[编译器资源验收边界](../../patches/compiler-memory.md)。

本地结果不代替 Linux、Windows、macOS 的 CI 矩阵。全仓完整真实 IDE 验收按仓库约定在合并后的干净主线执行，专项结果仅覆盖本轮改动。

### 原生 PR CI 的采集协议回归

首次原生 PR CI 在性能正确性 smoke 的 Vue 脚本场景超时。保留的失败产物包含 Rolldown 1.5 `Changed` 通知，但缺少当前源码标记。采集客户端仍按旧协议等待通知中直接携带工厂，没有消费新协议的拉取载荷。

采集客户端现从实际编译产物读取模块图，复用 Vite 宿主配套 runtime 的集合编码，完成拉取、载荷身份核对和消费确认后才推进版本。应用工厂不会在采集过程中执行，这些确认仅证明产物消费，不构成真实宿主执行证明。旧基线保留直接发布路径，现有标记、完整产物、超时与取消断言均保留。

扩展采集客户端回归测试，覆盖新协议消费、旧协议兼容、过期载荷和取消。相同用例在修复前出现 3 项预期失败，修复后 4 项通过，随后补充构建身份切换测试，合计 5 项通过。相关采集工具共 70 个文件、693 项测试通过（身份切换用例另行验证），改动文件 lint 通过。原失败的 Vue 脚本场景在 stateful 模式下独立重跑完成编辑和恢复，随后模板全部 5 个场景各完成两轮编辑和恢复。

随后完整运行与 CI 相同的性能正确性 smoke，9 个采集阶段、126 项指标通过。该入口不计算性能提升门禁，完整性能与资源验收仍未运行。

### 原生 PR CI 的 tsconfig 契约更新

覆盖率分片发现 5 个测试文件中的 6 条断言依赖旧版的配置加载失败行为。新版自动发现会跳过无关项目引用，可恢复的缺失配置诊断进入 `warnings`。在相同 fixture 上确认旧断言全部失败后，更新这些用例，保留显式配置路径、依赖图扫描、JSONC 继承链修正、语法错误和转换结果的验证。

Vue 转换增加类字段断言，验证相关配置对实际输出的影响。source coverage 用例核对禁用自动配置发现时的配置文件列表。临时配置继承链在修正前后分别使用独立 Vite 配置，匹配先修正 fixture 再首次加载的生产顺序，避免复用旧诊断缓存。缺失继承配置仍必须产生 `TSCONFIG_ERROR`，修正后要求无警告且选中目标配置。

本地重跑这 5 个文件及相邻的 Vue 配置保护用例，合计 6 个文件、22 项测试通过。上述调整没有删除用例、降低覆盖率阈值或修改生产配置来回避失败。完整覆盖率分片及跨平台结果继续由当前候选提交的原生 CI 验证。

发布检查同时指出 VSCode 扩展缺少 changeset。扩展会打包本轮升级的 Babel、语言服务和格式化依赖，因此将其补入依赖升级的 patch 发布清单，保留现有发布检查。
