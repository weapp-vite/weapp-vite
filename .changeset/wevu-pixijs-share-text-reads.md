---
"@wevu/pixijs": patch
---

perf(wevu-pixijs): 合并同一局内并发的文本素材读取

`loadText()` 和 `loadJson()` 对同一路径或 HTTPS 地址共用一次进行中的读取。JSON 仍各自解析和校验。成功或失败都不留缓存，后续读取可以取得新内容。
