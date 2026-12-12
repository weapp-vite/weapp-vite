---
"@wevu/pixijs": minor
---

feat(wevu): 支持异步加载小游戏 JSON 素材

默认从微信文件系统读取 UTF-8 JSON，可传入解码器校验类型，或通过 `readAssetText` 替换来源。读取和校验失败均可由游戏处理，不自动缓存、请求网络或改变素材路径。
