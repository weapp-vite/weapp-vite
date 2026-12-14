---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 轻点手势支持跨端按压反馈

`createTapGesture()` 可用 `onPressChange` 显示按压状态。拖过阈值、抬起或取消时清除状态；只有在同一目标上有效抬手才执行操作。《火把地牢》的重开按钮与《浮阶谜径》的机关已接入。
