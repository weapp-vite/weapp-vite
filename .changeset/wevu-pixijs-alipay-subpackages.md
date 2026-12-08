---
"@wevu/pixijs": minor
---

feat(pixijs): 支持支付宝小游戏按需加载分包

支付宝小游戏通过 `@wevu/pixijs/game` 复用 `loadSubpackage()` 和 `loadBundle()`，等待原生分包下载并执行完成后再加载素材，不使用预下载冒充完成，也不伪造进度。不新增平台子入口。
