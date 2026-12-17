---
"weapp-vite": patch
"@weapp-vite/web": patch
"vite-plugin-performance": patch
"rolldown-require": patch
"create-weapp-vite": patch
---

fix(hmr): 升级到 Vite 8.4.4 和 Rolldown 1.5，按模块图拉取补丁，修复有状态热更新启动时找不到 `registerClient` 的问题。

服务端和小程序使用宿主配套的运行时。连续保存时复用已确认的未变模块，局部重建保留其他页面的依赖信息。新增动态导入时会补取依赖，无法补齐时改为完整刷新。

新建 Vite+ 项目使用 Vite+ 1.11.0 和 Core 8.4.4000，支持有状态热更新。宿主引擎缺少 `renderPatch` 时，开发服务在启动时自动切换到 classic 并说明原因。保存后仍会重新编译并刷新页面，但不保留页面状态。
