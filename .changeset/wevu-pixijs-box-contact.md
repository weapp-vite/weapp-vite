---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 拾取 3D 盒子时可获得命中点

`pickBox()` 和 `scene.pick()` 支持传入可复用的 `BoxHit3D`，命中后写入盒体表面的世界坐标及相机深度，未命中不改写。玩法可用命中点放置粒子、提示或交互标记，无需再次计算射线。现有返回值与触点坐标不变。
