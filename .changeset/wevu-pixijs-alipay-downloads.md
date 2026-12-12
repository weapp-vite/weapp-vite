---
"@wevu/pixijs": minor
---

feat(pixijs): 支持支付宝小游戏下载远程素材

支付宝小游戏可从 `@wevu/pixijs/game` 使用原有 `downloadAsset()`，兼容旧版临时路径字段、下载进度和取消。已知 HTTP 错误复用 `MiniGameDownloadHttpError` 并保留原生原因，不新增平台子入口。
