---
"@wevu/pixijs": minor
---

feat(pixijs): 支持按需恢复 WebGL 上下文资源

3D 渲染可开启 `contextRecovery`，在宿主恢复 WebGL 上下文后重建 GPU 资源，保留网格对象和业务状态。支持自定义宿主事件，默认不保留额外的几何副本。
