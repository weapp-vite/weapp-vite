---
"@wevu/pixijs": minor
---

feat(pixijs): 在 H5 启动同一份小游戏玩法

从 `@wevu/pixijs/game` 导入 `startWebGame`，调用 `startWebGame(createGame, { canvas })`，用页面现有的画布接入帧循环、尺寸变化、素材和鼠标／触屏。组件卸载时调用返回的停止函数；不依赖微信 API。

画布像素倍率达到上限后，DPR 继续变化不会卡住正在触摸的游戏；松手后下一次触摸仍能操作。
