---
"@wevu/compiler": patch
"wevu": patch
---

fix(compiler): 修复页面调用 useAsyncPullDownRefresh 时未注入下拉刷新特性的问题

宿主在 startPullDownRefresh 返回前已派发页面事件时，运行时跳过重复补发。
