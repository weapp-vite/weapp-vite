---
"rolldown-require": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(rolldown-require): 修复加载配置时向 Rolldown 1.6 传递无效顶层 define 选项的警告

加载小程序脚本 JSON 配置时，通过 `transform.define` 注入 `import.meta.env` 和文件路径变量，移除对全局 `console.warn` 的临时覆盖。统一使用顶层 `tsconfig`，显式指定的配置优先于旧的 `resolve.tsconfigFilename`。同步更新脚手架的依赖版本。
