---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(react): 修复页面模板可能误用同一 TSX 模块内其他组件的问题。将私有行组件写在页面前面，不再让整页只剩下行组件的 WXML。

静态模板的视图模块应导出唯一可识别的页面函数。模块可包含私有辅助组件、类型导出和指向同一函数的导出别名；无法确定根时，`auto` 对无原生 bridge 的视图使用动态模板，`static` 则给出诊断。
