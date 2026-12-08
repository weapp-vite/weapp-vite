---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 补齐 `bundle` 配置加载器对无 `type` 项目的支持。

`bundle` 加载器会把未声明模块类型的项目按 CJS 处理，ESM-only 依赖随之被降级为 `require` 而加载失败；这类配置仍先按 Vite 原有语义加载，只有确实遇到 ESM-only 依赖失败时才通过临时 `.mts` 入口重试。重试的支持契约仅覆盖配置入口使用标准 ESM（`import` / `export default`）的情况；配置入口若使用隐式 `require`、`require.resolve`、`module.exports` 或 `exports`，会给出迁移提示。辅助模块中的隐式 CommonJS 用法不属于自动检测或兼容范围，需要时应使用 ESM；若需 `require` 语义，可显式绑定 `import { createRequire } from 'node:module'` 与 `const require = createRequire(import.meta.url)`。未触发重试的配置以及显式 CommonJS 配置（`.cjs`、`.cts`、`"type": "commonjs"`）保持 Vite 原有行为。临时入口优先写入配置目录内自带空 `node_modules` 的隔离入口目录；配置目录无法创建或不可写时，回退到最近的 `node_modules/.vite-temp`。诊断和依赖列表映射回原始配置路径，临时文件加载后删除，重试成功后不输出首次失败日志。判断模块类型时会先移除 `package.json` 的 UTF-8 BOM；无法读取或解析的清单会被跳过并继续向上查找。`bundle` 加载期间也不输出 Vite 未来 `native` 默认的兼容性提示。
