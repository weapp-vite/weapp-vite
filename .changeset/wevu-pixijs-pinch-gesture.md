---
"@wevu/pixijs": minor
---

feat(wevu): 支持整批触点和双指缩放识别

小游戏可以用 `touchInput` 同时读取一批逻辑触点，并选择 `createPinchGesture()` 获取双指倍率和中心。原有逐指 `input` 不变，缩放、平移和刷新仍由应用决定。
