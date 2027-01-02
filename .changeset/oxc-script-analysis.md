---
"@weapp-vite/ast": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

perf(ast): 修复 Oxc 对带类型和 JSX 页面钩子、转导出及组件属性的识别，按需加载 Babel，并保留复杂脚本的兼容回退
