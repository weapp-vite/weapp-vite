---
"@wevu/pixijs": minor
---

feat(pixijs): 全屏 H5 与 App WebView 复用游戏安全区布局

页面使用 `viewport-fit=cover` 时，`resize(viewport)` 会提供画布内的安全区留白。玩法无需分别处理刘海和手势区；已由容器留出的边距不会重复计算，绘制和触点原点不变。
