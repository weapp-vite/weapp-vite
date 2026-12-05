# AGENTS Guidelines for @weapp-vite/dashboard

<!-- agents-generated: v1 -->
<!-- source: document:packages/dashboard/AGENTS.md; manifest-version: 1; generator-version: 1 -->

## Local Docs First

- Prefer repository-local documentation and generated package docs before relying on stale model memory or external pages.

## Local Overlay

- If `AGENTS.local.md` exists in this project or directory, read it after this file and apply its project-specific additions.
- Keep generated `AGENTS.md` files managed by the repository tooling; put user-owned custom rules in `AGENTS.local.md`.

本目录是 `weapp-vite` 的 Web Analyze Dashboard 包。它不是小程序运行时包，Vue SFC 类型检查必须按浏览器 Vue 应用处理。

## Required Checks

- 用 `pnpm --filter @weapp-vite/dashboard check` 验证 Dashboard。这里的模板使用浏览器 Vue 的 DOM 类型，不应继承小程序的 Volar 插件。

## Real UI Validation

- 页面布局、交互或 Analyze 数据展示变更，必须在 `apps/dashboard-ui-lab` 里验证真实链路。
- 在启动或刷新 `dashboard-ui-lab` 前，先同步本包产物：
  - `pnpm --filter @weapp-vite/dashboard build`
- 真实联调入口：
  - `pnpm --filter dashboard-ui-lab dev:ui`
  - 终端输出的 dashboard URL，包级 dashboard 默认从 `http://127.0.0.1:6188/analyze` 起，如果端口被占用会自动递增。
- 包级 `pnpm --filter @weapp-vite/dashboard dev` 只能用于空态或组件局部排查，不能作为最终验收入口。
