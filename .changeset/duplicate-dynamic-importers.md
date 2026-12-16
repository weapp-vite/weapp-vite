---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(chunks): duplicate 策略将动态引用计入共享模块消费方

`sharedStrategy: 'duplicate'` 判断模块是否只被单个普通分包复用时，过去只统计静态 `import`。如果主包或其他普通分包还通过 `import()` 引用该模块，构建仍会把它下沉到该分包的 `common.js`，让主包生成指向分包的 `require`。现在与 `hoist` 一致，静态与动态引用方都参与判定，包括经过中间模块的引用；分包内的模块被其他分包动态引用时，与静态引用一样按跨包引用报错。该跨包约束同样作用于 `path` 与 `preserveModules` 保留的模块。
