---
"@wevu/compiler": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

perf: 合并 WXML 表达式规范化和预加载扫描中的重复遍历，跳过无关脚本的处理。
