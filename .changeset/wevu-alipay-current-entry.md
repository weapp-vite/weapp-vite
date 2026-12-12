---
"@wevu/pixijs": patch
---

fix(pixijs): 支付宝小游戏读取本次进入参数

`startAlipayGame` 优先向 `enter(entry, 'start')` 提供支付宝本次进入的 `query` 和 `referrerInfo`，避免重新创建玩法时重放旧的挑战链接。没有本次进入查询接口的宿主仍使用冷启动参数；已有实例回前台仍使用本次前台事件的参数。
