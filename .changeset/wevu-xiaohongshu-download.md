---
"@wevu/pixijs": patch
---

feat(pixijs): 小红书小游戏接入远程图片和原生下载

沿用 `loadImage({ url })` 和 `downloadAsset(url)`。取消等待或停局后忽略宿主晚到的回调，不假定平台支持传输中止或下载进度。宿主没有文件读取能力时，远程文本和二进制素材会在开始下载前拒绝。
