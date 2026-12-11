---
"@wevu/pixijs": minor
---

feat(pixijs): 允许按贴图透明度裁切 3D 网格

盒子和自定义贴图网格可设置 `alphaCutoff: 0.5`，让低于阈值的像素不再挡住后方场景。未设置时保持旧行为；网格整体的淡入淡出仍使用 `alpha`。
