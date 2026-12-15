---
"@wevu/hooks": patch
---

fix(hooks): 修复支付宝小程序初始离线状态误判

`useNetworkStatus()` 优先读取 `getNetworkType()` 返回的 `networkAvailable`，并将查询和监听的网络类型统一为小写；支付宝的 `NOTREACHABLE` 与微信的 `none` 都读作 `none`。查询未返回或没有明确状态且类型为 `unknown` 时，`isOnline` 仍为 `undefined`。
