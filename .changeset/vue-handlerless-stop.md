---
"@mpcore/simulator": patch
"@weapp-core/constants": patch
"@weapp-vite/i18n": patch
"@weapp-vite/mcp": patch
"@weapp-vite/react": patch
"@weapp-vite/web": patch
"@wevu/compiler": patch
"@wevu/test-utils": patch
"@wevu/web-apis": patch
"wevu": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(wevu): 修复 Vue 模板中未指定处理函数的 `@click.stop` 等事件绑定被忽略，导致点击仍向父节点冒泡的问题。

无 `<script>` 的 Vue 页面和组件也会注册拦截所需的方法，不再生成指向缺失方法的事件绑定。

修复继承配置中的 TypeScript 通配路径在消费者构建中无法解析的问题。
