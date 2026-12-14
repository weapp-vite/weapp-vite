---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 进度动画直接配置缓动

`animateProgress()` 支持 `ease`，只改变交给绘制回调的进度，不改变提示点、完成时机或帧调度。首尾保留 `0` 和 `1`，可复用贝塞尔、阶梯或自定义曲线。《靶场对抗》和 2D／WebGL 像素验收使用同一个接口。
