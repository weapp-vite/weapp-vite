# @wevu/test-utils

用于测试 Wevu 逻辑的轻量工具。它会创建真实的 Wevu runtime 实例，提供 `mount`、`mountComposable`、`mountComponent`、`wrapper.vm`、`wrapper.bindings`、`props()`、`data()`、`lastSetData()`、`setProps`、`setData`、`emitted`、生命周期触发、`flushPromises` 和卸载能力。

该包只负责逻辑层测试，不模拟 WXML 查询、布局或完整微信宿主。需要测试编译产物、页面/组件树和用户交互时，请使用 `@mpcore/test`。

```ts
import { mountComposable } from '@wevu/test-utils'
import { computed, onMounted, onUnmounted, ref } from 'wevu'

const wrapper = mountComposable((props, { emit }) => {
  const count = ref(props.initial)
  const doubled = computed(() => count.value * 2)

  onMounted(() => emit('ready'))
  onUnmounted(() => emit('closed'))

  return {
    count,
    doubled,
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
expect(wrapper.emitted('closed')).toEqual([[undefined]])
```

## 与 @vue/test-utils 对照

本包只覆盖逻辑层，因此 API 与 Vue Test Utils 保持“手感接近、边界不同”：

| 需求 | @wevu/test-utils | @vue/test-utils |
| --- | --- | --- |
| 读取 setup 返回值（ref 解包） | `wrapper.bindings` | `wrapper.vm` |
| 读取原始 setup 绑定（ref 不解包） | `wrapper.vm` | - |
| 当前 props | `wrapper.props()` | `wrapper.props()` |
| 当前数据 | `wrapper.data()` | `wrapper.vm` 上的状态 |
| 最近一笔 setData 载荷 | `wrapper.lastSetData()` | - |
| 事件 | `wrapper.emitted(name?)` | `wrapper.emitted(name?)` |
| 生命周期 | `wrapper.triggerHook('onShow')` | 由渲染或 DOM 行为驱动 |
| 异步收尾 | `await flushPromises()` / `wrapper.nextTick()` | `await flushPromises()` / `nextTick()` |
| WXML / 组件树 / 交互 | 不支持，使用 `@mpcore/test` | `find` / `trigger('click')` / `setValue` |

```ts
import { flushPromises, mountComposable } from '@wevu/test-utils'
import { ref } from 'wevu'

const wrapper = mountComposable(() => {
  const count = ref(1)
  return { count, label: 'ready' }
})

expect(wrapper.bindings.count).toBe(1)
expect(wrapper.vm.count.value).toBe(1)

wrapper.bindings.count = 2
wrapper.bindings.label = 'done'
await flushPromises()

const props = wrapper.props()
const data = wrapper.data()
const last = wrapper.lastSetData()
```

