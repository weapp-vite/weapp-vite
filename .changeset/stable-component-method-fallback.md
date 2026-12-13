---
'@weapp-vite/miniprogram-automator': patch
---

fix(automator): 修复最新 Stable 组件方法调用

微信开发者工具 Stable 2.02.2612010 与基础库 3.18.2 的原生组件方法协议会丢失组件实例上下文，自动化器现在通过真实组件 caller 桥接调用。
