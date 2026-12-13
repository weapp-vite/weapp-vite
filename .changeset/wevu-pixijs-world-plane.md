---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 将画布触点反投影到 3D 平面

`scene.unprojectToPlane()` 与 `renderer.unprojectToPlane()` 使用当前相机把逻辑像素映射到世界坐标，可用于地面点选、拖动和定位特效。粒子喷泉演示可点按地面移动发射器。
