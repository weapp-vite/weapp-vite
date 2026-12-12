---
"@wevu/pixijs": minor
---

feat(pixijs): 在 H5 和抖音 PC 小游戏复用滚轮输入

统一从 `@wevu/pixijs/game` 启动，玩法仍使用 `wheelInput`。H5 以画布逻辑坐标派发滚轮，保留浏览器滚动单位且不拦截页面滚动或缩放。抖音只在支持的 PC 宿主注册原生监听；微信原始坐标和滚动量的处理不变。
