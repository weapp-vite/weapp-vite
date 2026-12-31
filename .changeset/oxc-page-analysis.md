---
"@weapp-vite/ast": patch
"@wevu/compiler": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(ast): 修复 Oxc 对带类型页面钩子和组件属性的漏识别

正确处理内联 TypeScript、带查询参数的模块路径与字符串命名导入，以及包含 JSX 的页面钩子与组件转导出；组件属性扫描跳过无关对象，遇到需要词法绑定的参数时交回 Babel。
