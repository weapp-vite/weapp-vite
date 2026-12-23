---
'@weapp-vite/miniprogram-automator': minor
---

feat(automator): 增加 view-layer 控制台日志可选转发

`enableLog(timeout, { viewLayer: true })` 可将 page-frame 与 WXS 控制台日志转发到现有 `console` 事件，并为日志添加来源标识。默认仍只收集 AppService 日志。
