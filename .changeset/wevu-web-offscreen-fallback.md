---
"@wevu/pixijs": patch
---

fix(pixijs): 为旧版 WebView 保留离屏画布能力

H5／App WebView 缺少 `OffscreenCanvas` 时，`context.createOffscreenCanvas()` 使用屏幕画布所属文档中未挂载的 Canvas。显式请求 `webgl` 时也使用未挂载的 Canvas，不预先占用绘图上下文。
