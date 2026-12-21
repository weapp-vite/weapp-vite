---
title: '@wevu/pixijs'
description: Wevu 小游戏与交互图形库，提供 Canvas 2D、WebGL 3D 场景与多端小游戏/H5 启动入口。
keywords:
  - wevu
  - pixijs
  - canvas
  - webgl
  - 小游戏
---

# @wevu/pixijs

`@wevu/pixijs` 是用于 Wevu 小程序动画与跨端小游戏的独立图形库。场景组织、动画调度与拾取模式参考 PixiJS，但不引入 PixiJS 运行时依赖，也不是 PixiJS 的 API 兼容层。

## 子路径与常用入口

| 入口 | 定位与常用 API |
| --- | --- |
| `@wevu/pixijs` | `useGraphicsPage()` / `createGraphicsPage()`：在 Wevu 页面同步 `setup()` 中统一管理多画布尺寸、DPR、触点与生命周期（依赖 `wevu`）。 |
| `@wevu/pixijs/2d` | `createRenderer2D`、`loadSpriteAtlas`、`createSpriteAnimation`、`createRasterLayer2D`：2D 场景树、图集、九宫格拉伸与拾取。 |
| `@wevu/pixijs/3d` | `createScene3D`、`createRenderer3D`：WebGL 1 基础几何、贴图、透明度排序、投影与盒子拾取。 |
| `@wevu/pixijs/game` | 按宿主具名导入启动函数：`startMiniGame`（微信）、`startDouyinGame`（抖音）、`startAlipayGame`（支付宝）、`startBaiduGame`（百度）、`startJdGame`（京东）、`startXiaohongshuGame`（小红书试验入口）与 `startWebGame`（H5 / App WebView）。 |

## 安装与最小用法

```bash
pnpm add @wevu/pixijs
```

在已有的 Wevu 页面中，先给画布设置明确的宽高，再在同步 `setup()` 中调用 `useGraphicsPage()`。下面的矩形会随画布尺寸变化保持居中。

```vue
<script setup lang="ts">
import { useGraphicsPage } from '@wevu/pixijs'
import { createRenderer2D } from '@wevu/pixijs/2d'

const graphics = useGraphicsPage()
graphics.mount('#scene', createRenderer2D, ({ stage }) => {
  const card = stage.rect({ width: 80, height: 48, color: '#4655cc' })
  return ({ width, height }) => {
    card.x = (width - card.width) / 2
    card.y = (height - card.height) / 2
  }
})
</script>

<template>
  <canvas id="scene" type="2d" style="width: 100%; height: 400rpx;" />
</template>
```

## 小游戏与 Web 入口

把玩法放在 `game.ts` 的 `createGame(canvas, context)` 中，分别构建下面两个入口。不要在同一个入口里导入所有平台的启动函数。

```ts
// 微信小游戏 game.js 入口（每个目标平台只按需导入对应启动函数）
import { startMiniGame } from '@wevu/pixijs/game'
import { createGame } from './game'

startMiniGame(createGame)
```

```ts
// H5 / App WebView
import { startWebGame } from '@wevu/pixijs/game'
import { createGame } from './game'

const stop = startWebGame(createGame, {
  canvas: document.querySelector<HTMLCanvasElement>('#game')!,
})
```

## weapp-container 与可运行示例

在包含 `startContainerGame` 的版本中，从 `@wevu/pixijs/game` 导入该函数，使用 `startContainerGame(createGame)` 启动容器版。若宿主不能直接读取包内图片，可用 `imageSources` 将玩法中的文件名映射到构建器内联的图片地址。`0.1.0` 未导出此入口，使用该版本时不要直接复制容器启动代码。

在仓库根目录运行以下命令，可以先试玩[《千帆渡》](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-graphics-games#千帆渡)的 Web 版：

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games dev:web --mode fleet
```

要在普通页面中使用粒子或 WebGL 场景，可参考[粒子实验台](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-graphics-particles)。图集、动画、拾取和各平台的启动参数见[包 README](https://github.com/weapp-vite/weapp-vite/tree/main/packages-runtime/wevu-pixijs)。

## 适用边界

- 独立使用 `@wevu/pixijs/2d`、`@wevu/pixijs/3d` 或 `@wevu/pixijs/game` 不要求安装 `wevu`。根入口用于 Wevu 普通页面，默认支持微信、抖音的节点式 Canvas、支付宝 Canvas 2D 和 H5／App WebView 的 DOM Canvas。
- 六个小游戏入口不代表六个普通小程序页面都有同步画布。小红书、百度和京东普通页面若能取得兼容节点，可通过 `useGraphicsPage({ resolveCanvas })` 提供画布和布局；旧式异步绘图上下文不能直接传入。
- 3D 基于 WebGL 1，不包含 WebGPU、灯光、自定义着色器、通用 3D 模型加载、物理或骨骼动画；不提供 SVG 栅格化。
- 各宿主当前验收范围不同：非微信小游戏入口目前主要经由构建产物与 Chromium 宿主模拟回归，`startXiaohongshuGame` 为试验入口；真机与目标平台 IDE 仍需按各平台官方规范单独验收。
