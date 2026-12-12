---
"@wevu/pixijs": minor
---

feat(pixijs): 无纹理 3D 网格可在创建时指定透明度

`createMesh(vertices, { alpha: 0.45 })` 不需要占位 UV。使用贴图时仍需提供每顶点一组 UV，原有纹理和深度混合行为不变。
