---
'@weapp-vite/miniprogram-automator': patch
---

fix(automator): 修复微信开发者工具 Stable 2.02.2612020 搭配基础库 3.19.0 时的组件方法调用

该组合的原生调用会丢失组件实例上下文。自动化器现在通过已有的组件调用桥接保留方法的 `this`，其他版本组合沿用原有调用路径。
