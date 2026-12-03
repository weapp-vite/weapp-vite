---
"@weapp-core/constants": patch
"@wevu/compiler": patch
"wevu": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(wevu): 修复 Vue 模板中未指定处理函数的 `@click.stop` 等事件绑定被忽略，导致点击仍向父节点冒泡的问题。
