---
title: Vue SFC 配置
description: Weapp-vite 内置 Vue SFC（.vue → WXML/WXSS/JS/JSON）编译链路。这里聚焦编译期可配置项。
keywords:
  - Vue SFC
  - 配置
  - config
  - vue
  - sfc
  - Weapp-vite
  - 内置
---

# Vue SFC 配置 {#vue-config}

`weapp-vite` 内置 Vue SFC（`.vue` → WXML/WXSS/JS/JSON）编译链路。这里聚焦编译期可配置项。

> [!TIP]
> 如果你在找页面级 `layout` 能力，请优先看 [Route Rules 与 Layout](/config/route-rules)。`layout` 本身不属于 `weapp.vue` 字段，而是通过 `definePageMeta()`、`weapp.routeRules` 与 `srcRoot/layouts/` 目录协同工作。

[[toc]]

## `weapp.vue.enable` {#weapp-vue-enable}
- **类型**：`boolean`
- **默认值**：`true`
- **说明**：保留字段。当前版本会在检测到 `.vue` 时自动启用 SFC 支持，该字段不影响行为。

## `weapp.vue.template` {#weapp-vue-template}
- **类型**：
  ```ts
  interface VueTemplateOptions {
    simplifyWhitespace?: boolean
    formatWxml?: boolean | 'auto'
    htmlTagToWxml?: boolean | Record<string, string>
    htmlTagToWxmlTagClass?: boolean
    scopedSlotsCompiler?: 'auto' | 'augmented' | 'off'
    scopedSlotsRequireProps?: boolean
    nativeSlotContext?: boolean
    slotSingleRootNoWrapper?: boolean
    slotFallbackWrapperStrategy?: 'view' | 'virtual-host'
    slotFallbackWrapper?: string | {
      tag?: string
      attrs?: Record<string, string>
      singleRootNoWrapper?: boolean
      rules?: Array<{
        component?: string | RegExp | Array<string | RegExp>
        componentName?: string | RegExp | Array<string | RegExp>
        slot?: string | RegExp | Array<string | RegExp>
        tag?: string
        attrs?: Record<string, string>
        singleRootNoWrapper?: boolean
      }>
    }
    slotMultipleInstance?: boolean
    classStyleRuntime?: 'auto' | 'wxs' | 'js'
    objectLiteralBindMode?: 'runtime' | 'inline'
    mustacheInterpolation?: 'compact' | 'spaced'
    classStyleWxsShared?: boolean
    functionPropNames?: Array<string | RegExp>
    teleport?: {
      enabled?: boolean
      unsupported?: 'warn' | 'error'
    }
  }
  ```

