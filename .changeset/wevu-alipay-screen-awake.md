---
"@wevu/pixijs": patch
---

feat(pixijs): 支付宝小游戏支持前台常亮

`keepScreenOn: true` 现可用于支持 `my.setKeepScreenOn` 的支付宝小游戏。默认不申请；同一宿主多局共享请求，最后一局后台或停止时释放。
