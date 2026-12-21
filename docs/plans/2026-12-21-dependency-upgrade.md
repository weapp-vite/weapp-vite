# 兼容依赖升级与 CI 修复（2026-12-21）

## 范围与发布意图

从最新 `origin/main` 建立独立维护分支，纳入兼容的 patch/minor，保留公开 peer 范围和 Node 支持线。历史 Issue 输入、vendored upstream、固定性能样本及独立 Release 修复分支保持原样。

本轮初始 outdated 数据按包名、当前版本和候选版本去重，共 64 项，包含 46 项 patch、12 项 minor 和 6 项 major。58 项兼容候选纳入升级。独立 npm runner、Rust 直接依赖及 GitHub Actions 固定 SHA 另行核对。

执行期间复查发现新发布的 Wrangler `4.176.1`，在网站开发工具链中从 `4.176.0` 补充升级，兼容候选合计 59 项。该 patch [更新默认兼容日期、workerd/miniflare 及开发日志显示](https://github.com/cloudflare/workers-sdk/releases/tag/wrangler%404.176.1)。通过正式 `deps:up` 入口完成后，锁文件还将既有兼容范围内的 `qs` 去重到 `6.17.2`。复查全工作区、根依赖和 GitHub Actions 后，其余 outdated 项仍为下列 6 类 major。

catalog、发布包构建依赖与脚手架默认版本会影响消费者，因此为受影响包提供 patch changeset，并联动 `create-weapp-vite` 和 VS Code 扩展。提交类型为 `chore(deps)`。不执行版本准备、发布恢复或合并。

## 主要版本

| 依赖 | 原版本 | 候选版本 |
| --- | --- | --- |
| pnpm | 12.29.0 | 12.30.1 |
| Vite | 8.4.4 | 8.4.5 |
| Rolldown | 1.5.0 | 1.5.1 |
| Vite+ | 1.11.0 | 1.11.1 |
| Vue/compiler | 3.5.47 | 3.5.48 |
| Vue language-core/vue-tsc | 3.4.2 | 3.4.4 |
| Volar | 2.4.33 | 2.4.36 |
| tsdown | 0.23.10 | 0.23.11 |
| rolldown-plugin-dts | 0.31.2 | 0.31.3 |
| weapp-tailwindcss | 5.8.0 | 5.8.2 |
| Tailwind 引擎 | 0.1.9 | 0.1.10 |
| Shiki | 4.6.1 | 4.7.0 |

其余兼容升级覆盖 Babel、AI SDK、MCP SDK、SWC、Vue Router、Playwright 及 Turbo。Vite+ 独立内置 core 为 `@voidzero-dev/vite-plus-core@8.4.4001`，不能用工作区 Vite/Rolldown 的结果替代其消费验证。Vitest 全家桶保留 `5.1.2`。

两个微信数据更新 workflow 的 `peter-evans/create-pull-request` 更新至 v8.1.4 的固定 SHA。`miniprogram-ci@2.1.31` 及现有 Rust 直接依赖未发现新的稳定候选，独立 runner 与 Cargo 文件保持原样。

## 推迟的主版本迁移

| 依赖 | 保留版本 | 已发现候选 | 后续评估重点 |
| --- | --- | --- | --- |
| TypeScript | 6.0.3 | 7.1.2 | Compiler API、语言服务及公开声明 |
| Sass | 1.109.0 | 2.2.0 | 预处理接口及历史语法 |
| Sass Embedded | 1.109.0 | 2.2.0 | 嵌入式协议和进程生命周期 |
| Mermaid | 12.4.1 | 13.0.0 | 官网渲染、安全配置及内容兼容 |
| Rollup | 4.71.1 | 5.1.0 | 插件和声明构建链 |
| @vscode/test-electron | 3.1.0 | 4.0.0 | 扩展宿主测试基础设施 |

## 安全评估

原始 `pnpm audit --json` 共 76 条 advisory，含 7 critical、39 high、26 moderate、4 low。该数值按 advisory 统计，不能作为生产漏洞数量。

升级后复查为 62 条 advisory，含 3 critical、35 high、21 moderate、3 low。减少的 14 条包括 4 条 critical、4 条 high、5 条 moderate 和 1 条 low。该统计仍按 advisory 计数，不代表 62 个独立漏洞或生产受影响项目。

采用限定父依赖及版本的 overrides 处理兼容修复，覆盖 Socket.IO 的 ws、Oxfmt 的 tinypool、COS SDK 的 XML parser、node-gyp、request 的 multipart/query 依赖及 API Extractor 的 semver。`@npmcli/run-script@11.0.1` 声明 `node-gyp@^13.0.0`，因此将该精确依赖边升级到 `node-gyp@13.2.0`，由其采用 `tar@^8.0.2`。该版本与仓库 Node 24/26 支持线一致。

`pacote@22.0.2` 仍声明 `tar@^7.4.3`，按精确父依赖将它固定在 `tar@7.5.24`。尝试强制注入 `tar@8.1.7` 后，真实 `pacote.extract` smoke 失败并报 `TypeError: this.dest.on is not a function`。原因是 tar 8 的 `tar.x()` 返回 Promise，而 pacote 22 仍把返回值当作 event emitter 并调用 `.on('end')` / `.on('error')`。因此撤销 pacote 的跨主版本覆盖。当前 tar v8 advisory 在这个 dev-only repoctl 包管理调用链仍可见，待 pacote 上游迁移 API 后再处理。独立 `minidev@2.2.5` 中的 `tar@6.2.1` 告警也保留在历史开发工具链核查中。

剩余风险必须按实际调用链处理。

- 生产链 `@wevu/a2ui → @a2ui/web_core@0.18.0 → zod@3.25.76` 仍受 [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) 影响。上游仍依赖 Zod 3 与 zod-to-json-schema 3，修复要求 Zod 4，需单独迁移及兼容验证。本轮不将它归为开发 fixture 例外，也不强制 override 跨 major。
- 根开发工具 `minidev@2.2.5` 仍包含旧 request、download、decompress、tar 等链路。[旧 decompress 的目录逃逸告警](https://github.com/advisories/GHSA-mp2f-45pm-3cg9) 无同包修复版，后续应替换或升级工具边界。不得处理不可信归档。
- `apps/vite-native` 的 miniprogram-simulate/PostCSS 7 与 COS SDK/XML parser 4 仍有需要跨 major 的告警。fixture 保持其既有目的，不能通过强制替换解析器消除审计输出。
- 其余 CSS 选择器、KaTeX、minimatch，以及 `minidev` / `pacote@22` 路径中的 tar 告警保留原始审计记录，后续随上游兼容迁移处理。本轮未改变审计门禁策略或隐藏失败输出。

## Windows coverage 根因与回归

主线 [CI 50749770639](https://github.com/weapp-vite/weapp-vite/actions/runs/50749770639) 的覆盖率汇总被测试分片失败阻断。nightly workflow 字符串断言已由主线 #1529 修正，本轮继承该修复。

其余三组差异发生在 Windows 路径表示层，失败日志中真实创建事件已经到达。扩展现有用例的断言，保持生产实现不变。

- `sourceScope.test.ts` 使用 Vite 的路径规范化比较 watcher scope，保留 CSS 内容、忽略项、新文件和依赖回调断言。
- `devProvider.integration.test.ts` 按生产 `normalizeSourceId` 契约比较目录及文件创建事件，事件类型和内容继续严格核对。
- `configExtends.test.ts` 对转换返回的路径逐项规范化，继续要求实际选中的配置文件、转换代码、空 warnings 和配置重定位结果。

macOS 定向通过不能证明 Windows 通过。仓库既有 PR quality profile 只在 Ubuntu 执行完整 coverage，Windows/macOS coverage 按策略跳过，Windows 仍执行构建、依赖、消费者及 Miniapp 契约。本轮三个路径断言修复的远端原生 Windows 单测尚未验证，不能将跳过项记为通过；主线完整平台 coverage 仍保留原门槛。

## 上游生命周期边界

Vite 8.4.5 仍含 watcher ready 重复递减路径，因此保留原语义补丁并重定位 hunk，不扩大补丁范围。首次解析时的旧 hunk 失败保留记录，修正后冻结安装成功。

新精确配对 Vite 8.4.5 / Rolldown 1.5.1 上完整 Web optimizer 诊断仍在立即关闭及 requests-idle 后关闭两种时序留下 `deps_temp_*`。原始缓存清空断言与失败退出保持不变。按维护者授权，仅将同一已知缺陷的必需入口例外绑定到这一精确配对，旧配对、混合配对及后续版本均拒绝复用。

Vite 8.4.5 现在等待 watcher 结果的 `closeBundle`。weapp-vite 的结果 owner 在事件派发期间提供吞错的 Vite 关闭入口，同时保留控制器使用 `closeViteWatchResult` 获取真实拒绝，避免一个关闭钩子错误阻断同一事件的后续监听器。`viteWatch` 定向测试已在 Vite 8.4.5 / Rolldown 1.5.1 和升级前的 8.4.4 / 1.5.0 对照环境通过。

正式资源测试仍保留 512 个 SFC、14 轮编辑、独立 fresh/runtime 对照、两组 off/on/on/off 和原 RSS/heap/数量门限。实际结果及例外适用边界见[编译依赖验收记录](../../patches/compiler-memory.md)。必需契约通过不代表完整资源矩阵通过。

## Release 只读核查与恢复前提

[运行 50753317772](https://github.com/weapp-vite/weapp-vite/actions/runs/50753317772) 的 action 为 prepare，`publish=false`，仅完成 plan，verify 被未完成的 `@wevu/echarts@0.1.0` prepared 批次保护拒绝。该失败运行未进入上传。

registry 已存在 0.1.0，记录的完整性为 `sha512-cb4PNS13y8Hwjthou6Z3CtzDYE/MRllNTWZmZ1YhC5DeAVlUEjQ7WLe0FS+zPH0nKoBpakPL+FKskUG085qeLQ==`。查询未取得可绑定来源的 gitHead/provenance，不能由版本存在推断发布批次已经完成。远端状态分支已核对的 14 份 checkpoint 未包含该包。

错误列出的来源为 `61b864059f8dd17ebda42e5e4251eb2ca0ad5177`。但后续维护者发起的 [恢复运行 50771838539](https://github.com/weapp-vite/weapp-vite/actions/runs/50771838539) 已证明，直接使用该来源执行 `mode=publish` 会在 plan 阶段被 `Source must contain prepared release versions and no pending intents` 拒绝。不能把原建议命令当作已验证可用的恢复方案，也不应重复触发相同输入。

在上述失败之后，主线已于 [提交 b404154e96](https://github.com/weapp-vite/weapp-vite/commit/b404154e96cd023fdc7c07ada9bd0a83953274c6) 更新到 `repoctl@6.6.15`，并增加精确候选包级 pending-intent 检查。现在无关包的 changeset 会保留且不阻止恢复，仍指向 prepared package 的 intent 继续被拒绝。该提交被作为最新 main 基线同步，Release 修复不在本依赖 PR 的差异中。

这项修复尚未用原来源重新运行远端恢复。维护者需先核对 `61b864059f8dd17ebda42e5e4251eb2ca0ad5177` 的待处理 intent 均不属于 prepared packages，以及 npm tarball、registry integrity 和来源证明。之后由维护者按仓库指南人工执行来源恢复，确认旧包未重复上传且 checkpoint 与 completion record 完成，再用当前 main 的 `mode=auto` 处理其余 intent。本轮不调度发布或恢复，不改 ledger/版本，不使用 `publish-unpublished` 绕过保护。

## 验证记录

候选验证持续补充，失败、豁免和未执行项分别记录。

- 冻结安装、Rolldown 1.5.1 单版本和 catalog/脚手架同步通过。
- 包构建 54/54 通过，PR admission 140 项通过，PR Actions 62 文件、1202 测试通过。公开类型 97 项通过，全仓 lint 80 项通过。
- 路径、版本例外及行为回归定向测试 5 文件、52 测试通过。tooling 类型检查、dependency contracts、corpus 11 项回归及 quick 适用检查通过。
- 使用候选 tarball 的 strict consumer 安装通过 npm 与 pnpm 两种管理器，严格 peer、engine 和生产语义检查均通过。两种安装都解析到 Vite 8.4.5、Rolldown 1.5.1 和 Tailwind 4.3.5，npm audit 在该隔离消费者中为 0 vulnerabilities。
- Vite 必需五项产品契约通过，报告保留已豁免 Web optimizer 及完整清单的区别。完整诊断保留上述真实失败，fixture 与机器租约收尾已确认。
- `pacote@22.0.2` 使用 `tar@7.5.24` 的本地 tarball extract smoke 通过。对 `tar@8.1.7` 的跨主版本试验触发 pacote API 兼容失败后已撤回；`node-gyp@13.2.0` 通过 CLI 版本加载检查并解析到 `tar@8.1.7`。最新 audit 仍为 62 条 advisory（3 critical、35 high、21 moderate、3 low），包含已记录的开发工具链 tar 风险。
- 在 `81ee9a24fde0ae57e9414603b907f8256732ceb8` 上隔离运行 `pnpm test:serial` 通过，共 2877 个文件、29184 项测试，另有 12 个文件、20 项测试按既有条件跳过。此前 watcher 用例的超时已由关闭时序回归修复，另一次运行与 quick build 竞争 dist 的失败不计为通过。路径、watcher、消费者工具链及 Vite 契约的独立定向复核也通过，共 7 个文件、57 项测试。
- 补充 Wrangler `4.176.1` 后冻结安装通过，网站 7 个文件、34 项测试通过，preview 网站构建及无凭证 `deploy:preview:dry-run` 通过。未执行实际部署。
- `53c2df07608d1dc2f1202a7b1543e838d20ec76d` 的完整 serial 根测试有 1 项失败、29183 项通过，失败来自 Vite 输入契约的 `hmr.port: 0` 被上游回退到固定端口 24678。该契约只观察宿主输入及 env 重启，因此保留 HMR 并通过 `server.ws: false` 关闭不使用的 WebSocket 传输。相同机器租约下预先占用 24678 的对照，修复前失败、修复后 native/polling 全部通过，独立监听器保持存活。生命周期及 fixture 清理回归 3 个文件、26 项测试通过。修复后 `d7f742a201768f4fa96acb47cee7556c2fabc114` 的隔离完整根测试通过，共 2877 个文件、29184 项测试，既有 12 个文件、20 项测试跳过，耗时 663.59 秒。
- 两个未经过外层机器租约的本地 512 页资源初测保留为无效观察，其中 classic 曾出现 GC 次数趋势增长。随后在冻结候选 `13ae1da0cca35c84f31de0b7d9f193fdbe4b14b1` 上取得机器租约并完成正式 classic、stateful 512 页、14 轮资源序列，各 15 个检查点通过，关闭后直属 child 为零。classic 两组 off/on/on/off 的 profiling 开销分别为 -1.45% 与 -0.79%，汇总 -1.12%，低于原 5% 门槛。该证据身份及原始门限保持不变，不外推为后续 head 的重新采样或跨平台/真实 IDE 资源验收。
- GitHub [PR #1530](https://github.com/weapp-vite/weapp-vite/pull/1530) 持续跟进每次候选的 `pr-ci-approval`、冻结上下文、全部适用矩阵和最终 PR snapshot。当前 head 及动态结果以 PR 描述和对应远端检查为准，旧 head 结果不作为新提交的 CI 通过证据。
- 真实 IDE 专项最初被手动项目阻断。维护者随后明确授权正常关闭该项目并继续测试，实际通过原生菜单关闭，没有出现未保存提示，未触及登录态。在机器租约下对 `d7f742a20` 串行完整运行 `e2e/ide/index.test.ts`、`e2e/ide/hmr-auto-classic.runtime.test.ts` 和 `e2e/ide/stateful-hmr.runtime.test.ts`，共 14 项测试、61 个严格 DOM 检查点全部通过，无跳过。classic 覆盖 wv、Vite dev 与 Vite watch，stateful 覆盖页面、组件、资源、编辑器文件、Wevu 状态及生命周期导航；各 fixture 在原窗口通过既有 `reLaunch` 切页。
- 专项固定本机 Stable 2.02.2612010，官方版本源在 2026-12-21 13:36–13:40 UTC 查询一致。连接观测的 IDE 与所选安装身份一致，基础库分别为 smoke 的 3.18.3 和 HMR fixture 的 3.16.3。smoke 首次 `App.getCurrentPage` 协议超时经既有受管重试恢复，首错及后续结果均保留；stateful 日志中的 Rolldown 模块重执行 warning 也原样保留。每个完整文件结束后均确认所选安装进程为零，所有测试窗口、watcher、子作用域和机器租约完成收尾，工作树恢复干净。该证据属于专项验收，全仓全面真实 IDE 验收仍安排在人工合并到最新 main 后执行。
