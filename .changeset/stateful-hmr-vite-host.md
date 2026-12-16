---
"weapp-vite": patch
"@weapp-vite/web": patch
"vite-plugin-performance": patch
"rolldown-require": patch
"create-weapp-vite": patch
---

fix(hmr): 升级到 Vite 8.4.4 和 Rolldown 1.5，按模块图拉取补丁，修复有状态热更新启动时找不到 `registerClient` 的问题。

有状态热更新要求宿主引擎提供 `renderPatch`。旧版 Vite 和尚未提供该接口的 Vite+ 内置引擎不支持此模式，单独安装顶层 Rolldown 不会改变宿主的解析结果。
