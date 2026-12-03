---
"@mpcore/simulator": patch
---

fix(simulator): 支持微信小程序 `navigateTo` 的页面通信通道。打开页和目标页可通过 `eventChannel` 双向收发消息；嵌套打开同一路由时，回复仍发回各自的打开页。
