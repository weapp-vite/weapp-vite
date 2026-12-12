---
"@wevu/pixijs": minor
---

feat(pixijs): 在 H5 和抖音 PC 小游戏复用实体键盘

统一从 `@wevu/pixijs/game` 启动，玩法仍使用 `keyInput`。H5 只处理聚焦画布的按键，失焦时取消仍按住的键；不接管焦点、输入框或浏览器快捷键。抖音仅在支持的 PC 宿主注册原生监听，微信键盘行为不变。