示例：

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        htmlTagToWxml: true,
        htmlTagToWxmlTagClass: true,
        formatWxml: 'auto',
        scopedSlotsCompiler: 'auto',
        scopedSlotsRequireProps: false,
        nativeSlotContext: false,
        slotSingleRootNoWrapper: false,
        slotFallbackWrapperStrategy: 'virtual-host',
        slotFallbackWrapper: {
          tag: 'view',
          attrs: {
            class: 'slot-wrapper',
          },
          rules: [
            { component: 'IssueCard', slot: 'header', tag: 'cover-view' },
            { componentName: 'HelloWorld', slot: 'header', tag: 'cover-view' },
            {
              component: 'IssueCard',
              slot: 'footer',
              attrs: {
                class: 'slot-footer',
              },
            },
            { component: /^Van/, slot: ['title', 'label'], tag: 'view' },
          ],
        },
        slotMultipleInstance: true,
        classStyleRuntime: 'js',
        objectLiteralBindMode: 'runtime',
        mustacheInterpolation: 'compact',
        classStyleWxsShared: true,
        functionPropNames: ['handler', /^on[A-Z]/],
        teleport: {
          enabled: true,
          unsupported: 'warn',
        },
      },
    },
  },
})
```

字段说明：
- `htmlTagToWxml`：是否将 `.vue` 模板中的常见 HTML 标签映射为小程序内置标签。
  - `true` 或省略：启用默认映射表（例如 `div -> view`、`span -> text`、`img -> image`、`a -> navigator`、`br -> view`、`hr -> view`）。
  - `false`：关闭该能力，保留模板中的原始标签名。
  - `Record<string, string>`：在默认映射表基础上追加或覆盖自定义映射。
- `htmlTagToWxmlTagClass`：是否在发生 HTML 标签映射时，同时给转换后的节点追加“原标签名 class”。
  - 默认 `true`。
  - 启用后，`<h3 class="title" :class="dynamicCls" />` 会编译为带有稳定语义 class 的节点，静态 class 会拼合成 `h3 title`，动态 `:class` 保持原样。
  - 适合低成本还原 `h1/h2/h3/ul/ol/li/p/br/hr` 等 HTML 标签的默认外观。
  - 设为 `false` 时，只做标签名映射，不追加这层 class。
- `formatWxml`：是否格式化 `.vue` / JSX 编译生成的 WXML。
  - `auto` 或省略：开发态默认开启，生产构建默认关闭。
  - `true`：始终输出带缩进和换行的 WXML，便于在开发者工具中调试。
  - `false`：始终保持紧凑输出，适合对包体更敏感的场景。
  - 当前只做标签层级缩进；含文本内容的元素会保持单行，避免重排文本空白语义。
- `scopedSlotsCompiler`：作用域插槽编译策略。
  - `auto`：自动选择最小可用方案（默认）。
  - `augmented`：强制使用增强方案。
  - `off`：关闭 scoped slot（仅保留原生 slot，不支持 slot props）。
- `scopedSlotsRequireProps`：仅在 slot 传递作用域参数时才生成 scoped slot 组件。默认 `false`，普通插槽内容也会走增强 scoped slot 组件；设为 `true` 可保留普通插槽的原生 slot 输出。
- `nativeSlotContext`：实验性的原生插槽 `provide/inject` 上下文协议，默认 `false`，**仅在微信小程序目标（`weapp`）下生效**。在该目标下，只有同时设置 `nativeSlotContext: true` 和 `scopedSlotsRequireProps: true` 才启用。仅保留原生插槽不再自动启用此协议。
  - **平台限制**：支付宝、抖音、百度和 Web 等其他目标即使配置 `nativeSlotContext: true`，也不会启用此协议或生成对应声明属性、事件接收与清理代码，不能获得这里描述的原生插槽最近 Provider 上下文继承。普通 `provide/inject` 和增强插槽仍遵循各平台既有语义。
  - 7.5.0 引入的原生插槽上下文能力改为显式选择；依赖该能力的项目需补上 `nativeSlotContext: true`。未配置或设为 `false` 时，不生成协议标记、声明属性及插槽事件，不给普通组件注册相关原生上下文方法、observer 或清理回调；普通 `provide/inject` 与增强插槽保持原有行为。
  - 开启后，编译器会跳过可静态确认与上下文无关的组件及其声明属性，包括纯展示组件、普通响应式计数器（`ref`、`reactive`、可证明安全的 `toRef` / `toValue`）、Options API `setup` 返回的纯事件处理函数，以及只包含这些组件的容器。普通 `<script>` 与 `<script setup>` 按各自作用域分析，已映射为小程序内置节点的 HTML 标签不会单独触发协议。Provider、Consumer、通过组合函数间接使用上下文的组件、插槽转发者，以及必要的中间组件仍参与协议；未知属性读取可能执行 getter，无法证明其无上下文副作用时会保守保留。修改子组件、组合函数或重导出入口后，会重新编译受影响的引用方，不复用旧的裁剪结果。
  - 普通 `<script>` 中跨实例共享的对象、数组或 ref，以及模块导出或通过导出函数暴露的共享实例，可能经公开组件实例或其他模块被改写为 getter；进入实例生命周期后不能仅凭初始字面量判定为纯用法。编译器会保守保留协议；`<script setup>` 内每实例新建的安全值和纯工厂结果仍可裁剪。异步函数、生成器及不能证明安全的隐式调用也保守参与。循环解构的默认值和计算键按实际可执行表达式分析，不只检查别名名称；这不改变 `inject()` 只能在有效实例上下文中调用的时机要求。
  - stateful HMR 中，组件从不参与协议切换为参与协议（或反向切换）时，会触发完整重建以重新注册原生组件；这类修改不保留页面状态。协议参与状态不变时仍使用原有的状态保留更新。
  - 组件注册按自动导入、Options API、`<script setup>` 的顺序选择最终来源，路径、原生/Wevu 类型和声明协议使用同一个结果，不受异步解析完成顺序影响。仅修改组件 JSON 时仍保留组件解析依赖；后续 barrel 导出改指会重新编译引用方，完整重编译则移除过期依赖。
  - 微信目标（`weapp`）下，编译后的 Wevu 组件使用默认 `setupLifecycle: 'attached'` 时，普通原生插槽中的消费者会在 `setup()` 前同步关联最近的 Wevu 插槽承载者。因此 `<Provider><Leaf /></Provider>` 中的 `Leaf` 可以直接 `inject()` Provider 提供的上下文，无需 scoped props。
  - 默认、具名、普通节点包裹及嵌套插槽均保留提供对象、ref 和方法的原始身份；多个 Provider 独立，卸载后重建使用新上下文。编译器为已知 Wevu 组件节点（含 Options API 局部注册别名）记录内部声明地址，并结合原生 `<slot>` 的投影事件同步关联父级；接收插槽初始未投影时也不需要延迟 setup 或提前打开组件。循环关系跟随实际原生 key（要求有效且唯一）和声明位置，支持重排及隐藏期间创建子组件。内部实例索引仅属于各自模板所有者，不是应用级 context 表；不增加包装节点，也不改写 `Component.export` 或 `selectOwnerComponent()`。
  - 显式 `setupLifecycle: 'created'`，以及在 `attached` 前触发的公开实例恢复，仍保持原有的提前 setup 时机，不能使用这条原生插槽上下文保证。原生/第三方组件未参与 Wevu 编译协议时也不自动成为注入承载者。
  - 该能力已在微信 DevTools Stable `2.02.2608080`（基础库 `3.17.2`、`3.13.2`）和 `2.02.2608060`（基础库 `3.17.2`）验证；mpcore 提供对应回归覆盖，不代替其他版本组合或真机验证。
  - 自定义 Chrome `154` / glass-easel `1.2.1` 预览宿主已验证初始关闭的 Varo Dialog 打开、同步取消关闭及允许关闭后的单次状态更新，并验证 Provider 更新、卸载重挂载和 Menu 选择。该宿主仍有其自身的原生 owner 实现差异，这些结果不等同于微信客户端、其他 glass-easel 宿主或真机兼容保证。
  - `false` / augmented 和传递实际 scoped props 的既有编译路径保持各自的增强插槽语义。
- `slotSingleRootNoWrapper`：普通具名插槽内容只有一个可投影根节点时，是否把 `slot="..."` 直接下推到该根节点，避免额外生成 wrapper。
  - 默认 `false`，保持稳定的真实节点 wrapper。
  - 开启后只影响“单个可投影根节点”；多节点、空内容、转发 `<slot />` 等场景仍会保留真实 wrapper。
- `slotFallbackWrapperStrategy`：配置普通具名插槽 fallback wrapper 的默认策略。
  - 微信平台默认 `virtual-host`，会自动生成内部 `virtualHost` 组件作为 wrapper，减少 `view` 带来的布局影响。
  - 其他平台默认 `view`。
  - 如果需要回到旧行为，可显式配置为 `view`，或继续显式配置 `slotFallbackWrapper: 'view'`。
- `slotFallbackWrapper`：配置普通具名插槽 fallback wrapper 的真实标签。
  - 微信平台默认由 `slotFallbackWrapperStrategy: 'virtual-host'` 生成内部 `virtualHost` wrapper；其他平台默认 `view`。
  - 字符串形式等价于 `{ tag: '...' }`。
  - 显式配置该字段后，会优先使用这里指定的真实标签，并保持旧版 `view` / 自定义标签行为。
  - 对象形式支持全局默认 `tag`、全局默认 `attrs`、全局默认 `singleRootNoWrapper`，以及按组件 / 插槽匹配的 `rules`。
  - `rules[].component` 匹配模板里的组件标签名，例如 `<IssueCard>` 对应 `IssueCard`，`<issue-card>` 对应 `issue-card`。
  - `rules[].componentName` 匹配被引用 Vue SFC 的组件名，也就是子组件里静态 `defineOptions({ name: 'HelloWorld' })` 的 `name`。这个字段需要编译器能解析到该子组件的 `.vue` 文件；原生组件或第三方小程序组件通常没有这个信息，应继续用 `component`。
  - `rules[].component`、`rules[].componentName` 与 `rules[].slot` 都支持字符串、正则或数组；同一条规则里写了多个匹配条件时需要同时命中。规则按顺序匹配，后匹配到的字段可覆盖前面的字段。
  - `attrs` 是追加到 fallback wrapper 上的静态属性，适合项目级 class、style 或 `data-*`；组件使用处可用 `slot-wrapper-class` / `slot-wrapper-style` 继续覆盖。
  - `block` 不能作为 wrapper。`<block slot="header"><slot /></block>` 在转发 slot 场景会在真实 DevTools 运行时丢内容；如果配置成 `block`，编译器会回退到 `view` 并输出 warning。
- `slotMultipleInstance`：`v-for` 下 scoped slot 多实例模式（默认 `true`）。
- `classStyleRuntime`：class/style 绑定运行时。
  - `js`：强制 JS（默认）。
  - `auto`：平台支持 WXS 时优先 WXS，否则回退 JS。
  - `wxs`：强制 WXS，不支持时回退 JS 并告警。
  WXS 模式会在编译期展开安全的对象字面量；条件分支、computed key、对象属性中的函数调用和其他可能产生运行时对象的表达式会回退到 JS。
- `objectLiteralBindMode`：对象字面量 `v-bind` 的输出方式。
  - `runtime`：默认，借助运行时中间变量输出。
  - `inline`：直接内联对象字面量到模板插值。
- `mustacheInterpolation`：Mustache 输出风格。
  - `compact`：默认，输出 `{{expr}}`。
  - `spaced`：输出 `{{ expr }}`，更便于调试阅读。
- `classStyleWxsShared`：是否复用 class/style 的 WXS helper（主包与非独立分包共享，独立分包各自生成）。
- `functionPropNames`：显式声明需要按函数 prop 传递的组件 prop 名称。
  - 默认值为空，不内置 `callback`、`handler`、`on-*`、`change` 等名称猜测。
  - 字符串按 prop 名称精确匹配；正则表达式按 prop 名称测试。
  - 例如 `functionPropNames: ['handler', /^on[A-Z]/]` 会让 `&lt;Comp :handler="callbacks[id]" /&gt;` 生成运行时绑定；普通值绑定如 `&lt;Comp :selected="data.userId" /&gt;` 仍直接输出 `selected` 对 `data.userId` 的 Mustache 绑定，不会生成 `__wv_bind_*`。
- `teleport`：Vue `<Teleport>` 到微信原生 `root-portal` 的映射配置。
  - `enabled`：是否启用映射，默认 `true`。关闭后剥掉 Teleport 标签并原位渲染子节点，不产生诊断。
  - `unsupported`：不可映射场景的诊断级别，默认 `warn`；设为 `error` 时构建中断。各场景使用稳定子码 `WV1004`–`WV1009`，映射成功时的基础库版本提示使用 `WV1010`。
  - 仅微信平台生效；只有静态 `to` 为顶层目标（`body`、`html`、`#app`、`#root`）时映射，`disabled` 取反输出 `enable`。
  - 基础库门槛：`root-portal` 标签需 `>= 2.25.2`，`enable` 需 `>= 2.26.1`，`externalClass` 需 `>= 3.9.2`。编译器会读取 `project.config.json` / `project.private.config.json` 的 `libVersion`（私有配置优先）：满足 `>= 2.26.1` 时不再提示；低于门槛或 `latest` / `trial` 等无法静态判断的别名，同一次构建只提示一次 `WV1010`，使用方仍需保证真机版本。
  - `class` / `style` 会透传到 `root-portal` 宿主节点，编译器会给出 `WV1009` 提示；`root-portal` 会断开组件 `wxss` 与 CSS 自定义属性（`--var`）的继承，可用 `externalClass`（`>= 3.9.2`）或 `app.wxss` 全局类补救。

