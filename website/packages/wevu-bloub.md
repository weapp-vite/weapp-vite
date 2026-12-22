---
title: '@wevu/bloub'
description: 在 Wevu 小程序页面中展示动态 Bot 头像，支持 14 种 Bloub 基础造型、4 款原创团子、毛绒染色、无眼贴图、眼睛与动画定制以及触摸跟随。
keywords:
  - Wevu
  - Bloub
  - 小程序头像
  - 动态头像
  - Bot 头像
---

# @wevu/bloub

`@wevu/bloub` 用于在 `weapp-vite` + `wevu` 小程序页面中展示动态 Bot 头像。组件内置本地纹理与运动逻辑，不需要 WebView、手工复制静态素材，也无需额外注册 Vite 插件。

## 适用范围

- 面向基于 `weapp-vite` 与 `wevu`（`peerDependencies` 要求 `wevu` 为 `^7.14.0`）的小程序项目。
- 适合 AI 助手状态展示、消息对话头像、角色选择器和品牌定制头像等场景；`weapp-vite` 编译时会自动处理 `usingComponents`。
- 不依赖浏览器 DOM 或 WebView；若需要自定义 2D/3D 画布或精灵场景，参见 [@wevu/pixijs](/packages/wevu-pixijs)。

## 安装

在已有的 `weapp-vite` + `wevu` 项目中安装（同时会安装 `@meowsora/bloub-core`）：

```sh
pnpm add @wevu/bloub
```

::: details 尚未发布到 npm？在仓库内运行示例
当前包版本在仓库内为 `0.0.0`，正式发布前可以直接在 monorepo 中运行 `wevu-vue-demo` 查看头像页：

```sh
pnpm install --frozen-lockfile
pnpm --filter wevu-vue-demo dev
```
:::

## 最小用法

组件支持具名导入和默认导入（`import { Bloub } from '@wevu/bloub'` 或 `import Bloub from '@wevu/bloub'`）：

```vue
<script setup lang="ts">
import { Bloub } from '@wevu/bloub'
</script>

<template>
  <Bloub />
  <Bloub character="octopus" state="thinking" :size="128" plush />
</template>
```

不传任何属性时，默认展示 `96px` 的扁平待机幽灵（`character="ghost"`、`state="idle"`、`:size="96"`、`:plush="false"`、`:paused="false"`）。

## 响应式与生命周期联动

结合 `wevu` 的响应式状态与 `onHide` / `onShow`，可在切换角色、状态或材质的同时，在页面进入后台时自动暂停采样。类型 `BloubProps`、`BloubCharacter`、`BloubState` 等从包根导入：

```vue
<script setup lang="ts">
import type { BloubCharacter, BloubState } from '@wevu/bloub'
import { Bloub } from '@wevu/bloub'
import { onHide, onShow, ref } from 'wevu'

const character = ref<BloubCharacter>('ghost')
const state = ref<BloubState>('idle')
const plush = ref(true)
const paused = ref(false)
const hidden = ref(false)

onHide(() => {
  hidden.value = true
})

onShow(() => {
  hidden.value = false
})
</script>

<template>
  <Bloub
    :character="character"
    :state="state"
    :size="148"
    :plush="plush"
    :paused="paused || hidden"
  />
  <button @tap="state = state === 'idle' ? 'thinking' : 'idle'">
    切换状态
  </button>
  <button @tap="plush = !plush">
    切换材质
  </button>
  <button @tap="paused = !paused">
    {{ paused ? '继续动画' : '暂停动画' }}
  </button>
</template>
```

