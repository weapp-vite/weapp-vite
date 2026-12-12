---
"@wevu/pixijs": minor
---

feat(pixijs): 在二维和三维渲染器支持像素风采样

使用 `scaleMode: 'nearest'` 保留清晰像素边缘，使用 `scaleMode: 'linear'` 平滑缩放。离屏图层和 3D 场景沿用同一选项；省略时保留原有行为，不支持平滑开关的 2D 宿主不受影响。
