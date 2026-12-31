---
"@weapp-vite/ast": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

perf(weapp-vite): 延迟 WXS 和 Filter 的 Babel 核心加载，读取 Vue 配置宏时避免预加载转换后端
