---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 2D 精灵与 3D 贴片支持实例时钟自动播放

为 `createSpriteAnimation()` 传入 `{ ticker: context }` 后，直接调用 `play()` 即可随本局帧循环推进。暂停或完成后不再续帧，切到后台不推进；仍可省略 `ticker` 继续手动更新。
