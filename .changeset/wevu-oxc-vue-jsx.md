---
'@wevu/compiler': patch
'@weapp-vite/ast': patch
'@weapp-core/types': patch
'@weapp-vite/web': patch
'wevu': patch
'weapp-vite': patch
'create-weapp-vite': patch
---

perf(compiler): 使用 `@vue-jsx/compiler` 转换 JSX/TSX 和 Vue 单文件组件的动态节点，修复状态保持热更新后点击动态节点时显示旧值的问题。旧版 `v-models` 不再生成双向绑定，编译时会提示改用多个具名 `v-model`。

减少 JSX/TSX 页面编译时的重复解析与遍历，动态节点共享文本、输入框和图片等叶子模板，缩小小程序模板及 Web 端组件关系解析引入的运行时代码。

修复函数式 TSX 组件的注册、类型推导及跨文件热更新。动态节点保留原生控件、多个事件、作用域插槽和 `v-model` 修饰符。函数组件的第二个参数按 Vue 约定提供 `{ slots, emit, attrs, expose }`。

修复动态 JSX 列表重排后组件状态重置、点击错行和一次性监听器重复触发的问题。带稳定 `key` 的局部组件保留 `setup` 状态，移除时释放组件引用和响应式订阅。

修复条件分支提前挂载、局部状态变化不刷新视图，以及渲染失败后点击旧节点调用新回调的问题。补齐组件默认属性、事件透传、依赖注入和状态保持热更新，减少长列表单行变更的 `setData` 数据量。
