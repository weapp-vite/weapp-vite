---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 小游戏支持同帧动画订阅

2D 精灵、3D 场景和玩法可用 `context.onFrame()` 在绘制前更新，共用小游戏、H5 和 App WebView 的帧时钟。订阅在按需模式下自动维持动画，结束后停止续帧，后台暂停推进，停局时释放。
