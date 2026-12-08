---
"@wevu/pixijs": minor
---

feat(pixijs): 接入支付宝小游戏的画布、输入和素材

从 `@wevu/pixijs/game/alipay` 导入 `startAlipayGame(createGame)`，沿用微信小游戏或 H5 的玩法。入口使用支付宝原生画布、触摸、前后台和包内素材，可复用已有上屏画布。抬起和取消使用最后已知的触点位置；本地浏览器回归不等同于支付宝 IDE 或真机验收。
