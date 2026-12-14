---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 同一精灵或 3D 贴片可切换帧序列

`createSpriteAnimation()` 返回的播放器新增 `setFrames()`，切换后停在新序列第 0 帧，保留原节点、播放速率和场景时钟。可直接切换图集的待机、移动等动画。《火把地牢》用同一个火把精灵切换待机和移动序列。
