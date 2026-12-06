---
'@weapp-vite/volar': patch
'weapp-vite': patch
---

fix(weapp-vite): 将 `weapp-vite` 和 `@weapp-vite/volar` 的 `@vue/language-core` 与 `vue-tsc` 对齐到 `3.3.14`，避免 npm 和 pnpm 严格安装时选中 `rolldown-plugin-dts@0.30.4` 不支持的 `3.4.x`。
