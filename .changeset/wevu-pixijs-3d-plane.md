---
"@wevu/pixijs": minor
---

feat(pixijs): 支持直接创建带纹理的 3D 平面

用 `scene.plane({ width, height, texture, alphaCutoff })` 添加路牌或特效贴片；自管渲染列表可用 `renderer.createPlane()`。平面具备完整 UV，换图保留世界尺寸，既有纹理裁切和上下文恢复规则不变。
