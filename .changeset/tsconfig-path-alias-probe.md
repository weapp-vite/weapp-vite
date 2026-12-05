---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 兼容新版 get-tsconfig 的通配符路径映射

使用 TypeScript 路径映射时，通过占位路径解析别名根目录，避免新版 get-tsconfig 返回字面量通配符导致消费者构建失败。
