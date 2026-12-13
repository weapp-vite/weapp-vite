---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 进度动画支持一次性事件

`animateProgress()` 可用 `cues` 在指定进度触发音效、震动或状态切换。掉帧时按顺序执行跨过的事件；取消后不再执行剩余事件。页面与小游戏沿用原有时钟，不需要另起定时器。
