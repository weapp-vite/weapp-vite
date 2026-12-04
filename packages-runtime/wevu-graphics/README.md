# @wevu/graphics

给 Wevu 页面和微信小游戏用的轻量图形库。借鉴 [PixiJS 示例](https://pixijs.com/8.x/examples) 的场景与应用分工：业务代码声明对象、写动画和规则；库负责画布尺寸、渲染与资源生命周期。不依赖 PixiJS，也不兼容其 API。

| 入口 | 常用 API |
| --- | --- |
| `@wevu/graphics` | `createGraphicsPage`：挂载画布、同步多层动画、处理尺寸变化和卸载 |
| `@wevu/graphics/2d` | `createRenderer2D`：用 `stage.rect()`、`stage.sprite()`、`stage.group()` 组成场景，用 `hitTest()` 拾取 |
| `@wevu/graphics/3d` | `createScene3D`：用 `scene.box()` 添加立体对象，通过 `pick()` 拾取或用 `project()` 放置屏幕标记 |
| `@wevu/graphics/game` | `startMiniGame`：启动原生小游戏，统一帧时间、触摸坐标和安全区 |

## 在 Wevu 页面中使用

在模板中声明 `<canvas id="scene-2d" type="2d" />` 和 `<canvas id="scene-3d" type="webgl" />`，用 CSS 设置非零宽高。在同步 setup 中注册：

```ts
import { createGraphicsPage } from '@wevu/graphics'
import { createRenderer2D } from '@wevu/graphics/2d'
import { createScene3D } from '@wevu/graphics/3d'
import { onHide, onReady, onResize, onShow, onUnload } from 'wevu'

const graphics = createGraphicsPage({ onReady, onShow, onHide, onUnload, onResize })
graphics.mount('#scene-2d', createRenderer2D, ({ stage }) => {
  const card = stage.rect({ width: 80, height: 48, color: '#4655cc' })
  return ({ width, height }) => {
    card.x = (width - card.width) / 2
    card.y = (height - card.height) / 2
  }
})
graphics.mount('#scene-3d', createScene3D, (scene) => {
  const cube = scene.box({ color: 0xFFB350, rotation: [0.3, 0, 0] })
  graphics.animate(600, (progress) => {
    cube.rotation[1] = progress * Math.PI / 2
  })
})
```

页面默认以最多 2 倍像素比绘制；隐藏时暂停动画，显示时重新测量，卸载时释放资源。`animate(毫秒, progress => …)` 更新当前页所有已挂载的场景，返回取消函数；`graphics.update(() => …)` 更新一次，不保持空闲循环。`mount` 的第四个参数可单独处理某个画布的加载错误。组件可以传入 `query: () => wx.createSelectorQuery().in(component)`。

将 `mount` 返回的 `point(event)` 用于 `@touchend`，即可把触点交给 `stage.hitTest(x, y)` 或 `scene.pick(x, y)`。坐标都是画布逻辑像素，不乘像素比。2D 拾取按形状边界和绘制顺序，不逐像素测试图片透明度；3D 拾取只检查场景创建的可见盒子，返回射线上最近的一个。节点和网格应保留原始对象，不要放进响应式代理。

完整示例：[点击 2D 和 3D 图形](../../apps/wevu-vue-demo/src/pages/api-demos/graphics/index.vue)、[砍价小铺的双画布动效与重开](../../apps/wevu-bargain-activity/src/pages/bargain/index.vue)。

## 在微信小游戏中使用

在 `game.ts` 中调用 `startMiniGame`。回调取得屏幕画布，返回游戏的 `resize(viewport)`、`frame(seconds)` 和 `input(kind, x, y)`；不需要自行注册微信生命周期或触摸监听。返回的停止函数释放帧循环和宿主监听。[12 款小游戏共用入口](../../apps/wevu-graphics-games/src/wechat.ts) 保留各自的玩法、评分与结算。

## 底层和兼容范围

- `getWeappCanvas` 提供微信 Canvas 节点及 `node.createImage()`；使用已加载的原生图片创建精灵。没有 PixiJS `Assets.load`、SVG 栅格化或纹理图集加载器。
- `createRenderer3D` 支持自定义顶点 `Float32Array`：每个顶点包含 `x, y, z, r, g, b`，每三个顶点组成三角形，颜色分量为 0–1。自行创建渲染器时由调用者 `resize`、渲染及 `dispose`。
- 微信小程序需支持现代 Canvas 节点，3D 依赖 `getContext('webgl')`。不包含 WebGPU、灯光、材质、模型加载、物理或骨骼动画。WebGL 上下文丢失后需重建；其他小程序宿主不在支持范围。

## 本地验证

```sh
pnpm --filter @wevu/graphics test:types
pnpm --filter @wevu/graphics test
pnpm --filter @wevu/graphics exec playwright install chromium
pnpm --filter @wevu/graphics test:render
pnpm --filter wevu-vue-demo build -p weapp
```

像素检查使用 Chromium，不能替代微信宿主验收。在微信开发者工具中打开 `apps/wevu-vue-demo`，进入 `pages/api-demos/graphics/index`，点击图形或旋转按钮观察两个画布。
