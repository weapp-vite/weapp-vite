---
"@mpcore/simulator": patch
---

fix(simulator): 表单提交读取原生输入和 picker 的实际编辑值

无需在输入或选择事件中将值写回页面 data。无关的重渲染保留编辑值；控件移除、value 绑定变化或所属表单重置时清除对应编辑状态。
