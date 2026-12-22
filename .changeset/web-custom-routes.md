---
'@weapp-vite/web': minor
---

feat(web): 支持 Web 运行时自定义短路由（`customRoutes`）与旧路径重定向（`redirects`）

- 在 `runtime.routing` 新增 `customRoutes`（支持 `string | string[]` 多别名与构建期函数 `(pages) => Record<string, string | string[]>`）及 `redirects` 配置，自动归一化前导与末尾 `/`，业务层 `page.route`、`getCurrentPages()` 与导航 API 保持原始 `pageId` 无感兼容。
- 支持旧路径/多跳链式重定向、query 透传合并（入参优先）、防循环与最大跳数保护，以及通过 `replaceState` 将入站别名和重定向地址栏规范化为主路径。
- 对多页路径冲突、指向未注册页面、与未自定义页面默认路径碰撞、循环重定向和超跳数场景接入 `runtime.warnings` 告警。
