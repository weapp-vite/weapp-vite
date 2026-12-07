---
'@wevu/pixijs': minor
---

feat(pixijs): 在双指手势中同时报告缩放和旋转

用 `onTransform` 获取缩放倍率、逻辑坐标中心和增量转角。原有 `onPinch` 行为不变。
