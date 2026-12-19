---
'@weapp-vite/web': patch
'weapp-vite': patch
create-weapp-vite: patch
---

fix(weapp-vite): 保留用户声明的小程序构建 external 配置，并合并框架自动识别的 npm external。

修复 Web 页面从包根入口具名导入 Wevu 组件时只显示空标签的问题，支持将组件重命名后用于模板。
