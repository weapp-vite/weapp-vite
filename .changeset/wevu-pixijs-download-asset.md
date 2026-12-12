---
'@wevu/pixijs': minor
---

feat(wevu): 支持小游戏显式下载远程素材

新增 `downloadAsset` 服务，提供本地路径、原生进度和取消能力，可与 `loadImage`、`loadJson` 或 `playSound` 连用。保留调用方的域名、文件位置和缓存策略；游戏停止时取消仍在等待的请求。
