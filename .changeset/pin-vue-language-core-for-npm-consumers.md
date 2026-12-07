---
'weapp-vite': patch
'@weapp-vite/volar': patch
---

fix(weapp-vite): 修复严格 peer 安装时 `@vue/language-core` 与 `rolldown-plugin-dts@0.30.4` 的依赖冲突，固定到兼容的 `3.3.14`。
