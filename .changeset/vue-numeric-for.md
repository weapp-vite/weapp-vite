---
"@wevu/compiler": patch
"@mpcore/simulator": patch
---

fix(compiler): 修复 Vue 数字 v-for 的循环项和动态样式错位问题

数字范围的项从 1 开始，索引从 0 开始。非整数、负数和非有限数渲染空列表。模拟器中的原生 wx:for 保持微信的零起始行为。
