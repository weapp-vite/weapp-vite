---
'@weapp-core/constants': patch
'@weapp-vite/react': patch
weapp-vite: patch
create-weapp-vite: patch
---

fix(react): 静态 tap 按捕获和冒泡阶段分别转发

静态 WXML 为 tap 捕获和冒泡绑定分别调用阶段转发入口，React root 只派发对应阶段，避免原生组件捕获回调和祖先冒泡回调各自重复分发完整路径。capture-only 与 direct bubble 事件继续分别可达。旧页面实例缺少阶段入口时由静态 root 自动补装，保留已有同名方法。
