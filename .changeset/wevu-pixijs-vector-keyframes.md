---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 支持跨端向量关键帧轨

`createVectorKeyframeTrack()` 让位置、半径、透明度等分量共用关键帧与缓动，采样直接写入复用数组。普通页面和小游戏沿用已有时钟，可以在 2D 与 3D 场景共用同一套采样接口。
