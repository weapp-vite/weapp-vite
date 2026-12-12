---
'@wevu/pixijs': patch
---

fix(pixijs): 避免系统时间变化干扰小游戏帧步长

支持标准毫秒时钟的宿主中，`frame(seconds)` 默认按实际经过时间推进。旧宿主回退、自定义 `clock`、原生帧率设置及首帧和回前台的行为不变。
