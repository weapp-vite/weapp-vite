---
"@wevu/pixijs": patch
---

feat(pixijs): 图片缓存清理支持复用加载候选列表

将传给 `loadImage()` 的候选列表直接传给 `clearImageCache()`，无需判断哪个候选加载成功。清理只移除已解码的图片缓存项。
