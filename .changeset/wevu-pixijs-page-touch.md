---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 普通页面和小游戏复用触摸回调

`surface.bindTouch()` 将 Canvas 触点转换为逻辑像素，直接复用 `input`、`touchInput` 和现有手势。页面隐藏、布局改变或换画布时取消当前手势，卸载时自动清理绑定。
