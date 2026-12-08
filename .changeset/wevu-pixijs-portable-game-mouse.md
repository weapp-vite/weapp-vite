---
"@wevu/pixijs": minor
---

feat(pixijs): 在 H5 和抖音 PC 复用鼠标输入

在 H5 和抖音 PC 小游戏中复用 `@wevu/pixijs/game` 的 `mouseInput`，支持悬停、按下和松开，不新增入口。H5 区分鼠标和触屏，继续支持原有触控操作；抖音移动端不调用 PC 鼠标 API。微信原有 API 不变。
