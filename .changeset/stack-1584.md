---
"@wevu/compiler": patch
"weapp-vite": patch
"wevu": patch
"create-weapp-vite": patch
---

perf: 减少 wevu 类名和样式归一化的临时分配，优化组件导入与页面宏扫描，修复嵌套可选链转换。
