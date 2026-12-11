---
"@wevu/pixijs": patch
---

fix(wevu-pixijs): 将可确认的原生横向安全区传入游戏布局

原生小游戏在窗口横向占满屏幕且安全区坐标落在当前屏幕内时，`resize(viewport)` 会收到 `leftInset` 和 `rightInset`。玩法可用这两个值摆放按钮，画布大小和触摸原点不变；`layout` 仍可逐边覆盖默认值。
