---
'@weapp-vite/miniprogram-automator': patch
---

fix(automator): 修复最新 Stable 开发者工具的页面方法调用

DevTools 2.02.2612010 的原生 `Page.callMethod` 无法调用真实页面方法，自动化器现在通过 AppService 调用页面方法。
