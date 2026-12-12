---
"@wevu/pixijs": patch
---

fix(pixijs): 兼容不返回播放 Promise 的旧 WebView

`playSound()` 不再因为浏览器的 `play()` 没有返回值就误报错误并停止音效。现代浏览器仍报告 Promise 拒绝，旧容器仍可通过原生媒体事件报告错误。
