---
"@wevu/pixijs": minor
---

feat(pixijs): 支持抖音和百度小游戏按需加载分包

抖音和百度小游戏可用 `@wevu/pixijs/game` 原有的 `loadSubpackage()` 和 `loadBundle()`，与微信共用分包等待、进度和失败处理。H5 及 App WebView 仍通过不带原生分包选项的 `loadBundle()` 组合资源，无需新增平台入口。
