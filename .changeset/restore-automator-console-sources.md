---
'@weapp-vite/miniprogram-automator': patch
---

fix(automator): 保留 `enableLog` 的 `viewLayer` 选项和日志来源类型，按宿主上报的来源转发日志，避免改写小程序页面。未上报的 WXS 日志仍需在微信开发者工具 Console 面板查看。
