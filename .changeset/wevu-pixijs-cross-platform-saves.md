---
"@wevu/pixijs": minor
---

feat(pixijs): 在抖音、支付宝、百度小游戏与 H5 复用本地存档

玩法继续调用 `context.createSave()`，不需要直接调用平台 API。微信保留原有存档，H5 与支持持久存储的 App WebView 使用页面同源存储。失败通过既有返回值和 `onError` 报告，不自动降级为内存存档。
