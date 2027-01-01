---
'@weapp-vite/miniprogram-automator': patch
---

fix(automator): 微信开发者工具冷启动时先等待页面入栈，再读取当前页，避免页面尚未注册时提示 rawPath 为空。仍需在原超时时间内取得有效的原生页面标识和路径。
