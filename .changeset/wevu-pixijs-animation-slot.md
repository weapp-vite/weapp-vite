---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 管理可重播和替换的动画

页面与小游戏可以用 `createAnimationSlot()` 管理一段正在播放的动画。开始新动画会取消旧动画，旧动画晚到的完成或取消不会覆盖新播放。粒子实验台和《浮阶谜径》使用同一个接口，不需要额外的宿主时钟。

`animateProgress()` 与 `loopProgress()` 增加 `onError`，可以在播放回调报错后释放播放位，不误触完成逻辑。