示例：关闭 HTML 标签映射

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        htmlTagToWxml: false,
      },
    },
  },
})
```

示例：关闭 Teleport 映射

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        teleport: {
          enabled: false,
        },
      },
    },
  },
})
```

示例：覆盖部分标签映射

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        htmlTagToWxml: {
          section: 'view',
          article: 'view',
          a: 'navigator',
        },
      },
    },
  },
})
```

示例：关闭自动追加原标签 class

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        htmlTagToWxml: true,
        htmlTagToWxmlTagClass: false,
      },
    },
  },
})
```

示例：默认开启时的模板效果

```vue
<template>
  <div class="wrap">
    <h3 :class="titleClass">标题</h3>
    <hr>
    <br>
  </div>
</template>
```

会编译出类似结果：

```wxml
<view class="div wrap">
  <view class="h3" :class="titleClass">标题</view>
  <view class="hr" />
  <view class="br" />
</view>
```

> [!NOTE]
> `htmlTagToWxml` 只作用于 Vue SFC 模板编译，不影响原生 `.wxml` 文件。
>
> `htmlTagToWxmlTagClass` 只在“标签名确实发生了 HTML -> WXML 映射”时生效；像 `button -> button` 这类未改名场景，不会额外注入 `.button`。
>
> 普通注释清理统一使用 [`weapp.wxml.remove.comment`](/config/wxml#remove)，旧 `removeComments` 保留类型并标记为弃用，延续未接入实际编译流程的行为，不影响新 `remove` 配置。`simplifyWhitespace` 仍是未接入实际编译流程的兼容性预留位；其余字段已经参与模板编译输出。

### 自定义具名插槽 wrapper {#slot-fallback-wrapper}

当普通具名插槽内容是转发的 `<slot />` 时，小程序不能直接接收 `<slot slot="header" />`，也不能稳定接收 `<block slot="header"><slot /></block>`。微信平台默认会生成一个内部 `virtualHost` 组件作为 wrapper：

```wxml
<weapp-slot-wrapper slot="header">
  <slot />
</weapp-slot-wrapper>
```

同时会在当前入口 JSON 中自动注入内部组件引用。若需要回到旧版 `view` 行为，可配置 `slotFallbackWrapperStrategy: 'view'`，或显式配置 `slotFallbackWrapper: 'view'`。

如果某些组件的某些具名插槽需要用其他真实节点承载，可以用 `slotFallbackWrapper` 全局配置：

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        slotFallbackWrapper: {
          tag: 'view',
          attrs: {
            class: 'slot-wrapper',
          },
          rules: [
            { component: 'IssueCard', slot: 'header', tag: 'cover-view' },
            { componentName: 'HelloWorld', slot: 'header', tag: 'cover-view' },
            {
              component: 'IssueCard',
              slot: 'footer',
              attrs: {
                class: 'slot-footer-global',
              },
            },
            { component: /^Van/, slot: ['title', 'label'], tag: 'view' },
          ],
        },
      },
    },
  },
})
```

`component` 匹配的是使用处模板标签名，不是子组件声明名。比如下面这个模板里，`component: 'IssueCard'` 会命中，`component: 'HelloWorld'` 不会命中：

```vue
<script setup lang="ts">
import IssueCard from '@/components/IssueCard.vue'
</script>

