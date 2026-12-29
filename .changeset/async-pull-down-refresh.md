---
"@wevu/compiler": patch
"wevu": patch
"create-weapp-vite": patch
---

fix(compiler): 修复页面调用 useAsyncPullDownRefresh 时未注入下拉刷新特性的问题

微信原生下拉刷新由页面事件触发一次。兼容宿主按页面处理同步和异步事件，缺少事件时补发，页面隐藏或卸载后取消补发。
