---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(chunks): 修复 path 模式漏检动态跨包引用

`sharedMode: 'path'` 现在会把静态与动态引用方共同用于判断模块是否被多个入口消费。分包内模块同时被本分包静态引用和其他包动态引用时，会按跨包约束报错，不再因静态引用方只有一个而跳过检查。
