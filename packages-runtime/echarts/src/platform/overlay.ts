import type { EChartsType, zrender } from 'echarts'
import type { graphic } from 'echarts/core'
import type { EChartsTooltipEvent } from '../types'
import { dispatchMouseEvent, layoutEChartsTooltip } from './events'

/** 与原生浮层共用的逻辑像素矩形，不乘设备像素比。 */
export interface EChartsOverlayRect {
  left: number
  top: number
  width: number
  height: number
}

type Chart = EChartsType | null | undefined
type Mask = InstanceType<typeof graphic.Rect>

// ZRender 6 的单画布模式会在首次遇到多个 zlevel 或渐进图元时切换到手动合成。
type CanvasPainter = zrender.ZRenderType['painter'] & {
  dpr: number
  _needsManuallyCompositing: boolean
  _compositeManually?: () => void
}

const composites = new WeakMap<CanvasPainter, { masks: Set<Mask>, restore: () => void }>()

function eraseWindows(context: CanvasRenderingContext2D, dpr: number, masks: Set<Mask>) {
  context.save()
  try {
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.globalAlpha = 1
    context.globalCompositeOperation = 'destination-out'
    context.fillStyle = '#000'
    context.beginPath()
    // 同向子路径按非零规则取并集，重叠部分不会反转，也不重复擦除圆角。
    for (const mask of masks) {
      mask.buildPath(context, mask.shape)
    }
    context.fill()
  }
  finally {
    context.restore()
  }
}

function bindComposite(zr: zrender.ZRenderType, mask: Mask) {
  const painter = zr.painter as CanvasPainter
  const composite = painter?._compositeManually
  if (!composite) {
    return
  }

  let group = composites.get(painter)
  if (!group) {
    const context = (painter.getViewportRoot() as HTMLCanvasElement | null)?.getContext?.('2d')
    if (!context) {
      return
    }
    const masks = new Set<Mask>()
    // 渐进绘制的续帧会再次合成，却不一定触发 rendered；必须跟随每一次合成。
    const draw = () => {
      composite.call(painter)
      eraseWindows(context, painter.dpr, masks)
    }
    painter._compositeManually = draw
    group = {
      masks,
      restore() {
        if (painter._compositeManually === draw) {
          painter._compositeManually = composite
        }
        composites.delete(painter)
      },
    }
    composites.set(painter, group)
  }

  if (!painter._needsManuallyCompositing) {
    // 单层图沿用原有图层，不能因为浮层的默认 zlevel 而额外分配离屏画布。
    mask.zlevel = zr.storage.getDisplayList()[0]?.zlevel ?? 0
  }
  // 合成模式下仅保留图元的刷新调度，不在可复用的源图层上留下透明洞。
  Object.defineProperty(mask, 'ignore', { get: () => painter._needsManuallyCompositing })
  group.masks.add(mask)
  return () => {
    group.masks.delete(mask)
    if (!group.masks.size) {
      group.restore()
    }
  }
}

/** 微信可能把画布合成在原生浮层之上。由调用方提供 graphic.Rect，按需在画布上擦出透明窗口。 */
export function createEChartsOverlay(Rect: typeof graphic.Rect, radius = 0) {
  // 组件重建时，必须从原来的渲染器注销窗口并移除图元。
  let owner: EChartsType | undefined
  let mask: Mask | undefined
  let releaseComposite: (() => void) | undefined
  let disposed = false

  function hide() {
    releaseComposite?.()
    releaseComposite = undefined
    if (mask && owner && !owner.isDisposed()) {
      owner.getZr().remove(mask)
    }
    mask = undefined
    owner = undefined
  }

  /** 默认传画布局部矩形；使用视口坐标时，需同时传入画布在视口中的左上角。 */
  function show(chart: Chart, box: EChartsOverlayRect | undefined, canvasOrigin?: Pick<EChartsOverlayRect, 'left' | 'top'>) {
    if (disposed || !chart || chart.isDisposed() || !box) {
      hide()
      return
    }
    const x = box.left - (canvasOrigin?.left ?? 0)
    const y = box.top - (canvasOrigin?.top ?? 0)
    const { width, height } = box
    if (!(width > 0 && height > 0 && x + width > 0 && y + height > 0 && x < chart.getWidth() && y < chart.getHeight())) {
      hide()
      return
    }
    // 部分相交时让画布裁剪，保留弹窗实际的圆角位置。
    const shape = { x, y, width, height, r: radius }
    if (owner === chart && mask) {
      mask.setShape(shape)
    }
    else {
      hide()
      owner = chart
      const zr = chart.getZr()
      mask = new Rect({ shape, silent: true, z: Number.MAX_VALUE, style: { fill: '#000', blend: 'destination-out' } })
      releaseComposite = bindComposite(zr, mask)
      zr.add(mask)
    }
    return canvasOrigin ? { left: x, top: y, width, height } : box
  }

  /** 主动关闭时同时结束悬停、轴指示线和联动高亮；响应 hidetip 时只调用 hide。 */
  function close() {
    const chart = owner
    hide()
    if (chart && !chart.isDisposed()) {
      dispatchMouseEvent(chart, 'mouseout', {})
    }
  }

  function dispose() {
    disposed = true
    hide()
  }

  return { show, hide, close, dispose }
}

/** 重复调用 show 跟随触点移动，返回用于定位原生提示框的局部矩形。 */
export function createEChartsTooltip(Rect: typeof graphic.Rect, radius = 0) {
  const overlay = createEChartsOverlay(Rect, radius)
  function show(chart: Chart, event: EChartsTooltipEvent, width?: number, height?: number) {
    const box = chart && !chart.isDisposed() ? layoutEChartsTooltip(chart, event, width, height) : undefined
    return overlay.show(chart, box)
  }
  return { show, hide: overlay.hide, close: overlay.close, dispose: overlay.dispose }
}
