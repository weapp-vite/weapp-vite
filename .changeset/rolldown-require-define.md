---
"rolldown-require": patch
---

fix(rolldown-require): 修复加载配置时向 Rolldown 1.6 传递无效顶层 define 选项的警告

通过 transform.define 合并用户定义和文件路径变量，使用顶层 tsconfig 选项，移除对全局 console.warn 的临时覆盖。
