---
"@wevu/pixijs": minor
---

feat(pixijs): 支持京东小游戏的原生下载和分包加载

同一份玩法继续使用 `downloadAsset()`、`loadSubpackage()` 和 `loadBundle()`，不需要新增入口或直接访问 `jd`。京东的远程下载支持宿主进度和取消；分包以原生成功回调为准，再读取分包素材。
