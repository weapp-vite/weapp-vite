---
'@wevu/pixijs': minor
---

feat(pixijs): 在双指手势中同时报告缩放和旋转

用 `onTransform` 获取缩放倍率、逻辑坐标中心和增量转角；只需要缩放和中心时仍用 `onPinch`。正常抬手会补报最后一段位移，取消不触发更新。
