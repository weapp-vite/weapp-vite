---
"@wevu/pixijs": patch
---

fix(pixijs): 修复按需 3D 渲染在只收到 WebGL 恢复通知时黑屏的问题。现在直接恢复网格和纹理，不需要业务补发丢失通知。

对于未提供 Canvas 事件接口的宿主，开启 `contextRecovery` 后即使上下文在两次绘制之间丢失又恢复，也能在下一次绘制恢复网格和纹理。
