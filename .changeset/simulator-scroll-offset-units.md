---
"@mpcore/simulator": patch
---

fix(simulator): 修复原生 `scroll-view` 的 `scroll-left` 和 `scroll-top` 将带 `px` 或 `rpx` 的偏移当作零的问题。查询偏移和滚动事件返回应用视窗尺寸换算后的像素值，仍遵守滚动轴及内容范围。
