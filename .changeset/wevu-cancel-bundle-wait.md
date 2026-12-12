---
"@wevu/pixijs": patch
---

feat(pixijs): `assets.loadBundle` 支持可选的 `signal`

换关或退出加载页时可取消本次素材等待与进度，不影响其他调用共用的分包或已开始加载的素材。
