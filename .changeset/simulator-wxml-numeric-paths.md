---
'@mpcore/simulator': patch
---

fix(simulator): 修复 WXML 数字下标兼容处理误改小数和字符串的问题，确保属性和文本绑定中的小数保留原值。

修复模板 `data="{{label, props}}"` 的简写传参，避免最后一个字段为对象时丢失其他字段，导致输入框等节点在模拟器中不显示。
