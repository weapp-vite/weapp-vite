---
"wevu": patch
"create-weapp-vite": patch
---

fix(wevu): 避免作用域插槽属性 observer 在运行时挂载前求值 computed，修复模板运行时出现 “Cannot read properties of undefined (reading '0')” 的报错。