- `bindings` 只反映 setup 返回值：`vm` 保持原有未解包语义，`bindings` 是并列入口，读取 ref/computed 自动解包，写入 ref 会回写 `.value`；computed 只读，与 Vue 一致。以 `__` 开头的键是运行时内部状态（如 `useCssVars` 注入的 CSS 变量），不出现在枚举、读取和写入中；严格模式下写入会抛 `TypeError`。Options API 组件的 data、computed 和 methods 仍通过 `wrapper.vm` 读取。
- 双端共享组件逻辑时，把 `bindings` 当作 `@vue/test-utils` 的 `wrapper.vm` 视图；两边都使用 `mount(Component, { props })`、`props()`、`setProps()`、`emitted()`、`flushPromises()` 和 `unmount()`。WXML 树与交互仍由 `@mpcore/test` 的异步 locator 承担。
- `mount()` 识别为组件定义时，`data`、`computed`、`methods`、`watch`、`setData` 这些 setup 挂载选项不会被消费，传入会直接抛 `TypeError`：组件使用自身声明的选项，宿主 `setData` 写入通过 `adapter` 接入；这些选项只用于 setup 函数挂载。
- `props()`、`data()`、`lastSetData()` 都返回浅拷贝：修改返回对象的顶层字段不会写回 wrapper 内部状态，嵌套对象仍与传入值或内部状态共享引用；`setProps`、`setData`、`setDataCalls` 的时机与语义不变。
- `setData()` 沿用小程序宿主的 `setData` 语义：支持 `'a.b'` 与 `'list[0].name'` 路径键，数组中间节点保持数组；没有路径键时替换该字段的 runtime state，不做深合并，被移除的嵌套字段在宿主快照中以 `null` 出现。写入会同时反映到 `data()`、runtime state 与 `vm`；`lastSetData()` 保留 `wrapper.setData()` 调用时的路径键载荷，组件内部 `this.setData()` 记录 runtime 实际交给宿主的载荷。这一点与 `@vue/test-utils` 不同：后者不解析路径键，且对嵌套对象做深合并。
- `emitted()` 的查询方式与 `@vue/test-utils` 一致，返回 `[[detail]]` 形状；但本包宿主 `triggerEvent` 始终携带 `detail` 参数，因此无参数事件记录为 `[[undefined]]`，`@vue/test-utils` 对应记录为 `[[]]`。
- `flushPromises()` 先 `await nextTick()`，再让出 `setTimeout(0)`；@vue/test-utils 的 `flushPromises` 只用一次宏任务收尾，这里多出的一轮 `nextTick()` 用于先落定 Wevu 调度队列。
- `triggerHook(name)` 触发 runtime 实际注册的生命周期键（如 `onShow`、`onReady`、`onUnload`）；参数类型提示已知键，同时保留 `string` 入参兼容，未注册且不在已知列表中的名称会在运行时抛错并列出可用值，runtime 实际注册的键始终允许。Vue 对齐名在 Wevu 中被映射到这些键：`onMounted` -> `onReady`、`onUnmounted` -> `onUnload`、`onActivated` -> `onShow`、`onDeactivated` -> `onHide`；手动触发更新类 hook 使用本包重新导出的 `WEVU_ON_UPDATED_HOOK` / `WEVU_ON_BEFORE_UPDATE_HOOK` / `WEVU_ON_BEFORE_UNMOUNT_HOOK`；可用名称列表同时以 `WEVU_LIFECYCLE_HOOK_NAMES` 导出。
- 本包没有 `find`、`findComponent`、`trigger('click')`、`setValue`、`html`、`isVisible` 等能力，这些属于 `@mpcore/test`。

## 测试真实 Vue SFC

在 Vitest 配置中显式加入 `wevuSfc()`，它会调用 `@wevu/compiler` 编译 `.vue` 的 script，保留 source map，并将 Wevu 的三个虚拟 runtime 入口映射到 `wevu/internal-*`。该入口不会使用 `@vitejs/plugin-vue`，也不会渲染模板、WXML、CSS 或 DOM。

```ts
import { wevuSfc } from '@wevu/test-utils/vitest'
// vitest.config.ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [wevuSfc()],
})
```

默认情况下，`wevuSfc()` 会拒绝 `app.vue` 和 `pages/**` 下的页面文件，但允许 `pages/**/components/**` 中的普通组件。项目使用自定义页面目录时，可传入同步或异步的 `isPage(filename)` 判定；回调收到的是移除查询参数并统一为 `/` 分隔符的文件名：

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

// mount() 会自动识别组件定义；与 @vue/test-utils 的 mount(Component, options) 同形
const wrapper = mount(Counter, {
  props: { initial: 1 },
  global: {
    provide: { token: 'test-value' },
    mocks: { $feature: true },
  },
})

wrapper.vm.increment()
await wrapper.nextTick()
expect(wrapper.vm.count.value).toBe(2)
wrapper.unmount()
```

`mountComponent()` 接收编译后的 SFC 默认导出、组件选项或 Wevu component definition，不接收源码路径或字符串。它复用组件自身的 props 默认值、data、computed、methods、watch、setup、Options API provide/inject、emits 和生命周期，挂载顺序为 `created -> attached -> ready`，卸载时调用 `detached`。每次挂载都会创建独立的 Wevu app context，因此 `global.provide`、插件、mocks、全局属性和卸载状态不会在 wrapper 之间共享。

`app.vue` 和页面组件不属于该入口的测试对象；需要验证完整编译产物、WXML 查询、组件树、宿主 mock 或交互时，请使用 `@mpcore/test`。

`@mpcore/test` 与本包的边界是明确的：前者验证真实编译产物和逻辑 WXML 树，后者验证不依赖模板的组合式逻辑与生命周期。`onUpdated` 目前只有 runtime 注册和手动派发入口，小程序生产更新链路不会自动派发（nativeDom 等 DOM 宿主由对应渲染层派发），因此不由本包伪造该语义。
