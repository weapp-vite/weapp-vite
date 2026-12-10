---
"@wevu/pixijs": patch
---

fix(pixijs): H5 和 App WebView 的离屏画布可以导出截图

`captureCanvas(canvas, { as: 'blob' })` 现在接受 `createOffscreenCanvas()` 返回的浏览器原生离屏画布，支持原尺寸编码以及逻辑裁剪和缩放，不改变源画布。微信等小游戏仍使用宿主的临时文件导出能力。
