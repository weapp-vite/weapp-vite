---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 允许独立取消图片加载等待

`loadImage(source, { signal })` 支持 `createGameAbortController()` 和原生取消信号。取消后不再尝试下一张候选图，共享的下载、解码和缓存不受影响；已持有的图片仍可绘制。
