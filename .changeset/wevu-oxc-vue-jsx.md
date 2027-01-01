---
'@wevu/compiler': minor
'wevu': minor
'weapp-vite': minor
'@weapp-vite/ast': patch
'@weapp-core/types': patch
'@weapp-vite/web': patch
'create-weapp-vite': patch
---

feat(compiler,wevu): 使用 `@vue-jsx/compiler` 转换 JSX/TSX 和 Vue 单文件组件的动态节点，修复状态保持热更新后点击动态节点时显示旧值的问题。

### Breaking Changes 与迁移说明

1. **移除旧版 `v-models` 双向绑定生成（`@wevu/compiler`）**：旧版 `<Panel v-models={[[foo, 'foo'], [bar, 'bar']]} />` 不再生成运行时双向绑定回调，编译时仅输出 `WV1003` 告警。请迁移为多个具名 `v-model` 写法，例如 `<Panel v-model:foo={foo} v-model:bar={bar} />`。
2. **动态节点函数组件第二参数对齐 Vue 3 `SetupContext`（`wevu`）**：动态 JSX 局部函数组件的第二个参数由原来的 `(props, slots)` 调整为标准 Vue 3 上下文 `(props, { slots, emit, attrs, expose })`。请将旧写法 `(props, slots)` 迁移为解构写法 `(props, { slots })`；仍直接从第二参数读取插槽的旧写法在编译时会输出 `WV1003` 告警，运行时也会输出一次性迁移提示。

### 其他改进与修复

- 减少 JSX/TSX 页面编译时的重复解析与遍历，动态节点共享文本、输入框和图片等叶子模板，缩小小程序模板及 Web 端组件关系解析引入的运行时代码。
- 修复函数式 TSX 组件的注册、类型推导及跨文件热更新；动态节点保留原生控件、多个事件、作用域插槽和 `v-model` 修饰符。
- 修复动态 JSX 列表重排后组件状态重置、点击错行和一次性监听器（含局部组件 `onXxxOnce` / `onXxx_once`）重复触发的问题；带稳定 `key` 的局部组件保留 `setup` 状态，移除时释放组件引用和响应式订阅。
- 修复条件分支提前挂载、局部状态变化不刷新视图，以及渲染失败后点击旧节点调用新回调的问题；补齐组件默认属性、事件透传、依赖注入和状态保持热更新，减少长列表单行变更的 `setData` 数据量。
