---
"@weapp-vite/react": minor
"weapp-vite": minor
"create-weapp-vite": minor
---

feat(react): 新增 `useShareAppMessage`、`useShareTimeline` 和 `usePageScroll`。

- 编译器从页面组件出发，跟踪引用到的本地子组件和自定义 hook，只为用到这些 hook 的页面生成 `onShareAppMessage`、`onShareTimeline` 和 `onPageScroll`。其他页面不会显示分享菜单，也不会监听滚动。
- 多个组件使用同一个分享 hook 时，采用最后一个非 `undefined` 的返回值。
- 开发环境下，hook 对应的事件没有启用时会输出警告。使用时需要同时升级 `weapp-vite` 和 `@weapp-vite/react`。