<template>
  <IssueCard>
    <template #header>
      <slot />
    </template>
  </IssueCard>
</template>
```

如果你希望按子组件自己的名字匹配，需要让子组件声明静态 `defineOptions({ name })`，然后在规则里使用 `componentName`：

```vue
<!-- components/IssueCard.vue -->
<script setup lang="ts">
defineOptions({
  name: 'HelloWorld',
})
</script>
```

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        slotFallbackWrapper: {
          rules: [
            { componentName: 'HelloWorld', slot: 'header', tag: 'cover-view' },
          ],
        },
      },
    },
  },
})
```

`componentName` 只在编译器能解析到被引用的 Vue SFC 时可用，包括 `<script setup>` 直接 import 的组件和自动导入 resolver 标记为 `wevu-sfc` 的组件。原生小程序组件、没有静态 `defineOptions({ name: '...' })` 的组件，继续使用 `component` 匹配模板标签名更明确。

也可以直接在组件使用处用静态属性覆盖当前组件的 wrapper。组件内配置推荐使用普通 kebab-case 静态属性，避免和 Vue 指令参数语法混淆。

#### `slot-wrapper`：当前组件所有普通具名插槽的默认 wrapper {#slot-wrapper-default}

`slot-wrapper` 会作为当前组件所有普通具名插槽的默认 wrapper。下面的 `header` 和 `footer` 都会使用 `cover-view`：

