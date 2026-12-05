---
"@weapp-core/constants": patch
"@weapp-vite/i18n": patch
"@weapp-vite/mcp": patch
"@weapp-vite/react": patch
"@weapp-vite/web": patch
"@wevu/compiler": patch
"@wevu/test-utils": patch
"@wevu/web-apis": patch
"wevu": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(react): 修复嵌套节点的一次点击重复触发祖先处理函数的问题。子节点调用 `stopPropagation()` 后，即使随即移除自身，也不会再触发 React 祖先的点击处理函数。

静态原生组件同时声明 `onTap` 和 `onTapCapture` 时仍保留两个原生绑定，以接收只捕获或只冒泡的自定义 `tap`；同时经过两个阶段的点击在该组件上仍可能重复触发。
