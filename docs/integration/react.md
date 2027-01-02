# React 小程序支持

weapp-vite 提供 React 19 小程序运行时，使用 `@weapp-vite/react` 与项目级 `weapp.react` 配置。

```ts
import { defineConfig } from 'weapp-vite'

export default defineConfig({
  weapp: {
    react: {
      renderMode: 'auto',
      renderer: 'legacy',
      compiler: false,
    },
  },
})
```

React 项目中的 `.jsx` 和 `.tsx` 会由 React 编译链统一处理，不能与同一构建中的 Wevu JSX 混用。当前工作区验证组合为 React 19.3.x 和 `react-reconciler` 0.34.x，不依赖 `react-dom`。

## 页面与 App 入口

`app.json` 中的页面可以直接使用 `index.tsx` 作为入口。默认导出的组件由编译器注册为原生页面，不需要手写 `Page()`、创建 root 或转发事件：

```tsx
import { Button, Text, useLoad, usePullDownRefresh, useRouter, useShow, View } from '@weapp-vite/react'
import { useState } from 'react'

export default function OrderPage() {
  const { params } = useRouter()
  const [count, setCount] = useState(0)

  useLoad(query => console.log('load', query.id))
  useShow(() => console.log('show'))
  usePullDownRefresh(() => wx.stopPullDownRefresh())

  return (
    <View>
      <Text>{`订单 ${params.id}`}</Text>
      <Button onTap={() => setCount(value => value + 1)}>{`点击 ${count} 次`}</Button>
    </View>
  )
}
```

页面配置仍写在同目录的 `index.json` 或 `index.json.ts`，例如 `usingComponents` 和 `enablePullDownRefresh`。

`app.tsx` 的默认导出会注册为原生 App，只用于运行应用级 hooks。组件的渲染结果不会显示，也不会包裹页面，因此其中的 Context Provider 对页面无效：

```tsx
import { useLaunch, useShow } from '@weapp-vite/react'

export default function App() {
  useLaunch(options => console.log('launch', options.path))
  useShow(() => console.log('app show'))
  return null
}
```

| Hook | App | 页面 | 触发时机 |
| --- | --- | --- | --- |
| `useLaunch` | 支持 | 不支持 | 应用启动，只执行一次 |
| `useShow`、`useHide` | 支持 | 支持 | 应用切换前后台，或页面显示、隐藏 |
| `useLoad`、`useReady`、`useUnload` | 不支持 | 支持 | 页面加载、首次渲染完成、卸载 |
| `usePullDownRefresh`、`useReachBottom` | 不支持 | 支持 | 下拉刷新、滚动触底 |
| `usePageScroll` | 不支持 | 支持 | 页面滚动，参数为 `{ scrollTop }` |
| `useShareAppMessage`、`useShareTimeline` | 不支持 | 支持 | 转发给朋友、分享到朋友圈，返回自定义分享内容 |
| `useRouter` | 不支持 | 支持 | 返回当前页面的 `{ path, params }` |

- 页面的子组件也可以使用页面 hooks，首次渲染时一起挂载的组件，子组件先于父组件执行；之后挂载或重新挂载的组件排在已有组件之后。事件触发后才挂载的组件不会收到已经发生的事件。
- 生命周期 hook 中的状态更新会在下一个生命周期事件之前提交，例如 `useShow` 可以读到 `useLoad` 设置的状态。
- 某个回调抛错时，同一事件的其余回调仍会执行，页面也会正常卸载，随后抛出错误。多个回调抛错时只抛出一个错误，原始错误保存在它的 `errors` 中。
- 多个组件使用同一个分享 hook 时，全部回调都会执行，采用最后一个非 `undefined` 的返回值。首次渲染时一起挂载的组件中，页面组件的结果优先于子组件。
- 同一路由多次入栈时，每个页面实例持有独立的状态、参数和 hooks。
- 入口已经在模块顶层直接调用 `Page()`、`App()` 或 `Component()` 时，编译器保留手写注册，包括 `export default Page({})` 和 `const page = Page({})`。现有的 `index.ts` 加 `view.tsx` 写法不需要修改。
- 自动注册只处理 App 和页面，自定义组件仍使用手写的 `Component()` 入口。
- 项目包含自动注册的 TSX 入口时，开发构建使用 classic HMR。请求 `stateful-experimental` 会在启动时回退到 classic，并输出原因 `native-registration`；修改源码后页面重新加载，不保留 React 状态。
- 编译器生成的代码依赖 `@weapp-vite/react` 导出的注册函数，两个包需要一起升级；版本不匹配时构建会提示缺少 `registerReactPage` 或 `registerReactApp`。

### 分享与滚动事件

原生页面定义 `onShareAppMessage` 或 `onShareTimeline` 后会显示对应的分享菜单，定义 `onPageScroll` 后会持续收到滚动事件。编译器只为用到 `useShareAppMessage`、`useShareTimeline`、`usePageScroll` 的页面生成这些处理函数，不需要额外配置：

```tsx
import { Text, usePageScroll, useShareAppMessage, View } from '@weapp-vite/react'
import { useState } from 'react'

export default function OrderPage() {
  const [scrollTop, setScrollTop] = useState(0)
  usePageScroll(options => setScrollTop(options.scrollTop))
  useShareAppMessage(({ from }) => ({ title: `订单（${from}）`, path: '/pages/order/index' }))
  return <View><Text>{`已滚动 ${scrollTop}`}</Text></View>
}
```

