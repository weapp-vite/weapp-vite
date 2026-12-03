---
"@mpcore/simulator": patch
---

fix(simulator): 修复微信小程序模拟器中 `wx.createSelectorQuery()` 的作用域。普通选择器只查询页面或指定组件所声明的节点；使用 `>>>` 可显式跨组件查询，不再触发 CSS 解析错误。
