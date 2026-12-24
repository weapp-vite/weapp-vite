---
"create-weapp-vite": patch
---

fix(create-weapp-vite): 修复新建 Vite+ 项目时 pnpm 提示 peer 依赖配置已弃用的问题。

向已有工作区添加 Vite+ 成员前，请将根 `pnpm-workspace.yaml` 中 `peerDependencyRules.allowedVersions` 下的两项规则迁移到 `overrides` 下的 `vite:peer` 和 `@vitest/browser-playwright:peer`，保留原有的 Vite 别名和测试包版本覆盖。
