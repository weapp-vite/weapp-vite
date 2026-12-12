---
'@wevu/pixijs': minor
---

feat(wevu): 支持小游戏自定义视口布局

`startMiniGame` 的 `layout` 回调可依据微信窗口与胶囊数据覆盖缩放、DPR 和四边留白。绘制与触摸、滚轮共用坐标换算；未配置时保留原有布局规则。
