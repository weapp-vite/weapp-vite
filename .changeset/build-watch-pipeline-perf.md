---
'weapp-vite': patch
'create-weapp-vite': patch
---

perf(weapp-vite): 优化构建级真实路径解析、开发依赖图预热去重与分块前缀缓存

- `realpathScope` 新增幂等、引用计数的构建级缓存（`buildStart` 启用、`watchChange` 失效、`buildEnd(error)`/`closeBundle`/`closeWatcher` 释放，解析失败永不缓存）；
- `ModuleGraphService.syncDevGraph` 在单次同步内跨入口共享 `visited` 集合，避免多入口共享依赖重复触发 `transformRequest`；
- `createRequireAnalysisPlugin` 在源码不含 `require` 且无需分析原生动态 `import()` 时短路跳过整文件 AST 解析并清空异步依赖元数据；
- `summarizeImportPrefixes` 按构建 `ctx` 复用分块前缀计算缓存并在策略参数变化或 `resetTakeImportRegistry` 时失效。
