---
wevu: patch
---

fix(wevu): 修复 Linux 构建的 store 类型声明路径

Linux 构建曾将 `store` 类型声明输出到 `dist/store/index.d.mts`，与包导出的 `dist/store.d.mts` 不一致。显式指定入口文件后，各平台均使用同一声明路径。
