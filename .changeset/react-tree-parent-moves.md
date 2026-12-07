---
"@weapp-vite/react": patch
---

fix(react): 动态树跨父级移动时同步更新原父级

同一批次写入节点移动后的树结构，避免原父级保留已移动节点。
