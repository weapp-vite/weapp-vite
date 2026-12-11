---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 允许取消本次小游戏分包等待

`loadSubpackage(name, { signal })` 接受 `createGameAbortController()` 或原生取消信号。换关时可取消等待和进度，不会中断共享的原生下载，其他调用仍可继续。`loadBundle()` 使用同样的分包等待规则。
