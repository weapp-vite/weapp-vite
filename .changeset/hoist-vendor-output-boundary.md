---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(chunks): 避免主包动态入口反向加载分包依赖

使用 `sharedStrategy: 'hoist'` 时，输出到主包的动态入口和 `preserveModules` 保留在主包的模块，其共享依赖也留在主包。仅由同一普通分包内的产物使用的依赖仍可输出到该分包。
