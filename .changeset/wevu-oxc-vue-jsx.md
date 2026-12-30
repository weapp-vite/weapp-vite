---
'@wevu/compiler': patch
'wevu': patch
'create-weapp-vite': patch
---

perf(compiler): 使用 Oxc 转换 Vue JSX 和 TSX，减少独立脚本和单文件组件编译时的重复处理，保留小程序动态节点、指令和插槽语义。
