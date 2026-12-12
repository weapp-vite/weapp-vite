---
"@wevu/pixijs": patch
---

feat(pixijs): 按需查询小游戏宿主的网络状态

同一份玩法可用 `context.getNetworkStatus()` 查询微信、抖音、支付宝或 H5／App WebView 的当前连接状态。未知时返回 `undefined`，不发探测请求，也不改变现有的网络事件行为。
