---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 扩展普通小程序页面的画布接入

`useGraphicsPage()` 按构建目标选择微信、抖音或支付宝的 Canvas 节点查询；使用新接口的页面不需要在场景中调用平台 SDK。自定义宿主可用 `resolveCanvas` 提供画布、逻辑尺寸、像素比和坐标原点。宿主必须提供实际渲染上下文，旧式 CanvasContext 不作为 WebGL 或 Canvas 2D 的替代。
