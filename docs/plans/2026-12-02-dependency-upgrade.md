# 全仓依赖升级评估与迁移（2026-12-02）

基线为 `origin/main` 的 `c5cb74d885c4ece76ce652923cd40cdf637fb425`。本轮评估覆盖 pnpm workspace、脚手架生成 catalog、Rust Oxc、依赖补丁、生产与开发依赖审计，以及独立 `tools/miniprogram-ci-runner`。未修改 vendored upstream、历史复现输入、固定性能基线或 runner 的依赖清单。

## 已升级

- workspace catalog、应用、网站和模板中的兼容依赖已更新，包括 AI SDK、Vue 插件、Vite、样式与格式化工具、Vue Router、`weapp-tailwindcss`、Playwright、Rollup、Wrangler、Mermaid、Iconify、`css-what`、`rolldown-plugin-dts` 和 A2UI Core。
- pnpm 更新到 `12.25.1`。`vite-tsconfig-paths` 从现有 alpha 推进到同一预发布通道的 `rc.3`。
- Rust Oxc crates 更新到 `0.161.0`。native compiler analysis 使用新的静态属性键表示，`onPageScroll` visitor 增加对象方法节点处理。
- `@a2ui/web_core` 更新到 `0.17.0`。同步 wire compiler 版本与 package hash，并更新标准函数和格式化语义来源版本。
- plugin-vue `6.1.1` 已原生传递 Oxc 配置和 watcher，上游补齐后移除 `6.0.11` 补丁。Vite 更新到 `8.4.1`，将现有 watcher ready 补丁迁移到该版本。
- 为 Socket.IO 和 Wrangler/miniflare 的 `ws` 路径添加精确 workspace override。覆盖后的依赖仍为 `ws@8.23.1`，网站构建通过。
- `packages/create-weapp-vite/src/generated/catalog.ts` 与 workspace catalog 同步，changeset 记录所有受影响的可发布包。
- GitHub Actions 的固定 SHA 已与当前稳定 tag 核对一致，并将活动 workflow 中的 `actions/setup-node` 从 `v7.1.0` 更新到 `v7.2.0`（`8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`）。repoctl `6.6.13` 仍在 snapshot workflow 模板中固定生成 `v7.1.0`，本仓库保留本地工作流覆盖并按最终 builder 内容重算 publisher SHA256。

## 暂缓项

| 依赖 | 候选 | 决策 |
| --- | --- | --- |
| TypeScript | `7.0.2` | 保留 `6.0.3`。7.0.2 的包入口与 exports 不再提供当前 Volar 和编译工具使用的既有 Compiler API。 |
| Rolldown | `1.4.0` | 保留 `1.3.4`。Vite `8.4.1` 声明范围为 `~1.3.4`。 |
| `@vitejs/devtools` 与 `@vitejs/devtools-kit` | `0.9.1` | 保留 `0.8.3`。Vite `8.4.1` 接受 DevTools `0.7.x` / `0.8.x`。 |
| Zod | 修复版 `4.6.6+` | A2UI Core `0.17.0` 与 `zod-to-json-schema` 仍要求 Zod 3。未跨主版本覆盖，保留生产审计记录。 |

独立 `tools/miniprogram-ci-runner` 在本轮检查中没有直接过期依赖。余下 workspace 更新候选为上述 TypeScript、Rolldown 与 DevTools 版本。

## 审计

全 workspace advisory 数量从 low 4、moderate 21、high 36、critical 7 变为 low 4、moderate 21、high 34、critical 7。生产审计从三个 high 降到一个 high，剩余项是 A2UI Core 引入的 `zod@3.25.76`，修复要求 Zod 4。

开发依赖和历史 fixture 仍包含 `minidev`、`cos-wx-sdk-v5`、`miniprogram-simulate`、`repoctl` 与 oxfmt/tinypool 的上游依赖链。父包版本范围或上游版本不允许在本轮安全升级，不通过关闭审计或宽泛 override 隐藏。

## 验证

- Node `24.22.1`、pnpm `12.25.1` 下 `pnpm install --frozen-lockfile` 通过。87 个 workspace lifecycle scripts 完成，Rolldown 解析为单一版本 `1.3.4`。
- `pnpm build:pkgs` 51/51、`pnpm build:apps` 84/84、`pnpm build:templates` 47/47 通过。Website build 通过，SEO 检查 343 份文档且 issue count 为 0。
- `pnpm test:types` 90/90、root typecheck、lint 76/76 通过。A2UI 60 项测试、Volar 59 项、mpcore simulator 1163 项、Glass-Easel adapter 21 项通过。
- Vite 必需 lifecycle、Rolldown 7 项和 Chokidar 29 项合同通过。Vite `8.4.1` 完整产品 lifecycle 仍在 Web Optimizer close 留下 `deps_temp_*`，既有 waiver 现精确绑定 Vite `8.4.1` / Rolldown `1.3.4`。
- 本轮源码测试 893 个文件、8565 项通过、1 项既定跳过。Changeset、catalog、workspace dependency protocol、agents 与 skills 检查通过。
- Oxc 0.161 的 Rust check/test 与 Darwin arm64 native correctness 已在 Rust `1.99.1` 通过，native JavaScript 测试 189/189。仓库锁定的 Rust `1.100.0` 下载在本机持续超过 80 分钟仍未完成，已停止未完成的安装，尚未以该精确工具链复验。
- 未运行真实微信 DevTools 或完整 IDE 矩阵。远端 CI 尚未运行。
