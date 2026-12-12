---
"@weapp-vite/upload": minor
"weapp-vite": major
"create-weapp-vite": patch
---

refactor: 将上传/预览执行层抽离为独立包 `@weapp-vite/upload`，可在不依赖 weapp-vite 编译器的情况下上传已构建产物；该包改为 `weapp-vite` 的可选 peer，使用上传或预览命令前需显式安装，普通安装与构建不再默认包含它。