- 编译器从页面组件出发，跟踪项目源码中被引用的子组件和自定义 hook，包括经 `memo()`、`export *` 等形式使用的组件。只导入而未引用的组件不会启用事件。
- `import * as Mini from '@weapp-vite/react'` 等命名空间导入按实际用到的成员判断，包括 `Mini.View` 和 `const { View } = Mini`。把整个命名空间作为值传递、使用剩余元素或动态属性名，或者像 `UI.Mini.usePageScroll` 这样经过另一个模块的命名空间访问时无法确定成员，编译器会启用其中可能用到的全部事件。
- 编译器不分析 `node_modules` 中的包和动态 `import()` 的模块。这些模块使用上述 hook 时，请在页面组件中直接调用同一个 hook，例如 `useShareAppMessage(() => {})`。开发环境下，hook 对应的事件没有启用时会输出警告。
- 组件在运行时没有渲染时，页面仍会启用它用到的事件。没有返回分享内容时，微信使用默认内容。
- 微信要求页面同时支持转发给朋友，才能分享到朋友圈。使用 `useShareTimeline` 的页面也需要使用 `useShareAppMessage`。

## 原生 DOM renderer

`weapp.react.renderer` 控制 React runtime 的宿主后端：`legacy`（默认）继续使用现有 host tree 和 `setData`；`auto` 仅在抖音 Render Mode V2 且 `tt.appDocument`、当前页面文档和 `__webviewId__` 均可用时选择原生 DOM，其他情况回退到 `legacy`；`native-dom` 在抖音以外或能力缺失时直接报告错误。该选项不改变 `renderMode` 的模板语义，也不提供逐 root 覆盖。

```ts
export default defineConfig({
  weapp: {
    platform: 'tt',
    react: {
      renderer: 'auto',
    },
  },
})
```

原生后端使用 `tt.appDocument` 创建和更新内置节点、文本、属性、样式、原生组件 bridge 及事件监听器，并在卸载时解绑事件。当前仓库没有抖音开发者工具，TT 真机/runtime 验收需要在目标环境补充；mock、构建和微信 runtime 结果不替代该验收。

## 原生与 Wevu 组件

先在页面或组件 JSON 中注册小程序自定义组件，再在当前 TSX 文件顶层创建类型安全的 bridge：

```json
{
  "usingComponents": {
    "native-card": "/components/native-card/index",
    "wevu-card": "/components/wevu-card/index"
  }
}
```

```tsx
import type { HostEventHandler } from '@weapp-vite/react'
import { createNativeComponent, Text, View } from '@weapp-vite/react'

interface CardProps {
  label: string
  onValueChange?: HostEventHandler
  value: number
}

const NativeCard = createNativeComponent<CardProps>('native-card')
const WevuCard = createNativeComponent<CardProps>('wevu-card')

export function PageView() {
  return (
    <View>
      <NativeCard label="原生组件" value={1} onValueChange={handleChange}>
        <Text>默认插槽内容</Text>
      </NativeCard>
      <WevuCard label="Wevu 组件" value={2} onValueChange={handleChange} />
    </View>
  )
}
```

事件按小程序语义映射：`onValueChange` 生成 `bind:value-change`，`onValueChangeCapture` 生成 `capture-bind:value-change`。动态 props 通过 static binding 更新，普通 React children 投影到自定义组件默认插槽。

React-backed 小程序组件可以通过 `Slot` 声明自己的默认插槽：

```tsx
import { Slot, View } from '@weapp-vite/react'

export function CardView() {
  return <View><Slot /></View>
}
```

bridge 声明必须位于当前 TSX 顶层，tag 必须是非空字符串字面量，并与所属 JSON 的 `usingComponents` 同名。首版不支持跨文件 bridge 声明、条件或列表中的 bridge、作用域插槽和双向 model；`renderMode: 'auto'` 遇到这些动态结构会直接给出编译错误，不会退回无法渲染自定义组件的 dynamic tree。

React 项目需要编译 `.vue` Wevu SFC 时，应显式安装 `wevu`。构建仍由 React owner 处理 `.jsx/.tsx`，由 Wevu compiler 处理 `.vue`；Wevu 组件使用 `defineComponentJson` 注册其原生依赖，不使用 Web Vue 全局注册或 scoped slot 语义。这样 React、Wevu 和原生组件都可以作为小程序自定义组件相互引用。

`renderMode: 'auto'` 会把可以证明稳定的 JSX 结构生成原生 WXML 和 binding slots，不含 bridge 的动态结构由 reconciler 的 dynamic tree 处理。组件有多个 `return` 或在条件中提前 `return` 时按动态结构处理。排查兼容性时可以使用 `dynamic`；`static` 会在遇到无法静态证明的结构时直接报告诊断。

React Compiler 默认关闭。开启方式：

```ts
export default defineConfig({
  weapp: {
    react: {
      compiler: {
        engine: 'swc',
        compilationMode: 'infer',
      },
    },
  },
})
```

Compiler 依赖可选的 `@swc/core`。native transform 不可用时会回退到 Oxc JSX transform，并输出带文件位置的 warning。

legacy renderer 的既有目标平台和兼容范围保持不变；本次仅为抖音 Render Mode V2 增加可选原生 DOM 后端，支付宝不在 React runtime 兼容范围内。
