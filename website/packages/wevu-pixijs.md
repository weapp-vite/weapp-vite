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
| `@wevu/pixijs/2d` | `createRenderer2D`、`loadSpriteAtlas`、`createSpriteAnimation`、`createRasterLayer`：2D 场景树、图集、九宫格拉伸与拾取。 |
| `@wevu/pixijs/3d` | `createScene3D`、`createRenderer3D`：WebGL 1 基础几何、贴图、透明度排序、投影与盒子拾取。 |
| `@wevu/pixijs/game` | 按宿主具名导入启动函数：`startMiniGame`（微信）、`startDouyinGame`（抖音）、`startAlipayGame`（支付宝）、`startBaiduGame`（百度）、`startJdGame`（京东）、`startXiaohongshuGame`（小红书试验入口）与 `startWebGame`（H5 / App WebView）。 |

## 安装与最小用法

```bash
pnpm add @wevu/pixijs
```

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

## 适用边界

- 独立使用 `@wevu/pixijs/2d`、`@wevu/pixijs/3d` 或 `@wevu/pixijs/game` 不要求安装 `wevu`；根入口面向 Wevu 普通微信小程序页面。
- 3D 基于 WebGL 1，不包含 WebGPU、灯光、自定义着色器、通用 3D 模型加载、物理或骨骼动画；不提供 SVG 栅格化。
- 各宿主当前验收范围不同：非微信小游戏入口目前主要经由构建产物与 Chromium 宿主模拟回归，`startXiaohongshuGame` 为试验入口；真机与目标平台 IDE 仍需按各平台官方规范单独验收。