## 属性与默认值

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `character` | `BloubCharacter` | `'ghost'` | 角色标识，支持 14 种 Bloub 基础造型与 4 款原创团子 |
| `state` | `BloubState` | `'idle'` | 头像动作与情绪状态 |
| `size` | `number` | `96` | 头像尺寸（单位为 `px` 的数值，不接受字符串） |
| `plush` | `boolean` | `false` | 是否启用毛绒材质；`false` 为扁平外观 |
| `paused` | `boolean` | `false` | 暂停 CSS 动画、眼部采样与自定义 `animation` |
| `color` | `string` | — | 六位 `#RRGGBB` 主体染色；毛绒材质下保留明暗层次 |
| `eyeColor` | `string` | — | 六位 `#RRGGBB` 眼睛颜色 |
| `eyeScale` | `number` | `1` | 眼睛缩放倍率，范围 `0~2` |
| `eyeStyle` | `'capsule' \| 'dot' \| 'arc'` | `'capsule'` | 内置眼睛样式 |
| `expression` | `ExpressionId` | — | Bloub 内置表情（如 `'happy'`、`'curious'`） |
| `follow` | `boolean` | `false` | 触摸跟随、松手回正（仅在 `state="idle"` 生效） |
| `bodySrc` | `string` | — | 透明无眼方图本地导入路径，优先于内置主体图 |
| `eyeSrc` | `string` | — | 自定义透明眼睛贴图本地导入路径，优先于 `eyeStyle` |
| `eyeBox` | `{ x: number, y: number, width: number }` | `{ x: 50, y: 50, width: 100 }` | 眼区位置与宽度（头像百分比，默认居中 50/50、宽度 100 即原比例） |
| `animation` | `{ duration: number, frames: Frame[] }` | — | 自定义关键帧循环动画，详见下方说明 |
| `preset` | `Omit<BloubProps, 'preset'>` | — | 传入本地角色预设对象；直接传入的 props 优先于 `preset` |

## 角色列表

### 14 种 Bloub 基础造型

基础造型对应 `@meowsora/bloub-core` 的 `ShapeId`，由内置 `BotEngine` 驱动眼部 2D 矩阵投影，并自带扁平与毛绒两套本地 PNG 纹理：

| 分组 | 可选 `character` 值 |
| --- | --- |
| 生物与自然 | `ghost`（幽灵）、`cloud`（云朵）、`octopus`（章鱼）、`jellyfish`（水母）、`droplet`（水滴）、`pebble`（卵石） |
| 几何形态 | `triangle`（三角）、`squircle`（圆角方）、`capsule`（胶囊）、`circle`（圆形）、`hexagon`（六边形）、`square`（方形）、`diamond`（菱形）、`pentagon`（五边形） |

### 4 款原创团子角色

| `character` | 中文名 | 视觉特征 |
| --- | --- | --- |
| `glasses` | 镜框团 | 蓝灰软团配黑框眼镜 |
| `hoodie` | 暮帽团 | 玫粉软团配暮紫兜帽与白色抽绳点缀 |
| `mecha` | 机核团 | 深紫机核软团配银色护额与红点核心 |
| `starlight` | 星芒团 | 米白云团配深蓝描边与四角星芒 |

## 九种状态与优先级边界

组件支持 9 种 `BloubState`：`idle`（待机，默认）、`thinking`（思考中，显示三点气泡）、`replying`（回复中，显示口型动效）、`wink`（眨眼）、`wide`（惊讶）、`notify`（通知，显示右上角红点）、`asleep`（困倦）、`failed`（失败，左右晃动）、`spin`（转身）。

::: warning 引擎角色与交互边界
- **14 种基础造型**完整支持全部 9 种状态，以及 `expression`、`follow`、`eyeBox`；使用自定义 `bodySrc` 时建议基于 `character="ghost"`。
- **4 款原创团子**（`glasses`、`hoodie`、`mecha`、`starlight`）支持 `idle`、`thinking`、`replying` 三种共享状态。
- **优先级**：动作 `state` 优先于 `expression`；`follow` 只在 `state="idle"` 时生效；`bodySrc` 优先于内置主体图，`eyeSrc` 优先于 `eyeStyle`。
:::

## 定制角色、贴图与动画

自定义角色建议放在页面本地注册表中管理，**不要全局注册，也不要使用 `v-bind` 展开对象**；请显式绑定属性，或直接传 `:preset`（显式 props 优先覆盖 `preset` 字段）。

自定义动画 `animation` 格式为 `{ duration: number, frames: Array<{ x?: number, y?: number, rotate?: number, scale?: number }> }`：`duration` 为毫秒，`x` / `y` 为百分比，`rotate` 为度数，`scale` 为倍率；至少提供 2 帧，按等间隔循环并回到第一帧，`paused` 为 `true` 时冻结。

### 示例：染色毛绒预设与自定义动画

