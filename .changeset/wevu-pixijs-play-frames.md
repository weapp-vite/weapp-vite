---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 一次调用切换贴图序列并播放

`createSpriteAnimation()` 增加 `playFrames(frames, startFrame?)`。Canvas 2D 精灵和 WebGL 3D 贴片直接显示选定起始帧并开始播放，不先显示第 0 帧。复用原有帧时钟、速度和节点；《火把地牢》的火光切换使用这个接口。
