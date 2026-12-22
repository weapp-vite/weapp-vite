# @wevu/bloub

在使用 `weapp-vite` 和 `wevu` 的小程序中展示动态 Bot 头像。组件自带本地纹理，不需要 WebView、手工复制素材或注册插件。兼容的 `wevu` 版本见 [package.json](./package.json) 中的 `peerDependencies`。

```sh
pnpm add @wevu/bloub
```

```vue
<script setup lang="ts">
import { Bloub } from '@wevu/bloub'
</script>

<template>
  <Bloub />
  <Bloub character="octopus" state="thinking" :size="128" plush />
</template>
```

默认展示 `96px` 的扁平待机幽灵。`size` 为像素数值，`plush` 切换毛绒材质，`paused` 暂停动画与采样。列表缩略图建议传 `state="idle"` 与 `paused`，避免持续采样。

## 角色与状态

- `character`：14 种 Bloub 基础造型（`ghost`、`cloud`、`octopus`、`jellyfish`、`triangle`、`droplet`、`squircle`、`capsule`、`circle`、`pebble`、`hexagon`、`square`、`diamond`、`pentagon`）与 4 款原创团子（`glasses`、`hoodie`、`mecha`、`starlight`）。
- `state`：默认 `idle`，支持 `thinking`、`replying`、`wink`、`wide`、`notify`、`asleep`、`failed`、`spin`。
- 原创团子支持 `idle`、`thinking`、`replying`；动作 `state` 优先于 `expression`；`follow` 仅在 `state="idle"` 生效。

## 定制与预设

- **外观与眼睛**：`color`（六位 `#RRGGBB` 主体染色，毛绒保留明暗）、`eyeColor`（六位 `#RRGGBB`）、`eyeScale`（`0~2`，默认 `1`）、`eyeStyle`（`'capsule'` 默认 | `'dot'` | `'arc'`）、`expression`（Bloub 内置 `ExpressionId`，如 `'happy'` / `'curious'`）、`follow`（默认 `false`，触摸跟随、松手回正）。
- **自定义贴图**：`bodySrc`（透明无眼方图本地导入，优先于内置图，建议基于 `character="ghost"`）、`eyeSrc`（自定义透明眼图，优先于 `eyeStyle`）、`eyeBox`（`{ x, y, width }` 头像百分比，默认 `{ x: 50, y: 50, width: 100 }`）。`expression`、`follow`、`eyeBox` 用于 14 个引擎基础角色。
- **自定义动画**：`animation` 接受 `{ duration: number, frames: Array<{ x?: number, y?: number, rotate?: number, scale?: number }> }`（毫秒 / 百分比 / 度数 / 倍率，至少 2 帧等间隔循环回第一帧，`paused` 冻结）。
- **本地预设**：建议用页面本地注册表 `const characters = { mint: { ... }, peach: { ... } } satisfies Record<string, BloubProps>`，勿全局注册、勿 `v-bind` 展开对象；请显式绑定属性或使用 `:preset="characters.mint"`（直接 props 优先）。

```vue
<script setup lang="ts">
import type { BloubProps } from '@wevu/bloub'
import { Bloub } from '@wevu/bloub'

const characters = {
  mint: {
    character: 'ghost',
    plush: true,
    color: '#4FD1C5',
    eyeColor: '#1E3A5F',
    eyeStyle: 'arc',
    expression: 'happy',
    follow: true,
    animation: {
      duration: 2400,
      frames: [
        { y: 0, rotate: 0, scale: 1 },
        { y: -4, rotate: -3, scale: 1.03 },
      ],
    },
  },
} satisfies Record<string, BloubProps>
</script>

<template>
  <Bloub :preset="characters.mint" :size="112" />
</template>
```

支持默认导入和具名导入 `Bloub`。类型从包根导入 `BloubProps`、`BloubCharacter`、`BloubState`。

基础造型、运动引擎和毛绒纹理来自 [Bloub](https://github.com/meowsora/bloub)，见 [MIT 许可](components/bloub/bloub/LICENSE)。
