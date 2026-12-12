---
"@wevu/pixijs": minor
---

feat(pixijs): 支持京东小游戏体感和触感反馈

沿用 `@wevu/pixijs/game` 的 `accelerometer` 和 `context.vibrate()`。京东小游戏在前台采集原生三轴数据，切后台或停止时解除该局的监听；固定短振和长振分别对应 `light`、`long`，不模拟中振或重振。《弯道冲线》可构建为京东小游戏。
