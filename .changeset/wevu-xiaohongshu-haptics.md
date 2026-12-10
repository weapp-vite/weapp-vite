---
"@wevu/pixijs": patch
---

feat(pixijs): 为小红书小游戏接入原生触感反馈

已有小红书小游戏可沿用 `context.vibrate()` 请求轻振、中振、重振或长振。不支持、被拒绝、切后台或停局后发起的新请求返回 `false`，不影响玩法。
