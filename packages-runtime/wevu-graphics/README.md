# @wevu/graphics

面向微信小程序的轻量渲染包。借鉴 [PixiJS 的宿主适配设计](https://github.com/pixijs/pixijs/blob/dev/src/environment/adapter.ts)，将画布查询与渲染分开，不依赖 PixiJS，也不兼容其 API。库不会创建全局浏览器对象或接管帧循环。

| 入口 | 能力 |
| --- | --- |
| `@wevu/graphics` | 查询微信原生画布节点及其布局尺寸 |
| `@wevu/graphics/2d` | Canvas 2D 场景树、矩形和图片精灵 |
| `@wevu/graphics/3d` | WebGL 1 透视相机、深度测试、彩色三角网格 |

## 在 Wevu 页面中使用

分别声明 `<canvas id="scene-2d" type="2d" />` 和 `<canvas id="scene-3d" type="webgl" />`，并为它们设置非零 CSS 宽高。同一个画布只能使用一种上下文。在同步 setup 中注册 `onReady` / `onUnload`；画布、渲染器和 GPU 对象不要放进模板状态。

```ts
import { getWeappCanvas } from '@wevu/graphics'
import { createRenderer2D, Rect2D } from '@wevu/graphics/2d'
import { createBoxGeometry, createRenderer3D } from '@wevu/graphics/3d'

// 在 onReady 后调用；在 onUnload 时释放 3D renderer。
async function mountScene2D(pixelRatio: number) {
  const { node, width, height } = await getWeappCanvas(wx.createSelectorQuery(), '#scene-2d')
  const renderer = createRenderer2D(node)
  renderer.resize(width, height, pixelRatio)
  renderer.stage.addChild(new Rect2D(80, 48, '#4655cc'))
  renderer.render()
}

async function mountScene3D(pixelRatio: number) {
  const { node, width, height } = await getWeappCanvas(wx.createSelectorQuery(), '#scene-3d')
  const renderer = createRenderer3D(node)
  try {
    renderer.resize(width, height, pixelRatio)
    const cube = renderer.createMesh(createBoxGeometry())
    cube.rotation[1] = Math.PI / 4
    renderer.render([cube])
    return renderer
  }
  catch (error) {
    renderer.dispose()
    throw error
  }
}
```

`resize` 的宽高是布局像素；传入设备像素比即可适配高 DPI。组件内应传入已用 `.in(component)` 限定作用域的查询。找不到画布、节点没有布局尺寸或宿主不支持指定上下文时，接口会拒绝或抛错，不回退到旧版 `wx.createCanvasContext`。完整生命周期和异步卸载处理见 [Wevu 示例](../../apps/wevu-vue-demo/src/pages/api-demos/graphics/index.vue)。

2D 坐标以画布左上角为原点，节点相对父节点变换；同一容器中的后添加节点绘制在上层。`Sprite2D` 接收 Canvas 支持的原生图片，省略宽高时使用图片当前尺寸，未加载的图片不绘制。修改场景后手动调用 `render()`。场景节点与 3D 网格应保留原始对象，不要用 Wevu 的响应式代理包装。

3D 网格的顶点格式为 `Float32Array`，每个顶点包含 `x, y, z, r, g, b`，每三个顶点组成一个三角形，颜色分量为 0–1。旋转使用弧度。`mesh.dispose()` 释放单个网格，`renderer.dispose()` 释放其所有剩余网格和渲染程序。WebGL 上下文丢失后需重建渲染器和网格。

微信小程序应使用支持现代 Canvas 节点的基础库及设备。不同设备的 WebGL 支持以 `getContext('webgl')` 为准。此包不包含 WebGPU、光照、材质或模型加载器；其他小程序宿主不在支持范围。

## 本地验证

```sh
pnpm --filter @wevu/graphics test:types
pnpm --filter @wevu/graphics test
pnpm --filter @wevu/graphics exec playwright install chromium
pnpm --filter @wevu/graphics test:render
pnpm --filter wevu-vue-demo build -p weapp
```

像素检查使用 Chromium，不能替代微信宿主验收。用微信开发者工具打开 `apps/wevu-vue-demo`，进入 `pages/api-demos/graphics/index`，分别点击旋转按钮观察两个画布。