```vue
<template>
  <IssueCard slot-wrapper="cover-view">
    <template #header>
      <slot />
    </template>
    <template #footer>
      <slot name="footer" />
    </template>
  </IssueCard>
</template>
```

产物：

```wxml
<IssueCard>
  <cover-view slot="header">
    <slot />
  </cover-view>
  <cover-view slot="footer">
    <slot name="footer" />
  </cover-view>
</IssueCard>
```

#### `slot-wrapper-<slotName>`：覆盖指定具名插槽 {#slot-wrapper-named}

如果同一个组件的不同具名插槽需要不同 wrapper，可以继续保留 `slot-wrapper` 作为默认值；单个 slot 的覆盖更推荐直接写在对应的 `<template #xxx>` 上：

```vue
<template>
  <IssueCard slot-wrapper="cover-view">
    <template #header>
      <slot />
    </template>
    <template #footer slot-wrapper="view">
      <slot name="footer" />
    </template>
  </IssueCard>
</template>
```

产物：

```wxml
<IssueCard>
  <cover-view slot="header">
    <slot />
  </cover-view>
  <view slot="footer">
    <slot name="footer" />
  </view>
</IssueCard>
```

这里 `header` 继承 `slot-wrapper="cover-view"`，`footer` 在对应的 `<template #footer>` 上覆盖。

