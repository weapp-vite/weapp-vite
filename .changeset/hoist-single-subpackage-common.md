---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(chunks): hoist 策略将仅被单个分包消费的模块输出到该分包

构建时，`sharedStrategy: 'hoist'` 过去会把位于主包目录、但只被同一分包内多个模块引用的普通业务模块输出到根级 `common.js`。现在这类模块直接生成 `<分包根>/common.js`；主包或其他分包也消费该模块时仍按既有规则提升到主包。
