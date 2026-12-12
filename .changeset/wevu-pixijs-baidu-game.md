---
"@wevu/pixijs": minor
---

feat(pixijs): 接入百度小游戏并统一多端启动入口

从 `@wevu/pixijs/game` 导入 `startBaiduGame(createGame)`，沿用同一份玩法。入口连接百度原生画布、触摸、前后台、帧调度和包内素材；已创建上屏画布时，可作为第二个参数复用。Chromium 模拟回归和百度 IDE 或真机验收分别记录。

所有小游戏启动函数均从 `@wevu/pixijs/game` 命名导入；按目标只导入所需函数即可由构建器移除其他宿主适配。
