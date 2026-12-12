---
"@wevu/pixijs": minor
---

feat(pixijs): 支持抖音和百度小游戏下载远程素材

沿用 `@wevu/pixijs/game` 的 `downloadAsset()`，统一临时路径、原生下载进度、HTTP 错误和取消。抖音和百度未支持的下载选项会明确拒绝；不新增平台入口，也不在 H5 或 App WebView 模拟本地文件路径。
