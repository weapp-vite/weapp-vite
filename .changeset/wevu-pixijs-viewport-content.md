---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 页面和小游戏可共用安全区内容矩形

`getViewportContent()` 按逻辑像素扣除四边留白，不调整画布尺寸或触点坐标。《火把地牢》的棋盘与标题可避开侧边遮挡；《弯道冲线》不从遮挡区开始操控。
