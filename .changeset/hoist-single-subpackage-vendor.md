---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(chunks): hoist 策略按消费者落位分包独占 vendor

`hoist` + `sharedMode: 'common'` 下，第三方依赖按消费者落位：同一普通分包内复用或需要动态成块的依赖输出到该分包的 `<分包根>/vendors.js`，主包内复用或跨包复用的依赖输出到根 `vendors.js`；仅被单个消费者静态引用的依赖（无论在主包还是分包）不单独抽块，直接内联。
