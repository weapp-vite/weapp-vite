---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 2D 精灵和 3D 贴片支持按播放进度定位

`createSpriteAnimation()` 的控制器新增 `seekProgress(t)`。用同一个 0–1 进度驱动多个贴图动画时，按各自图集里的帧时长选择画面，并保留帧内位置。不改变播放状态，也不发出手动定位跨过的循环或完成回调。
