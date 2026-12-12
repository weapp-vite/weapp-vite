---
"@wevu/pixijs": minor
---

feat(wevu): 允许从自定义候选列表拾取 3D 盒子

用 `renderer.pickBox(x, y, boxes, camera)` 从指定的可见盒子中选择距离相机最近的命中。坐标与微信小游戏 `input` 一致；场景的 `pick()` 仍自动检查已登记的盒子。
