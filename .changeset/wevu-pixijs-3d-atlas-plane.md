---
"@wevu/pixijs": minor
---

feat(pixijs): 让 3D 平面直接使用 2D 图集帧

向 `scene.plane()` 或 `renderer.createPlane()` 同时传入 `texture: atlas.image` 和 `frame: atlas.frame(name)`。旋转帧会转正，裁边留白保留，不再手算 UV 或拆图。换图时保持相同的源图像素尺寸及图集布局。
