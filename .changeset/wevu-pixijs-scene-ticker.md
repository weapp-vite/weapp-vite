---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 普通页面提供场景级动画时钟

`mount()` 的 `assets` 支持 `onFrame()`，可像小游戏上下文一样直接交给 `createSpriteAnimation()`。折叠时暂停，回到可绘制状态后从零秒步进；换画布或卸载时自动解绑。
