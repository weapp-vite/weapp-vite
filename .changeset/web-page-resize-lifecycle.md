---
'@weapp-vite/web': patch
---

fix(web): 让页面和组件收到窗口尺寸变化

Web 预览窗口尺寸变化时，当前页面的 `onResize` 和组件的 `pageLifetimes.resize` 能收到新的逻辑宽高。使用 `useGraphicsPage()` 的 2D 和 WebGL 画布随布局重绘，不需要另绑窗口监听。
