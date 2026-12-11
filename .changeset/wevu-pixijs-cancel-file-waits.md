---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 支持取消文件素材等待

`loadText()`、`loadJson()` 和 `loadBytes()` 接受 `signal`。离开关卡可取消本次等待，不影响并发读取同一素材的调用；取消后不会开始 JSON 解码或读取已取消的临时二进制文件。
