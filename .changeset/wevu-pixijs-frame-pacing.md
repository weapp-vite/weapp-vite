---
'@wevu/pixijs': minor
---

feat(wevu): 支持小游戏配置原生帧率和帧时间上限

`startMiniGame` 可选择 `preferredFrameRate` 让微信调整原生动画帧频率，也可用 `maxFrameDelta` 自定义玩法每帧接收的最大时间差。默认不改变宿主设置，仍支持自定义时钟与按需绘制。
