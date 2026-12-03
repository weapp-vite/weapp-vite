---
"@mpcore/simulator": patch
---

fix(simulator): 修复原生点击事件跨组件和插槽冒泡时的 `target` 与 `mark`：监听器读取所在模板可见的目标 ID、数据集和最近的同名标记，不再泄露子组件内部节点的信息。
