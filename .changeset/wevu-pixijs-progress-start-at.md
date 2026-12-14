---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 一次性动画可从已有进度继续

`animateProgress()` 支持 `startAt`。时长仍指动画从头到尾的总秒数，续播不重发已经经过的提示点。粒子实验台的 2D 爆发和 3D 次元斩可暂停并从当前画面继续。
