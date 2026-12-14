---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 关键帧可复用三次贝塞尔缓动

从页面和小游戏入口导入 `createCubicBezierEasing()`，可将设计稿的 `cubic-bezier()` 参数直接用于 2D 或 3D 关键帧。粒子实验台的光晕和《浮阶谜径》的坠落使用同一接口，不需要另起帧时钟。
