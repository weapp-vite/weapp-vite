---
"@weapp-vite/react": minor
"weapp-vite": minor
"create-weapp-vite": minor
---

feat(react): 支持以 TSX 默认导出组件作为 App 和页面入口，并提供生命周期 hooks。

- 页面 `index.tsx` 和 `app.tsx` 默认导出组件后，由编译器生成原生 `Page()` / `App()` 注册代码；已有的手写入口保持不变。使用时需要同时升级 `weapp-vite` 和 `@weapp-vite/react`。
- `@weapp-vite/react` 新增 `useLaunch`、`useLoad`、`useReady`、`useShow`、`useHide`、`useUnload`、`usePullDownRefresh`、`useReachBottom` 和 `useRouter`。
- 修复静态模板中文本在空与非空之间切换时不更新的问题；原生事件之外的更新改变静态结构时会报告错误，不再静默丢失。
- 修复组件存在条件提前 `return` 时仍生成静态模板的问题：`renderMode: 'auto'` 现在改用动态模板，`static` 会报告错误。手写入口的视图如有提前 `return`，root 的渲染模式需要改为 `'tree'`。
