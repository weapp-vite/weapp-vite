---
'@weapp-vite/web': patch
---

fix(web): 恢复 WebGL Canvas 触摸事件的捕获和冒泡

Web 端 `type="webgl"` 的触摸事件与 `type="2d"` 一致，父容器也能监听，事件保留标准坐标和画布内相对坐标。不影响旧版 Canvas。
