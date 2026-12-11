---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 让 2D 精灵和 3D 贴片共用图集动画

`createSpriteAnimation()` 现在也可播放 3D 贴片。2D 精灵和 `scene.plane()` 共用同一份图集动画、素材帧时长和 `update(seconds)`，不用额外计时器或分端入口。要切换到另一张图集，`plane.setFrame(frame, image)` 可同时更新裁剪区和图片。
