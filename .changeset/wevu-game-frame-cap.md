---
"@wevu/pixijs": patch
---

feat(pixijs): 支持按游戏实例限制连续帧率

在玩法返回值设置 `maxFrameRate`，可在 H5、App WebView 和小游戏中跳过过密的连续帧。不改变宿主帧率；按需帧、实际布局变化和回前台仍能立即刷新。
