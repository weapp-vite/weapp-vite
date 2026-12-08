---
"@wevu/pixijs": minor
---

feat(pixijs): 在 H5 复用小游戏手柄输入

通过 `@wevu/pixijs/game` 的 `startWebGame` 启动后，玩法可用原有的 `getGamepads()` 读取画布所在窗口的手柄。不增加平台子入口、轮询或合成事件；浏览器没有授权或不支持时返回空列表，微信手柄接口不变。
