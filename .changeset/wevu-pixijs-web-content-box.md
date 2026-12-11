---
"@wevu/pixijs": patch
---

fix(pixijs): 以画布内容区计算 Web 游戏尺寸和输入位置

H5 和 App WebView 可以直接给画布设置 CSS 边框和内边距。玩法宽高、触摸、鼠标、滚轮和安全区使用同一绘制内容区；不改变原生小游戏入口或平台配置。
