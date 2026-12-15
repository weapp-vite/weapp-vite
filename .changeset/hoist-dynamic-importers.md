---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(chunks): 修复 hoist 遗漏动态引用导致的跨分包加载错误

使用 `sharedStrategy: 'hoist'` 时，主包或其他普通分包通过 `import()` 直接或间接使用的共享模块会保留在主包。仅在同一普通分包内复用且可安全下沉的模块仍输出到该分包。
