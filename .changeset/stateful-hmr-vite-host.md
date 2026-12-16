---
"weapp-vite": patch
"@weapp-vite/web": patch
"vite-plugin-performance": patch
"create-weapp-vite": patch
---

fix(hmr): 将 Vite 宿主和新建项目的 Vite 版本固定到 8.4.4，配套 Rolldown 1.5 拉取式协议，避免新安装的项目无法启动有状态热更新。

已自行指定 Vite 版本的项目请将宿主依赖同步到 8.4.4，确保编译器与插件使用同一份 Vite。启动前检查受支持的 HMR 协议，缺少能力时保留结构化错误和关闭清理。
