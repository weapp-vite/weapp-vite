---
"weapp-vite": patch
"@weapp-vite/web": patch
"vite-plugin-performance": patch
"rolldown-require": patch
"create-weapp-vite": patch
---

fix(hmr): 升级到 Vite 8.4.4 和 Rolldown 1.5，按模块图拉取补丁，修复有状态热更新启动时找不到 `registerClient` 的问题。

新建 Vite+ 项目使用 Vite+ 1.10.0 和 Core 8.4.2000。有状态热更新要求宿主引擎提供 `renderPatch`，该版本的 Vite+ 内置引擎尚未提供此接口。需要有状态热更新时请选择 Vite 8.4.4。
