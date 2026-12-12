---
'@wevu/pixijs': minor
---

feat(pixijs): 让精灵动画可选地接入小游戏按需绘制

`createSpriteAnimation` 可传入 `invalidate` 请求重绘。播放期间续帧，完成后回到空闲；仍由游戏决定如何推进时间和绘制。