```vue
<script setup lang="ts">
import type { BloubProps, BloubState } from '@wevu/bloub'
import { Bloub } from '@wevu/bloub'
import { ref } from 'wevu'

const characters = {
  mint: {
    character: 'ghost',
    plush: true,
    color: '#4FD1C5',
    eyeColor: '#1E3A5F',
    eyeStyle: 'arc',
    eyeScale: 1.1,
    expression: 'happy',
    follow: true,
    animation: {
      duration: 2400,
      frames: [
        { y: 0, rotate: 0, scale: 1 },
        { y: -4, rotate: -3, scale: 1.03 },
        { y: 0, rotate: 3, scale: 0.98 },
      ],
    },
  },
  peach: {
    character: 'cloud',
    plush: true,
    color: '#F6AD9F',
    eyeColor: '#3B2340',
    eyeStyle: 'dot',
    expression: 'curious',
    follow: true,
  },
} satisfies Record<string, BloubProps>

const state = ref<BloubState>('idle')

function handleTap() {
  state.value = state.value === 'idle' ? 'wink' : 'idle'
}
</script>

<template>
  <view class="brand-avatar" @tap="handleTap">
    <Bloub :preset="characters.mint" :state="state" :size="112" />
    <view class="online-dot" />
  </view>
</template>

<style>
.brand-avatar {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 16rpx;
  background: #eef9f8;
  border: 2rpx solid #bdebe6;
  border-radius: 50%;
}

.online-dot {
  position: absolute;
  right: 10rpx;
  bottom: 10rpx;
  width: 24rpx;
  height: 24rpx;
  background: #22c55e;
  border: 4rpx solid #ffffff;
  border-radius: 50%;
}
</style>
```

### 示例：自定义无眼贴图与眼区定位

传入开发者自行准备的本地透明无眼方图（`bodySrc`）和可选的透明眼睛贴图（`eyeSrc`），配合 `eyeBox`（百分比中心与宽度）对齐眼位，建议基于 `character="ghost"`：

```vue
<script setup lang="ts">
import { Bloub } from '@wevu/bloub'
// 以下 PNG 资源需由开发者自行提供（透明底、居中、无眼方图）
import customBody from './assets/mascot-body.png'
import customEye from './assets/mascot-eye.png'
</script>

<template>
  <Bloub
    character="ghost"
    :body-src="customBody"
    :eye-src="customEye"
    :eye-box="{ x: 50, y: 46, width: 88 }"
    :eye-scale="1.05"
    expression="curious"
    follow
    :size="128"
  />
</template>
```

> 仍不支持插槽（slot）；外置角标、边框与点击事件请通过外层原生 `<view>` 组合，勿依赖组件内部样式类名。

## 材质、暂停与列表性能建议

- **材质与染色**：14 种基础造型在扁平与毛绒下均使用本地 PNG 纹理，`color` 会对主体染色并在毛绒下保留明暗；4 款原创团子扁平态为纯 CSS，毛绒态切换本地 PNG。
- **及时暂停（`paused`）**：基础造型运行态会以 `40ms` 间隔采样眼部矩阵并播放动画；页面 `onHide`、弹窗遮挡或需要静止展示时应传 `:paused="true"`，同时冻结 CSS 动画、眼部采样与自定义 `animation`。
- **列表缩略图**：在选择器网格、会话列表等小尺寸缩略图（如 `:size="36"`）中，建议固定传 `state="idle"` 与 `paused`；初始即 `paused` 且 `state="idle"` 的基础造型会跳过 `BotEngine` 初始化与定时采样。

## 示例路径与上游许可

- **包源码与 README**：`packages-runtime/bloub`（[GitHub 目录](https://github.com/weapp-vite/weapp-vite/tree/main/packages-runtime/bloub)）
- **可运行消费示例**：`apps/wevu-vue-demo/src/pages/wevu/avatars/index.vue`（[示例源码](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-vue-demo/src/pages/wevu/avatars/index.vue)）
- **上游许可**：`@wevu/bloub` 采用 MIT 许可；14 种基础造型轮廓、运动引擎（`@meowsora/bloub-core`）及预着色毛绒纹理源自 [Bloub](https://github.com/meowsora/bloub)（Copyright © 2026 Jérémy Perret、Copyright © 2026 MeowSora），遵循 MIT 许可，详见 `packages-runtime/bloub/components/bloub/bloub/LICENSE`。
