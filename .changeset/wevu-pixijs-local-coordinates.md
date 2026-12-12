---
"@wevu/pixijs": minor
---

feat(wevu): 支持 2D 节点局部坐标与画布坐标互转

用 `toLocal(x, y)` 将触点转成节点局部坐标，用 `toGlobal(x, y)` 反向转换。支持父子变换、自定义拾取及复用输出点，不需要手动处理画布像素比。
