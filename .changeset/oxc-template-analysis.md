---
"@weapp-vite/ast": patch
"@wevu/compiler": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

perf(compiler): 复用模板表达式分析和 JSX 语法树，优化脚本导入扫描与构建预检

支持快速传输的宿主默认使用 Oxc 扫描 script setup 导入，保留显式 Babel 配置与兼容回退。模板分析仅缓存与作用域无关的结果，安全调用和局部变量仍逐次判定。