如果只想覆盖某一个 `<template #xxx>`，更推荐把配置直接写在对应的 slot template 上。这个写法最贴近 slot 内容，优先级也高于父组件标签上的默认值和 `slot-wrapper-<slotName>`：

```vue
<template>
  <IssueCard slot-wrapper="cover-view">
    <template #header slot-wrapper="text" slot-wrapper-class="slot-header">
      <slot />
    </template>
    <template #footer>
      <slot name="footer" />
    </template>
  </IssueCard>
</template>
```

产物：

```wxml
<IssueCard>
  <text slot="header" class="slot-header" style="margin-top: 12px">
    <slot />
  </text>
  <cover-view slot="footer">
    <slot name="footer" />
  </cover-view>
</IssueCard>
```

在 `<template #header>` 上写时，已经知道目标 slot 名，属性仍写 `slot-wrapper` / `slot-wrapper-class` / `slot-wrapper-style` / `slot-single-root-no-wrapper`，不需要再写 `slot-wrapper-header`。如果只是改单个 slot，优先把配置写在 `<template #header>` 上。

#### `slot-wrapper-class/style`：给生成的 wrapper 加属性 {#slot-wrapper-attrs}

普通 `class` / `style` 仍然属于组件本身，不会被转移到编译器生成的 slot wrapper 上。如果要给 wrapper 加样式，需要使用 wrapper 虚拟属性：

```vue
<template>
  <IssueCard slot-wrapper="cover-view">
    <template #header slot-wrapper="cover-view" slot-wrapper-class="slot-default" slot-wrapper-style="padding: 8px">
      <slot />
    </template>
    <template
      #footer
      slot-wrapper="view"
      slot-wrapper-class="slot-footer"
      slot-wrapper-style="margin-top: 12px"
    >
      <slot name="footer" />
    </template>
  </IssueCard>
</template>
```

产物：

```wxml
<IssueCard>
  <cover-view slot="header" class="slot-default" style="padding: 8px">
    <slot />
  </cover-view>
  <view slot="footer" class="slot-footer" style="margin-top: 12px">
    <slot name="footer" />
  </view>
</IssueCard>
```

也支持动态绑定，仍然使用静态参数名：

```vue
<IssueCard
  :slot-wrapper-class="headerClass"
  :slot-wrapper-style="headerStyle"
>
  <template #header>
    <slot />
  </template>
  <template #footer :slot-wrapper-class="footerClass">
    <slot name="footer" />
  </template>
</IssueCard>
```

指定插槽的 class/style 只覆盖对应属性。上例中 `footer` 在 `<template #footer>` 上覆盖了 class，但仍会继承默认的 `slot-wrapper-style`。

