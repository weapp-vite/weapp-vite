---
'weapp-vite': patch
---

perf(hmr): 分块校验 12 MiB 及以上的快照输入，降低有状态热更新处理超大文件时的峰值内存占用
