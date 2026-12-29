---
"rolldown-require": patch
"weapp-vite": patch
---

fix(rolldown-require): 修复加载配置时向 Rolldown 1.6 传递无效顶层 define 选项的警告

通过 transform.define 合并用户定义和文件路径变量，将脚本 JSON 配置中的 import.meta.env 定义传给该选项。统一使用顶层 tsconfig，保留显式配置相对旧 resolve.tsconfigFilename 的优先级，移除对全局 console.warn 的临时覆盖。
