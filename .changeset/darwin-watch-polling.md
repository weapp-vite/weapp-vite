---
'weapp-vite': patch
---

fix(weapp-vite): macOS 开发监听默认使用轮询保障目录变更通知。

macOS 下 Vite 与 Chokidar 默认使用 100ms 轮询，显式 watcher 后端及 `CHOKIDAR_*` 配置仍可覆盖该默认值。
