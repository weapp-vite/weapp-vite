---
title: Wevu Composition API 测试
description: 使用 @wevu/test-utils 测试 Wevu Composition API、响应式逻辑、生命周期和事件。
keywords:
  - Wevu
  - Composition API
  - 测试
  - Vitest
  - '@wevu/test-utils'
---

# Wevu Composition API 测试

`@wevu/test-utils` 为不依赖 WXML 的 Wevu 逻辑提供轻量测试宿主。它直接创建真实 Wevu runtime 实例，因此 `ref`、`computed`、`watch`、`provide/inject`、setup 上下文和生命周期仍然走 Wevu 的实现，也可以挂载真实 Vue SFC 的逻辑层。

## 什么时候使用

- 测试纯 Composition API 或可复用 composable。
- 验证响应式状态、watch 回调和 `nextTick` 更新。
- 验证 `onMounted`、`onUnmounted` 等已接入小程序生命周期的 hook。
- 验证 `emit` 事件、插件安装和全局 provide。
- 使用 `wevuSfc()` 转换 `.vue`，验证 `<script setup>`、Options API、props、emits 和组件生命周期。

需要测试编译后的页面/组件、逻辑 WXML 树、选择器查询、用户交互或微信宿主 mock 时，使用 [`@mpcore/test`](/packages/mpcore-test)。两者是互补关系，不是两套不同的渲染器。

## 基础用法

```ts
import { mountComposable } from '@wevu/test-utils'
import { computed, onMounted, ref } from 'wevu'

const wrapper = mountComposable((props, { emit }) => {
  const count = ref(props.initial)

  onMounted(() => emit('ready'))

  return {
    count,
    doubled: computed(() => count.value * 2),
    increment() {
      count.value += 1
    },
  }
}, {
  props: { initial: 1 },
})

expect(wrapper.vm.count.value).toBe(1)
expect(wrapper.emitted('ready')).toEqual([[undefined]])

wrapper.vm.increment()
await wrapper.nextTick()
expect(wrapper.vm.doubled.value).toBe(4)

wrapper.unmount()
```

## Vue SFC 逻辑测试

SFC 测试需要显式配置 `@wevu/test-utils/vitest`：

```ts
import { wevuSfc } from '@wevu/test-utils/vitest'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [wevuSfc()],
})
```

默认页面判定会拒绝 `app.vue` 和 `pages/**` 下的页面文件，同时允许 `pages/**/components/**` 中的普通组件。自定义路由目录可通过同步或异步 `isPage(filename)` 覆盖页面判定；回调收到的文件名已移除查询参数并统一为 `/` 分隔符：

```ts
export default defineConfig({
  plugins: [wevuSfc({
    isPage: filename => filename.includes('/routes/'),
  })],
})
```

```ts
import { mount } from '@wevu/test-utils'
import Counter from './Counter.vue'

// 与 @vue/test-utils 的 mount(Component, options) 同形；mount() 会自动识别组件定义
const wrapper = mount(Counter, { props: { initial: 1 } })
expect(wrapper.vm.$props.initial).toBe(1)
wrapper.vm.increment()
await wrapper.nextTick()
expect(wrapper.emitted('change')).toEqual([[2]])
wrapper.unmount()
```

`wevuSfc()` 只把 `@wevu/compiler` 生成的 script 交给 Vitest，保留 source map，并把 `virtual:weapp-vite/runtime`、`/reactivity`、`/template` 映射到 Wevu internal runtime。它不使用 `@vitejs/plugin-vue`，不渲染模板、WXML、CSS 或 DOM。

`mountComponent()` 可接收编译后的 SFC 默认导出、`DefineComponentOptions` 或 Wevu component definition。它复用组件 props 默认值、data、computed、methods、watch、setup、Options API provide/inject、emits 和生命周期，执行 `created -> attached -> ready`，卸载时调用 `detached`。每个 wrapper 都拥有独立的 Wevu app context，`global.provide`、插件、mocks、全局属性和卸载状态不会跨挂载共享。`mount()` 会自动识别组件定义；需要保持 `{ setup }` composable 的明确语义时可继续使用 `mountComposable()`。识别为组件定义时，`data`、`computed`、`methods`、`watch`、`setData` 这些 setup 挂载选项不会被消费，传入会直接抛 `TypeError`：组件使用自身声明的选项，宿主 `setData` 写入通过 `adapter` 接入。

app/page SFC、完整构建产物、逻辑 WXML、选择器、布局、宿主 mock 和真实交互不属于 `mountComponent()`；这些场景使用 [`@mpcore/test`](/packages/mpcore-test)。`onUpdated` 仍沿用 Wevu runtime 语义，本工具不会伪造生产更新。

## API

### `mountComposable(setup, options?)`

接收一个 setup 函数并返回 wrapper。`mount(setup, options?)` 是同一能力的通用别名，也接受 `{ setup }` 形式。

