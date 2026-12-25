---
"@weapp-vite/web": patch
"wevu": patch
"create-weapp-vite": patch
---

fix(web): 修复 Web 原生节点模板引用缺少 `$el` 的问题，使 Wot UI 密码输入框可以在真实输入节点上监听和清理粘贴事件。
