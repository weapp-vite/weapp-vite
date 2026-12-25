---
"weapp-vite": patch
"create-weapp-vite": patch
---

perf(hmr): 没有使用 `@config` 的 Tailwind 样式保持原生扫描模式，避免首次保存时重建编译引擎。存在配置文件时仍复用经依赖校验的扫描规则。同一轮构建内复用共享模块的样式依赖读取，减少大量组件同时注册时的重复工作。
