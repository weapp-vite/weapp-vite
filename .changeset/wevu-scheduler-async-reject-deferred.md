---
"wevu": patch
---

fix(scheduler): 修复异步任务 reject 且存在重入延迟任务时未排空延迟队列导致后续 `queueJob` 永久锁死的问题
