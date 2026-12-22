# @wevu/bloub

在使用 weapp-vite 和 Wevu 的小程序中展示动态 Bot 头像。组件自带本地纹理，不需要 WebView、手工复制素材或注册插件。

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

默认展示 96px 的扁平幽灵。`size` 是像素数，`plush` 切换毛绒材质，`paused` 暂停动画。列表缩略图可传 `paused`，避免持续采样。

- `character`：`ghost`、`cloud`、`octopus`、`jellyfish`、`triangle`、`droplet`、`squircle`、`capsule`、`circle`、`pebble`、`hexagon`、`square`、`diamond`、`pentagon`。
- `state`：默认 `idle`，支持 `thinking`、`replying`、`wink`、`wide`、`notify`、`asleep`、`failed`、`spin`。
- 原创团子 `glasses`、`hoodie`、`mecha`、`starlight` 支持 `idle`、`thinking` 和 `replying`。

支持默认导入和具名导入 `Bloub`。类型从包根导入 `BloubProps`、`BloubCharacter`、`BloubState`。

基础造型和毛绒纹理来自 [Bloub](https://github.com/meowsora/bloub)，见 [MIT 许可](components/bloub/bloub/LICENSE)。
