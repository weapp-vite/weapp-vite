---
"weapp-vite": patch
"@weapp-vite/web": patch
"vite-plugin-performance": patch
"rolldown-require": patch
"create-weapp-vite": patch
---

fix(hmr): 升级到 Vite 8.4.4 和 Rolldown 1.5，按模块图拉取补丁，修复有状态热更新启动时找不到 `registerClient` 的问题。

新建 Vite+ 项目使用 Vite+ 1.11.0 和 Core 8.4.4000，支持有状态热更新。宿主引擎缺少 `renderPatch` 时，开发服务在启动时自动切换到 classic 并说明原因。保存后仍会重新编译并刷新页面，但不保留页面状态。
