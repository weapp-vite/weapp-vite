---
'@wevu/compiler': patch
---

perf(wevu-compiler): 缓存 nativeSlotContext 共享模块静态分析结果并早停冗余 AST 遍历

在单次编译共享的 `nativeSlotContextCache` 生命周期内按单文件 `SourceFacts` 弱引用缓存 JS/TS 模块的静态分析结果（附带传递依赖快照校验与并发去重、环依赖防死锁），并在依赖模块已确定需要保留上下文且不含动态导入时跳过冗余作用域构建与全量 Babel AST 遍历。
