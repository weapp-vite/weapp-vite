---
'@weapp-vite/ast': patch
'@wevu/compiler': patch
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 修复分包异步分析边界、复制共享块路径重写与 componentPlaceholder 校验

- `@weapp-vite/ast`：`getRequireAsyncLiteralToken` 忽略计算属性 `require[async]`，避免将其误改写为内部异步目标标记。
- `@wevu/compiler`：编译 Vue SFC 配置时同步将 `componentPlaceholder` 键名及已声明自定义占位组件名对齐为 kebab-case，与规范化后的 `usingComponents` 保持一致。
- `weapp-vite`：
  - 扩展 `requireAnalysis` 模块过滤至 `.vue` SFC 及 `.mts`/`.cts`/`.mjs`/`.cjs`/`.tsx`/`.jsx`（并跳过虚拟模块与非脚本子请求），防止跨分包异步代码在 `.vue`/`.mts` 中漏转或泄漏至主包；
  - 支持改写 `sharedStrategy: 'duplicate'` 复制/本地化生成的 `.js` `OutputAsset` 中的 `require.async` 目标标记并同步组合 `.map` 源码映射，同时让 classic HMR 局部发布保留此类异步目标依赖；
  - 在 `weapp` 平台输出最终 JSON 时新增非阻断 `componentPlaceholder` 静态校验警告，并收紧 `wv analyze` 的占位覆盖判定口径。
