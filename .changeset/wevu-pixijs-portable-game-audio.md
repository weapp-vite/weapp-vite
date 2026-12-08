---
"@wevu/pixijs": minor
---

feat(pixijs): 在百度小游戏和 H5 复用短音效播放

复用 `@wevu/pixijs/game` 的 `context.playSound()`，不增加平台子路径。H5 遵循浏览器播放策略，文档说明触发时机；切后台和停止游戏时释放该局音效，失败由既有 `onError` 报告。微信音效与系统中断语义不变。