局部配置优先级高于全局配置。整体优先级为：`<template #slot>` 上的 `slot-wrapper` / `slot-wrapper-class/style` / `slot-single-root-no-wrapper` > 父组件标签上的 `slot-wrapper-<slotName>` / `slot-wrapper-<slotName>-class/style` / `slot-single-root-no-wrapper-<slotName>` > 父组件标签上的 `slot-wrapper` / `slot-wrapper-class/style` / `slot-single-root-no-wrapper` > `slotFallbackWrapper.rules` > `slotFallbackWrapper.tag` / `slotFallbackWrapper.attrs` > `slotFallbackWrapperStrategy` 默认策略。

#### `slot-single-root-no-wrapper-<slotName>`：单根真实节点下推 `slot` {#slot-single-root-no-wrapper-named}

如果要按插槽开启单根下推，也可以用全局规则：

```ts
export default defineConfig({
  weapp: {
    vue: {
      template: {
        slotFallbackWrapper: {
          tag: 'view',
          rules: [
            { component: 'IssueCard', slot: 'icon', singleRootNoWrapper: true },
          ],
        },
      },
    },
  },
})
```

或在组件使用处写静态属性：

```vue
<template>
  <IssueCard slot-single-root-no-wrapper-icon>
    <template #icon>
      <image src="/assets/icon.png" />
    </template>
  </IssueCard>
</template>
```

当 `icon` 插槽内容是单个真实节点时，会尽量把 `slot="icon"` 下推到这个节点：

```wxml
<IssueCard>
  <image slot="icon" src="/assets/icon.png" />
</IssueCard>
```

这个策略只适用于“单根真实节点”。如果插槽内容是转发 `<slot />`、多个根节点、空内容，编译器仍会保留 wrapper：

```vue
<template>
  <IssueCard slot-single-root-no-wrapper-header>
    <template #header>
      <slot />
    </template>
  </IssueCard>
</template>
```

产物仍是：

```wxml
<IssueCard>
  <weapp-slot-wrapper slot="header">
    <slot />
  </weapp-slot-wrapper>
</IssueCard>
```

#### `block`：显式配置后按原样输出 {#slot-wrapper-block}

默认策略不会把 `block` 作为 fallback wrapper。你可以显式配置 `block`，编译器会按原样输出，但这需要自行承担宿主运行时兼容性风险：

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    vue: {
      template: {
        slotFallbackWrapper: 'block',
      },
    },
  },
})
```

下面的 Vue 写法：

```vue
<template>
  <IssueCard>
    <template #header>
      <slot />
    </template>
  </IssueCard>
</template>
```

会生成 `<block slot="header"><slot /></block>`：

```wxml
<IssueCard>
  <block slot="header">
    <slot />
  </block>
</IssueCard>
```

注意：issue #613 的真实 WeChat DevTools e2e 已验证，`<block slot="header"><slot></slot></block>` 在转发 `<slot />` 的部分场景会丢失内容。因此 `block` 不作为默认值，只建议在你确认目标运行时和具体插槽内容可用时显式启用。

#### wrapper 必须能承载实际内容 {#slot-wrapper-content}

编译器只负责按配置生成标签，目标小程序运行时是否允许该标签承载子节点，仍取决于宿主规则和实际内容。比如下面的配置会让 `header` 使用 `text`：

```vue
<template>
  <IssueCard>
    <template #header slot-wrapper="text">
      <view>Header</view>
    </template>
  </IssueCard>
</template>
```

产物会是：

```wxml
<IssueCard>
  <text slot="header">
    <view>Header</view>
  </text>
</IssueCard>
```

> [!WARNING]
> `text` 不适合包裹 `<view>` 子内容。需要包裹视图节点时，使用 `view`、`cover-view` 或经过目标小程序运行时验证的自定义组件；`block` 不是可渲染 wrapper，不能用于转发 `<slot />` 的命名插槽容器。

## `weapp.vue.autoImport` {#weapp-vue-autoimport}
- **类型**：`boolean`
- **默认值**：`undefined`
- **说明**：保留字段，当前不影响构建行为。

> 组件自动导入请使用 [`weapp.autoImportComponents`](/config/auto-import-components.md)。
> 如果你在使用 Wevu 的 `<script setup>` / JSON 宏，请继续阅读 [/wevu/vue-sfc/config](/wevu/vue-sfc/config)。
