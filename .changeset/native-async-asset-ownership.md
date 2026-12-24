---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 补齐原生异步分包入口的依赖追踪，保留主包和独立分包共同使用的静态资源。

`wv analyze --json` 可分别查看原生异步目标与同步依赖。监听构建中，主包新增或撤销原路径引用时不再遗漏资源或保留多余副本。

生产构建中，分包已使用本地运行时且主包不再引用时，移除多余的主包 Rolldown 运行时。
