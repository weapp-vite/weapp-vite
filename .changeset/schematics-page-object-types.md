---
'@weapp-core/schematics': patch
---

fix(schematics): 修复页面配置中渲染选项与单页模式的对象类型

`Page.rendererOptions` 和 `Page.singlePage` 现在按页面 JSON Schema 接受对象配置，避免将字符串默认值误用为类型约束。
