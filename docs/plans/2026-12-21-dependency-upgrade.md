# 兼容依赖升级与 CI 修复（2026-12-21）

## 范围与发布意图

从最新 `origin/main` 建立独立维护分支，纳入兼容的 patch/minor，保留公开 peer 范围和 Node 支持线。历史 Issue 输入、vendored upstream、固定性能样本及独立 Release 修复分支保持原样。

本轮初始 outdated 数据按包名、当前版本和候选版本去重，共 64 项，包含 46 项 patch、12 项 minor 和 6 项 major。58 项兼容候选纳入升级。独立 npm runner、Rust 直接依赖及 GitHub Actions 固定 SHA 另行核对。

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

采用限定父依赖及版本的 overrides 处理兼容修复，覆盖 Socket.IO 的 ws、Oxfmt 的 tinypool、COS SDK 的 XML parser、pacote/node-gyp 的 tar、request 的 multipart/query 依赖及 API Extractor 的 semver。保持上游主版本，避免把新版 API 强行注入旧调用方。

剩余风险必须按实际调用链处理。

- 生产链 `@wevu/a2ui → @a2ui/web_core@0.18.0 → zod@3.25.76` 仍受 [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) 影响。上游仍依赖 Zod 3 与 zod-to-json-schema 3，修复要求 Zod 4，需单独迁移及兼容验证。本轮不将它归为开发 fixture 例外，也不强制 override 跨 major。
- 根开发工具 `minidev@2.2.5` 仍包含旧 request、download、decompress、tar 等链路。[旧 decompress 的目录逃逸告警](https://github.com/advisories/GHSA-mp2f-45pm-3cg9) 无同包修复版，后续应替换或升级工具边界。不得处理不可信归档。
- `apps/vite-native` 的 miniprogram-simulate/PostCSS 7 与 COS SDK/XML parser 4 仍有需要跨 major 的告警。fixture 保持其既有目的，不能通过强制替换解析器消除审计输出。
- 其余 CSS 选择器、KaTeX、minimatch 和 tar 等构建链告警保留原始审计记录，后续随上游兼容迁移处理。本轮未改变审计门禁策略或隐藏失败输出。

## Windows coverage 根因与回归

主线 [CI 50749770639](https://github.com/weapp-vite/weapp-vite/actions/runs/50749770639) 的覆盖率汇总被测试分片失败阻断。nightly workflow 字符串断言已由主线 #1529 修正，本轮继承该修复。

其余三组差异发生在 Windows 路径表示层，失败日志中真实创建事件已经到达。扩展现有用例的断言，保持生产实现不变。

- `sourceScope.test.ts` 使用 Vite 的路径规范化比较 watcher scope，保留 CSS 内容、忽略项、新文件和依赖回调断言。
- `devProvider.integration.test.ts` 按生产 `normalizeSourceId` 契约比较目录及文件创建事件，事件类型和内容继续严格核对。
- `configExtends.test.ts` 对转换返回的路径逐项规范化，继续要求实际选中的配置文件、转换代码、空 warnings 和配置重定位结果。

macOS 定向通过不能证明 Windows 通过，最终由候选 head 的 Windows 原生分片和 coverage 汇总验证。

## 上游生命周期边界

Vite 8.4.5 仍含 watcher ready 重复递减路径，因此保留原语义补丁并重定位 hunk，不扩大补丁范围。首次解析时的旧 hunk 失败保留记录，修正后冻结安装成功。

新精确配对 Vite 8.4.5 / Rolldown 1.5.1 上完整 Web optimizer 诊断仍在立即关闭及 requests-idle 后关闭两种时序留下 `deps_temp_*`。原始缓存清空断言与失败退出保持不变。按维护者授权，仅将同一已知缺陷的必需入口例外绑定到这一精确配对，旧配对、混合配对及后续版本均拒绝复用。

正式资源测试仍保留 512 个 SFC、14 轮编辑、独立 fresh/runtime 对照、两组 off/on/on/off 和原 RSS/heap/数量门限。实际结果及例外适用边界见[编译依赖验收记录](../../patches/compiler-memory.md)。必需契约通过不代表完整资源矩阵通过。

## Release 只读核查与恢复前提

[运行 50753317772](https://github.com/weapp-vite/weapp-vite/actions/runs/50753317772) 的 action 为 prepare，`publish=false`，仅完成 plan，verify 被未完成的 `@wevu/echarts@0.1.0` prepared 批次保护拒绝。该失败运行未进入上传。

registry 已存在 0.1.0，记录的完整性为 `sha512-cb4PNS13y8Hwjthou6Z3CtzDYE/MRllNTWZmZ1YhC5DeAVlUEjQ7WLe0FS+zPH0nKoBpakPL+FKskUG085qeLQ==`。查询未取得可绑定来源的 gitHead/provenance，不能由版本存在推断发布批次已经完成。远端状态分支已核对的 14 份 checkpoint 未包含该包。

错误列出的来源为 `61b864059f8dd17ebda42e5e4251eb2ca0ad5177`。但后续维护者发起的 [恢复运行 50771838539](https://github.com/weapp-vite/weapp-vite/actions/runs/50771838539) 已证明，直接使用该来源执行 `mode=publish` 会在 plan 阶段被 `Source must contain prepared release versions and no pending intents` 拒绝。不能把原建议命令当作已验证可用的恢复方案，也不应重复触发相同输入。

下一步先由发布工具维护者解决“同一来源同时含已准备包和待处理 intent”的恢复边界，提供原生受支持的恢复入口，并核对原 tarball、来源及 registry 证明。之后由维护者人工执行恢复，确认旧包不重复上传、checkpoint 与 completion record 均完成，再以当前 main 的 `mode=auto` 处理新 intent。本轮不调度发布、不改 ledger/版本、不使用 `publish-unpublished` 绕过保护，也不混入原工作分支的 Release 修复。

## 验证记录

候选验证持续补充，失败、豁免和未执行项分别记录。

- 冻结安装、Rolldown 1.5.1 单版本和 catalog/脚手架同步通过。
- 包构建 54/54 通过，PR admission 140 项通过，PR Actions 62 文件、1202 测试通过。
- 路径与版本例外定向测试 4 文件、36 测试通过。tooling 类型检查通过，quick 适用检查通过，其余完整包、消费和 runtime 范围继续由独立入口与 CI 承担。
- Vite 必需五项产品契约通过，报告保留已豁免 Web optimizer 及完整清单的区别。完整诊断保留上述真实失败，fixture 与机器租约收尾已确认。
