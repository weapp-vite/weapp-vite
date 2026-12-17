---
'@weapp-vite/miniprogram-automator': patch
---

docs(automator): 明确 console 日志仅包含 AppService

说明 `on('console')` 与 `enableLog()` 不会转发 WXS view-layer 日志，并指引用户在微信开发者工具 Console 面板查看。
