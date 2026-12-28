---
"@wevu/compiler": patch
"weapp-vite": patch
"wevu": patch
"create-weapp-vite": patch
---

perf: 减少模板组件元数据清理时的 AST 遍历和 wevu 数据转换时的路径拼接，整理有状态热更新的会话处理。
