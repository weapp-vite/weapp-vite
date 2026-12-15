---
'@weapp-vite/web': patch
---

fix(web): 保持新版 Canvas 的显示尺寸与组件布局一致

Web 端 `type="2d"` 和 `type="webgl"` 画布的位图随 DPR 扩大时，不再放大或裁切实际显示。旧版 Canvas 的行为不变。
