---
"@wevu/pixijs": patch
---

fix(pixijs): 修复按需 3D 渲染在只收到 WebGL 恢复通知时黑屏的问题。现在直接恢复网格和纹理，不需要业务补发丢失通知。
