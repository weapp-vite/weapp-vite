---
'@wevu/compiler': patch
'wevu': patch
'weapp-vite': patch
'create-weapp-vite': patch
---

perf(compiler): 使用 Oxc 转换 Vue JSX 和 TSX，减少独立脚本和单文件组件编译时的重复处理，保留小程序动态节点、指令和插槽语义，修复状态保持热更新后点击动态节点时显示旧值的问题。
