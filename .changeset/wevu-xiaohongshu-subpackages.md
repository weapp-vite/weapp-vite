---
"@wevu/pixijs": patch
---

feat(pixijs): 小红书小游戏接入普通分包

在已有小红书小游戏工程中复用 `loadBundle(..., { subpackage })` 和 `loadSubpackage(name)`。分包成功后再开始读取素材，保留原生下载进度；不支持独立分包。示例在 Chromium 中模拟验收。
