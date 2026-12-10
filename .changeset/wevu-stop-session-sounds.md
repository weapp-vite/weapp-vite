---
"@wevu/pixijs": patch
---

feat(pixijs): 支持停止本局全部短音效

在换关或重开时调用 `context.stopSounds()`，一次停止并释放本局通过 `playSound` 分配的音效，不影响之后的新播放请求或其他游戏。
