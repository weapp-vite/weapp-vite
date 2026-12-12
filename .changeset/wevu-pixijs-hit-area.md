---
"@wevu/pixijs": minor
---

feat(wevu): 支持自定义 2D 矩形和精灵的拾取范围

设置 `hitArea.contains(x, y)` 可在节点局部坐标下自定义点击范围，不影响绘制。省略 `hitArea` 时仍使用原有矩形边界。
