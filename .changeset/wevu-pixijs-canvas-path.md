---
"@wevu/pixijs": minor
---

feat(pixijs): 支持复用原生 Canvas 路径

在 2D 场景中绘制浏览器或微信创建的路径，并在微信小游戏中通过 `createPath2D()` 按需创建路径。宿主没有工厂或原生路径创建失败时返回 `undefined`，游戏可以继续使用原有绘制方式。
