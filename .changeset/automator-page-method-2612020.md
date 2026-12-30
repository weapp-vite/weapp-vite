---
'@weapp-vite/miniprogram-automator': patch
---

fix(automator): 修复微信开发者工具 2.02.2612020 中 `page.callMethod()` 无法调用页面方法的问题。

在该版本中，自动化脚本通过 AppService 调用页面方法并获取异步返回值，元素查询仍使用原生协议。
