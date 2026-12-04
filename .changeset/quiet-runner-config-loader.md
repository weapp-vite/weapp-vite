---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 默认使用原生配置加载器并修复 Bun 与路径别名兼容性

开发和 CLI 配置读取默认使用 Vite 的 native loader，Bun 使用可重复求值的 bundle loader，保留显式 loader 配置和 native 加载失败时的兼容回退。修复 TypeScript 路径别名匹配器保留通配符时的发布构建失败。
