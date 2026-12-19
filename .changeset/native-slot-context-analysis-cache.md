---
'@wevu/compiler': patch
'weapp-vite': patch
'create-weapp-vite': patch
---

perf(wevu-compiler): 缓存 nativeSlotContext 共享模块静态分析结果并早停冗余 AST 遍历

开启原生插槽上下文后，共享模块减少重复解析。重新编译时仍检查实际依赖目标，避免并发保存或同名文件切换后沿用旧结果。保留带注释的动态导入及泛型、括号和转义写法的 `require` 依赖。
