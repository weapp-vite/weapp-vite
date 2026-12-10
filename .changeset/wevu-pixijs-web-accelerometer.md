---
"@wevu/pixijs": minor
---

feat(pixijs): H5 和 App WebView 复用小游戏体感输入

`startWebGame()` 在支持运动事件的安全上下文中，将画布所属窗口的 `devicemotion` 交给既有 `accelerometer.onSample()`，仅采样有效的三轴数据。切后台和停局解除监听，不自动申请系统权限；不支持体感时可继续使用触控或键盘。
