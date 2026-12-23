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

在 Wevu 页面绘制可交互的 2D 图形、3D 场景，或开发跨端小游戏。它不依赖 PixiJS，也不是 PixiJS 的 API 兼容层。只需画数据图表时，选 [@wevu/echarts](/packages/wevu-echarts)。

<WevuExtensions demo="pixijs" />

## 安装与最小用法

```sh
pnpm add @wevu/pixijs
```

### 让方块跟随手指

在同步 `setup()` 中挂载画布。下面用圆角方块代替示意图中的角色。`bindTouch()` 给出画布逻辑坐标，减去半个边长就能让方块中心对准手指。

```vue
<script setup lang="ts">
import { useGraphicsPage } from '@wevu/pixijs'
import { createRenderer2D } from '@wevu/pixijs/2d'

const page = useGraphicsPage()
let move: (x: number, y: number) => void
const surface = page.mount('#scene', createRenderer2D, ({ stage }) => {
  const box = stage.rect({ width: 44, height: 44, cornerRadius: 9, color: '#39bbcc' })
  move = (x, y) => {
    box.x = x - 22
    box.y = y - 22
  }
  return ({ width, height }) => move(width / 2, height / 2)
})

const touch = surface.bindTouch({
  input(kind, x, y) {
    if (kind === 'start' || kind === 'move') {
      page.update(() => move(x, y))
    }
  },
})
</script>

<template>
  <canvas
    id="scene" type="2d" style="width: 100%; height: 400rpx;"
    @touchstart="touch.start" @touchmove="touch.move"
    @touchend="touch.end" @touchcancel="touch.cancel"
  />
</template>
```

### 换成图片精灵

把图片放入小程序包，替换上例中的 `mount` 调用。锚点设在中心后，直接使用触点坐标；图片加载完成前仍可移动，加载后在最新位置绘制。

```ts
const surface = page.mount('#scene', createRenderer2D, ({ stage }, assets) => {
  let position = { x: 0, y: 0 }
  move = (x, y) => {
    position.x = x
    position.y = y
  }
  assets.loadImage('/assets/hero.png').then((image) => {
    const hero = stage.sprite(image, { anchorX: 0.5, anchorY: 0.5 })
    hero.x = position.x
    hero.y = position.y
    position = hero
    assets.invalidate()
  }).catch(console.error)
  return ({ width, height }) => move(width / 2, height / 2)
})
```

## 子路径与常用入口

| 入口 | 定位与常用 API |
| --- | --- |
| `@wevu/pixijs` | `useGraphicsPage()` / `createGraphicsPage()`：在 Wevu 页面同步 `setup()` 中统一管理多画布尺寸、DPR、触点与生命周期（依赖 `wevu`）。 |
| `@wevu/pixijs/2d` | `createRenderer2D`、`loadSpriteAtlas`、`createSpriteAnimation`、`createRasterLayer2D`：2D 场景树、图集、九宫格拉伸与拾取。 |
| `@wevu/pixijs/3d` | `createScene3D`、`createRenderer3D`：WebGL 1 基础几何、贴图、透明度排序、投影与盒子拾取。 |
| `@wevu/pixijs/game` | 按宿主具名导入启动函数：`startMiniGame`（微信）、`startDouyinGame`（抖音）、`startAlipayGame`（支付宝）、`startBaiduGame`（百度）、`startJdGame`（京东）、`startXiaohongshuGame`（小红书试验入口）与 `startWebGame`（H5 / App WebView）。 |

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

- **画布空白**：先检查容器宽高。布局变化后调用 `page.refresh()`；如果 `v-if` 替换了画布节点，在 `await nextTick()` 后调用 `surface.remount()`。
- **触点偏移**：`stage.hitTest(x, y)` 使用逻辑坐标，不要再乘 DPR。不要用响应式代理包装场景节点。
- **页面切换**：页面隐藏时自动暂停，显示时重新测量，卸载时释放资源。自建订阅放在场景返回的 `dispose` 中清理，参见[页面生命周期](/wevu/runtime)。

- 独立使用 `@wevu/pixijs/2d`、`@wevu/pixijs/3d` 或 `@wevu/pixijs/game` 不要求安装 `wevu`。根入口用于 Wevu 普通页面，默认支持微信、抖音的节点式 Canvas、支付宝 Canvas 2D 和 H5／App WebView 的 DOM Canvas。
- 六个小游戏入口不代表六个普通小程序页面都有同步画布。小红书、百度和京东普通页面若能取得兼容节点，可通过 `useGraphicsPage({ resolveCanvas })` 提供画布和布局；旧式异步绘图上下文不能直接传入。
- 3D 基于 WebGL 1，不包含 WebGPU、灯光、自定义着色器、通用 3D 模型加载、物理或骨骼动画；不提供 SVG 栅格化。
- 各宿主当前验收范围不同：非微信小游戏入口目前主要经由构建产物与 Chromium 宿主模拟回归，`startXiaohongshuGame` 为试验入口；真机与目标平台 IDE 仍需按各平台官方规范单独验收。
