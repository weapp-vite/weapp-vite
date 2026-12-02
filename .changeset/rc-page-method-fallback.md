---
"@weapp-vite/miniprogram-automator": patch
---

fix(automator): 兼容 RC 开发者工具的页面方法调用

将 RC 开发者工具中失效的页面协议方法调用切换到 AppService fallback，恢复 `Page.callMethod` 在真实运行时中的同步与异步方法调用。
