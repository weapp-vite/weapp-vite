---
"@mpcore/simulator": patch
---

fix(simulator): 原生点击先从外向内触发捕获监听器，再从内向外冒泡。事件跨组件或插槽时，`target` 和 `mark` 只包含当前监听器所在模板可见的目标和标记。
