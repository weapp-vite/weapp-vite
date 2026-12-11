---
"@wevu/pixijs": patch
---

fix(pixijs): 保留排队触摸事件各自的坐标和时间

宿主复用触点对象或清空触点数组时，已经排队的 `input` 和 `touchInput` 仍按原顺序收到对应的数据。玩法不需要自行复制宿主事件。
