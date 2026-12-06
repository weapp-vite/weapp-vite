---
'weapp-vite': patch
'@weapp-vite/volar': patch
'create-weapp-vite': patch
---

fix(deps): 将 Vue language core 限定在声明生成插件支持的 3.3 系列，修复新项目严格安装时的 peer 依赖冲突。
