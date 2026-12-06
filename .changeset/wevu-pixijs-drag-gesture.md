---
"@wevu/pixijs": minor
---

feat(wevu): 支持小游戏轻点与单指拖动识别

可选的 `createDragGesture()` 接收小游戏 `input`，由应用设置阈值和回调，不替应用决定拖动行为或调度渲染。收到取消事件时不会误触发轻点。
