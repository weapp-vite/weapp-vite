---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 3D 投影拾取支持目标级触控半径

`pickProjected()` 接受 `radiusOf`，可在同一组目标中给小机关、按钮或路标设置不同的逻辑像素半径，保留全局 `radius` 上限。命中范围重叠时选最近的有效目标，不受设备像素比影响。《浮阶谜径》用同一接口处理未命中盒体的触点。
