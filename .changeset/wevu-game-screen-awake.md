---
"@wevu/pixijs": patch
---

feat(pixijs): 可选保持游戏前台屏幕常亮

返回 `keepScreenOn: true`，可在微信、抖音和支持 Screen Wake Lock 的 H5／App WebView 申请前台常亮。默认不申请，切后台或停局释放本局请求。
