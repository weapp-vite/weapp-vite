---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(react): 静态模板按 `@weapp-vite/react` 导入来源识别宿主组件，非入口 TSX 不再输出 `.wxml`，React 项目的无扩展名 JSX/TSX 导入改由 Vite 解析。
