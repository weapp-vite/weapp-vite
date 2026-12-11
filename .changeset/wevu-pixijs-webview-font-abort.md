---
"@wevu/pixijs": patch
---

fix(pixijs): 兼容旧 WebView 的自定义字体加载

支持 `FontFace` 的 WebView 即使没有 `AbortSignal.throwIfAborted()`，`loadFont()` 也能注册和返回字体名。停止游戏后仍会拒绝未完成的请求，不会把晚到的字体注册到页面。
