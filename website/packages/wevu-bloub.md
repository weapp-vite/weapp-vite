---
title: '@wevu/bloub'
description: 在 Wevu 小程序页面中展示动态 Bot 头像，支持 14 种 Bloub 基础造型、4 款原创团子角色、扁平与毛绒材质以及暂停控制。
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
- 适合 AI 助手状态展示、消息对话头像、角色选择器和轻量引导页等场景；`weapp-vite` 编译时会自动处理 `usingComponents`。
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

结合 `wevu` 的响应式状态与页面 `onHide` / `onShow` 生命周期，可以在切换角色、状态或材质的同时，在页面进入后台时自动暂停采样动画。类型 `BloubProps`、`BloubCharacter`、`BloubState` 均从包根导入：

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
| `state` | `BloubState` | `'idle'` | 头像动画与情绪状态 |
| `size` | `number` | `96` | 头像尺寸（单位为 `px` 的数值，组件通过 `fontSize` 等比缩放，不接受字符串） |
| `plush` | `boolean` | `false` | 是否启用毛绒材质；`false` 为扁平外观 |
| `paused` | `boolean` | `false` | 是否暂停动画与眼部采样 |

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

## 九种状态与原创角色限制

组件支持 9 种 `BloubState`：

| `state` | 含义 | 表现说明 |
| --- | --- | --- |
| `idle` | 待机（默认） | 呼吸与自然眨眼；基础造型带轻缓游走视线 |
| `thinking` | 思考中 | 视线抬起并展示右上角三点跳动气泡 |
| `replying` | 回复中 | 展示说话口型动效，基础造型同步开心表情 |
| `wink` | 眨眼 | 基础造型单眼眨眼投影 |
| `wide` | 惊讶 | 基础造型睁大双眼投影 |
| `notify` | 通知 | 右上角展示跳动红点徽标，基础造型同步提示状态 |
| `asleep` | 困倦 | 呼吸节奏放缓，基础造型切换困倦表情 |
| `failed` | 失败 | 机身左右晃动，基础造型切换失落表情 |
| `spin` | 转身 | 基础造型通过 `spinLook` 播放环绕转身视线动画 |

::: warning 原创团子的状态限制
- **14 种基础造型**完整支持全部 9 种状态。
- **4 款原创团子**（`glasses`、`hoodie`、`mecha`、`starlight`）不使用 `BotEngine` 眼部矩阵投影，支持 **`idle`、`thinking`、`replying`** 三种共享状态；其余状态（如 `wink`、`wide`、`asleep`、`spin` 等）不会触发引擎级眼部投影。在同时提供基础造型与原创团子切换的页面中，建议像示例页那样按角色类型过滤可选状态列表。
:::

## 材质、暂停与列表性能建议

- **材质切换（`plush`）**：
  - 14 种基础造型在 `plush: false` 与 `plush: true` 下分别加载对应的扁平与毛绒本地 PNG 纹理。
  - 4 款原创团子在 `plush: false` 下由纯 CSS 渲染扁平轮廓与配件，在 `plush: true` 下切换为对应的毛绒本地 PNG 纹理。
- **及时暂停（`paused`）**：
  - 基础造型在非暂停状态下会以 `40ms` 间隔调用 `BotEngine.sample()` 刷新眼部样式，同时播放 CSS 关键帧动画。
  - 建议在页面 `onHide`、全屏预览弹窗打开或用户主动开启“减少动态/暂停动画”时传入 `:paused="true"`，组件会立即停止定时器并暂停 CSS 动画。
- **列表与缩略图**：
  - 在角色选择器、会话列表等小尺寸缩略图场景中（如 `:size="36"`），建议固定传 `state="idle"` 与 `paused`。对于初始即处于 `paused` 且 `state="idle"` 的基础造型，组件会跳过 `BotEngine` 实例创建与定时采样，避免列表内多个头像持续消耗算力。

## 定制品牌头像

当前组件通过公开 Props 支持切换角色（`character`）、状态（`state`）、尺寸（`size`）、扁平/毛绒材质（`plush`）以及暂停控制（`paused`）。

如果需要贴合品牌视觉或响应点击交互，建议用外层原生 `<view>` 包裹 `<Bloub />`，通过 `@tap`、相对定位、品牌底色、圆角边框和外置在线角标组合，不要依赖组件内部样式类名：

```vue
<script setup lang="ts">
import type { BloubState } from '@wevu/bloub'
import { Bloub } from '@wevu/bloub'
import { ref } from 'wevu'

const state = ref<BloubState>('idle')

function handleTap() {
  state.value = state.value === 'idle' ? 'wink' : 'idle'
}
</script>

<template>
  <view class="brand-avatar" @tap="handleTap">
    <Bloub character="cloud" :state="state" :size="96" plush />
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
  background: #eef4ff;
  border: 2rpx solid #cfe0ff;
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

::: info 当前边界
修改主体自定义色、替换贴图、自定义眼睛形状、插槽（slot）以及自定义动画均不是当前 API 的一部分；如需完全自定义外观或动效，请直接使用自有图片/Canvas 组件。
:::

## 示例路径与上游许可

- **包源码与 README**：`packages-runtime/bloub`（[GitHub 目录](https://github.com/weapp-vite/weapp-vite/tree/main/packages-runtime/bloub)）
- **可运行消费示例**：`apps/wevu-vue-demo/src/pages/wevu/avatars/index.vue`（[示例源码](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-vue-demo/src/pages/wevu/avatars/index.vue)），包含基础造型 / 原创团子切换、扁平 / 毛绒切换、9 种状态联动、页面 `onHide`/`onShow` 自动暂停以及 36px 暂停缩略图网格。
- **上游许可**：`@wevu/bloub` 本身采用 MIT 许可；14 种基础造型轮廓、运动引擎（`@meowsora/bloub-core`）及预着色毛绒纹理源自 [Bloub](https://github.com/meowsora/bloub)（Copyright © 2026 Jérémy Perret、Copyright © 2026 MeowSora），同样遵循 MIT 许可，完整声明见 `packages-runtime/bloub/components/bloub/bloub/LICENSE`。
