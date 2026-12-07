---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 补齐 `bundle` 配置加载器对无 `type` 项目的支持。

`bundle` 加载器会把未声明模块类型的项目按 CJS 处理，纯 ESM 依赖随之被降级为 `require` 而加载失败；现在这类配置仍先按 Vite 原有语义加载，只有确实遇到 ESM-only 依赖失败时才改用临时 `.mts` 入口重试。未失败的 CommonJS 配置（包括无 `type` 项目里的 `require.resolve`）以及显式 CommonJS 配置（`.cjs`、`.cts`、`"type": "commonjs"`）保持原有解析语义。临时入口优先写入配置目录内自带空 `node_modules` 的隔离入口目录，让 Vite 的最终 bundle 写进可写的 `.vite-temp`，而运行时 `import()` 仍会向上解析到项目自己的依赖；配置目录无法创建或不可写时，回退到最近的 `node_modules/.vite-temp`。临时入口、依赖列表、错误与诊断信息（包括运行时导入失败引用的临时 bundle 文件名）都会映射回原始配置路径，临时文件在加载后删除，重试成功后不再输出首次失败日志，配置缺少默认导出时按 Vite 原生 ESM 语义报错，不会泄露临时入口。判断模块类型时会先移除 `package.json` 的 UTF-8 BOM；无法读取或解析的清单会被跳过并继续向上查找，均与 Vite 自身的清单读取保持一致。`bundle` 加载期间也不再输出 Vite 未来 `native` 默认的兼容性提示。
