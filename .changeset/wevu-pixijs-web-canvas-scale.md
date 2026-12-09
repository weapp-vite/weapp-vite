---
"@wevu/pixijs": patch
---

fix(pixijs): 统一缩放画布的 Web 游戏输入坐标

嵌入 H5 或 App WebView 的页面可用正向 CSS 缩放画布。玩法仍用原来的逻辑尺寸，点击、触摸和滚轮命中同一位置，原始滚动量与鼠标移动量不变。
