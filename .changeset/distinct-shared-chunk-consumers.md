---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 修复分包根目录名含路径分隔符或特殊字符时，不同分包组合的共享模块可能合并为同一块、导致重复打包的问题。
