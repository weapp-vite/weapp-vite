---
"@weapp-vite/upload": minor
"weapp-vite": minor
"create-weapp-vite": patch
---

feat(upload): 新增独立包 `@weapp-vite/upload`，可直接上传或预览已构建的小程序，无需安装 `weapp-vite` 编译器。

`weapp-vite` 默认安装该包，仅在上传或预览时加载。已有项目可继续使用 `wv upload`、`wv preview` 和 `wv build --upload`，各平台官方 SDK 仍按需安装。
