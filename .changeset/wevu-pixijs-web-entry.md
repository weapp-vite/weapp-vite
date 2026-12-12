---
"@wevu/pixijs": minor
---

feat(pixijs): 让 H5 和 App WebView 复用小游戏挑战入口

`startWebGame()` 通过现有的 `enter()` 将画布所属页面的 URL 查询参数交给玩法。冷启动在首帧前应用入口；回前台只交付变化后的参数，等价编码或键顺序变化不会重开挑战。初始处于后台的页面等到可见后才请求帧。
