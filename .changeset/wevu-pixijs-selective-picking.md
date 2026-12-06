---
'@wevu/pixijs': minor
---

feat(pixijs): 支持 2D 装饰层点击穿透和按需拾取筛选

`pickable: false` 让节点与子树继续绘制但不拦截拾取。`hitTest` 可接收一次性筛选函数，在已命中的候选中继续向下查找。
