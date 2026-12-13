---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 页面和小游戏可限制解码图片缓存字节数

`maxCachedImageBytes` 按原图像素估算缓存占用，与 `maxCachedImages` 一起生效。超预算的单张图片仍可绘制但不留在缓存；淘汰不会破坏已经交付的精灵或贴图。
