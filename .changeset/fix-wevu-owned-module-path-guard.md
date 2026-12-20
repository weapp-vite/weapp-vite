---
'weapp-vite': patch
---

fix(weapp-vite): 校验 `resolveWevuPreservedModulePath` 的 `wevu` 包归属，避免路径含 `/wevu/dist/` 的 scoped 包或 workspace 子包被误判为官方 `wevu` 运行时模块。
