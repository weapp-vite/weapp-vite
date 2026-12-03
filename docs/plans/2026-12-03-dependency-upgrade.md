# 全仓依赖升级与 Vite Plus 迁移（2026-12-03）

本轮基线为当前 `origin/main`。升级范围覆盖 pnpm workspace、脚手架生成 catalog、独立 npm runner、Cargo 与 GitHub Actions 检查。历史 issue 复现输入、版本兼容矩阵、固定性能基线和 vendored upstream 保持原样。

## 已升级

- Vite Plus 从 `1.8.0` 升至 `1.9.0`。其配套工具同步为 Vite Plus Core `8.4.0`、Oxfmt `0.81.0`、Oxlint `1.96.0`、Vitest `5.1.2`、Oxc `0.161.0` 和 `tsrs` `7.1.0-beta.tsrs7`。
- workspace catalog 与生成的 `packages/create-weapp-vite/src/generated/catalog.ts` 同步更新。
- Babel 全套兼容版本更新到 `8.1.5`，Vue 与 compiler/runtime 相关包更新到 `3.5.47`，AI SDK、Axios、Prettier、`dom-serializer`、`@rollup/pluginutils` 和 pnpm 同步更新。
- `packages/weapp-vite` 的 Babel 插件范围、Volar 的 Vue SFC compiler 范围和 WXML 的 `dom-serializer` 范围同步调整。
- pnpm 更新到 `12.26.0`，模板 corpus 生成器的默认 package manager 同步更新。

## 兼容边界

- TypeScript `7.0.2`、独立 Rolldown `1.4.0`、`@vitejs/devtools`/`@vitejs/devtools-kit` `0.9.1` 继续保留。它们分别需要独立的 Compiler API、Vite lifecycle 或 DevTools 兼容迁移，不随本轮兼容升级强行纳入。
- workspace 仍解析为单一 Rolldown `1.3.4`。Vite Plus 1.9 的内部 Vite Plus Core `8.4.0` 与当前 TypeScript 6、Vue language-core、DevTools 0.8 peer 组合通过定向构建和工具包测试。
- 独立 `tools/miniprogram-ci-runner` 的 `miniprogram-ci@2.1.31` 已是最新。Rust 直接依赖和 GitHub Actions 固定 SHA 未发现需要更新的稳定候选。
- `graphql`、`mermaid`、`vitepress` peer 告警属于升级前已存在的上游声明不匹配，本轮保留并记录，不通过无依据 override 隐藏。

## 验证

- `pnpm install --frozen-lockfile` 通过，pnpm `12.26.0` 锁文件解析通过，workspace artifacts 与脚手架 catalog 已同步。
- Vite Plus CLI smoke 通过，确认 `vp v1.9.0`、`vp fmt --help` 和 `vp lint --help` 可用。
- `pnpm typecheck` 和 `pnpm run test:types` 通过，公开类型检查 90/90 个任务成功。
- `pnpm lint` 通过，76/76 个 lint 任务成功。
- `pnpm test` 通过，2,823 个测试文件中 2,810 个通过、13 个跳过；27,329 个测试中 27,309 个通过、20 个跳过。
- `create-weapp-vite` 套件通过，49 个测试文件、419 个测试成功；覆盖率模式已启用。
- Oxfmt 50 项、Oxlint 11 项、language-service 290 项定向测试通过。
- 受影响包构建通过，包含 AST、shared、WXML、language-service、ESLint、Oxfmt 和 Oxlint。
- `pnpm build:pkgs`、`pnpm build:apps`、`pnpm build:templates` 分别有 51、84、47 个任务成功；`pnpm build:docs` 的 36 个任务成功，VitePress 页面渲染完成。
- Changeset frontmatter、catalog changeset、脚手架 changeset、Rolldown 单版本、Tailwind catalog、agents 与 skills 契约检查通过。
- `pnpm test:dependency-contracts` 中 Vite、Rolldown 和 Chokidar 的已执行 contract 均通过。Vite `web-optimizer` 按固定版本对既有 waiver 保留，未执行。
- Rolldown 单版本检查通过，实际版本为 `1.3.4`。
- 独立 runner 的 `npm outdated` 显示 `miniprogram-ci` 已是 latest。Cargo 镜像连接超时，未将 Cargo dry-run 记为通过；直接依赖仍沿用上一轮已验证版本。
- 未运行真实微信 DevTools 或完整 IDE 矩阵。本机已有微信开发者工具宿主的归属无法核验，因此没有接管该宿主；受影响 runtime 的真实 IDE 场景仍待验收。