`options` 支持：

- `props`：传给 setup 的响应式 props。
- `data`、`computed`、`methods`、`watch`、`setData`：复用 Wevu runtime 的选项式能力。
- `global.provide`：对象或 `Map` 形式的注入值。
- `global.plugins`：插件，或 `[plugin, ...options]`。
- `global.mocks` / `global.config.globalProperties`：测试用全局属性。
- `route` / `componentName`：为依赖实例标识的逻辑提供最小宿主信息。

### wrapper

- `vm`：Wevu public instance，包含 setup 返回的绑定和方法；ref/computed 保持未解包语义。
- `bindings`：setup 返回值的解包视图。读取 ref/computed 直接得到 value，写入会回写对应 ref，computed 只读、与 Vue 一致；`vm` 保持原样，两者并列存在。以 `__` 开头的运行时内部键（如 `useCssVars` 注入的样式）不出现在枚举、读取或写入中；严格模式下写入会抛 `TypeError`。
- `props()`：当前 props 的浅拷贝。
- `data()`：当前宿主数据的浅拷贝，包含最近一次 setData 的合并结果。
- `lastSetData()`：最近一笔 setData 载荷的浅拷贝，没有则返回 `{}`。
- `setProps(props)`：更新 props，并等待一次 Wevu 调度。
- `setData(data)`：沿用小程序宿主的 `setData` 语义，支持 `'a.b'` 与 `'list[0].name'` 路径键（数组中间节点保持数组）；没有路径键时替换该字段的 runtime state，不做深合并，被移除的嵌套字段在宿主快照中以 `null` 出现。更新后等待一次 Wevu 调度；写入同时反映到 `data()` 与 `vm`。`@vue/test-utils` 的 `setData` 不解析路径键，且会深合并嵌套对象。
- `emitted(name?)`：读取事件。返回值形状为 `[[detail]]`，查询方式与 Vue Test Utils 一致；由于宿主 `triggerEvent` 始终携带 `detail` 参数，无参数事件记录为 `[[undefined]]`，而 Vue Test Utils 记录为 `[[]]`。
- `triggerHook(name, ...args)`：触发 runtime 实际注册的小程序生命周期 hook 后等待调度。入参提示已知生命周期键，同时兼容 `string` 变量；未注册且不在已知列表中的名称会在运行时抛错并列出可用值，runtime 实际注册的键始终允许。Vue 对齐名在 Wevu 中被映射到这些键：`onMounted` -> `onReady`、`onUnmounted` -> `onUnload`、`onActivated` -> `onShow`、`onDeactivated` -> `onHide`；手动触发更新类 hook 使用本包重新导出的 `WEVU_ON_UPDATED_HOOK` / `WEVU_ON_BEFORE_UPDATE_HOOK` / `WEVU_ON_BEFORE_UNMOUNT_HOOK`；可用名称列表同时以 `WEVU_LIFECYCLE_HOOK_NAMES` 导出。
- `nextTick()`：等待 Wevu 更新队列。
- `unmount()`：触发卸载 hook 并停止响应式副作用。

### `flushPromises()`

先 `await nextTick()`，再让出 `setTimeout(0)`，用于 `triggerHook` / `setData` / `emitted` 之后统一收尾。@vue/test-utils 的 `flushPromises` 只用一次宏任务收尾；这里额外等待一轮 `nextTick()`，让 Wevu 调度队列先行落定。

```ts
import { flushPromises } from '@wevu/test-utils'

wrapper.bindings.count = 2
await flushPromises()
expect(wrapper.data().count).toBe(2)
```

`bindings` 只反映 setup 返回值；Options API 组件的 data、computed 和 methods 继续通过 `wrapper.vm` 读取。`props()`、`data()`、`lastSetData()` 都返回浅拷贝：修改返回对象的顶层字段不会写回 wrapper 内部状态，嵌套对象仍与传入值或内部状态共享引用。

双端共享组件逻辑时，把 `bindings` 当作 `@vue/test-utils` 的 `wrapper.vm` 视图：两边都使用 `mount(Component, { props })`、`props()`、`setProps()`、`emitted()`、`flushPromises()` 和 `unmount()`。WXML 树与交互由 [`@mpcore/test`](/packages/mpcore-test) 的异步 locator 承担。

该包不提供 DOM、WXML、布局可见性或真实宿主导航断言，也没有 `find`、`findComponent`、`trigger('click')`、`setValue`、`html`、`isVisible`；这些行为应在 `@mpcore/test` 或对应 IDE/headless e2e 中验证。`onUpdated` 当前只有 runtime 的注册/手动派发入口（本包重新导出的 `WEVU_ON_UPDATED_HOOK`），小程序生产更新链路不会自动派发（nativeDom 等 DOM 宿主由对应渲染层派发），本工具不会伪造这一语义。
