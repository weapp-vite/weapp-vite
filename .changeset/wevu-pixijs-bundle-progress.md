---
"@wevu/pixijs": minor
---

feat(pixijs): 组合素材加载提供跨端进度

`loadBundle()` 可用 `onProgress` 读取已完成项数和素材总数。原生分包的下载进度仍单独提供，H5 和 App WebView 不必模拟分包。素材最终是否可用仍以 Promise 为准。
