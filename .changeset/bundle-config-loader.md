---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 补齐 `bundle` 配置加载器对无 `type` 项目的支持。

`bundle` 加载器会把未声明模块类型的项目按 CJS 处理，纯 ESM 依赖随之被降级为 `require` 而加载失败；现在这类配置仍先按 Vite 原有语义加载，只有确实遇到 ESM-only 依赖失败时才改用临时 `.mts` 入口重试。未失败的 CommonJS 配置（包括无 `type` 项目里的 `require.resolve`）以及显式 CommonJS 配置（`.cjs`、`.cts`、`"type": "commonjs"`）保持原有解析语义。临时入口优先写入最近的 `node_modules/.vite-temp`，目录不可写时回退到配置目录；临时入口、依赖列表、错误与诊断信息都会映射回原始配置路径，临时文件在加载后删除，重试成功后不再输出首次失败日志。`bundle` 加载期间也不再输出 Vite 未来 `native` 默认的兼容性提示。
