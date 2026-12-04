---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 修复 Windows 下原生 tsconfig 路径映射

显式启用原生 tsconfig 路径解析时，同时注入已解析的静态别名，避免 Windows 将扩展配置中的通配符作为字面路径处理。
