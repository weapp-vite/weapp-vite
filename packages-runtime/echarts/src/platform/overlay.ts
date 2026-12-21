import type { EChartsType, zrender } from 'echarts'
import type { graphic } from 'echarts/core'
import type { EChartsTooltipEvent } from '../types'
import type { ExportMask } from './export-mask'
import { dispatchMouseEvent, layoutEChartsTooltip } from './events'
import { exportMask } from './export-mask'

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

interface MaskGroup extends ExportMask {
  masks: Set<Mask>
  restore?: () => void
}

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

function createMaskGroup(zr: zrender.ZRenderType) {
  const painter = zr.painter as CanvasPainter
  const group: MaskGroup = {
    masks: new Set(),
    hidden: false,
    repaint() {
      if (painter._needsManuallyCompositing && painter._compositeManually) {
        // 源图层没有孔洞，直接合成当前帧，不重启正在进行的渐进绘制。
        painter._compositeManually()
      }
      else {
        // 单层画布上的孔洞已经写入像素，脏矩形模式下也要完整恢复底图。
        painter.setBackgroundColor(zr.getBackgroundColor())
        painter.refresh({ paintAll: true })
      }
    },
  }
  const composite = painter._compositeManually
  const context = composite && (painter.getViewportRoot() as HTMLCanvasElement | null)?.getContext?.('2d')
  if (composite && context) {
    // 渐进绘制的续帧会再次合成，却不一定触发 rendered；必须跟随每一次合成。
    const draw = () => {
      composite.call(painter)
      if (!group.hidden) {
        eraseWindows(context, painter.dpr, group.masks)
      }
    }
    painter._compositeManually = draw
    group.restore = () => {
      if (painter._compositeManually === draw) {
        painter._compositeManually = composite
      }
    }
  }
  return group
}

function bindMask(chart: EChartsType & { [exportMask]?: MaskGroup }, mask: Mask) {
  const zr = chart.getZr()
  const painter = zr.painter as CanvasPainter
  const group = chart[exportMask] ??= createMaskGroup(zr)
  if (group.restore && !painter._needsManuallyCompositing) {
    // 单层图沿用原有图层，不能因为浮层的默认 zlevel 而额外分配离屏画布。
    mask.zlevel = zr.storage.getDisplayList()[0]?.zlevel ?? 0
  }
  // 合成模式下仅保留图元的刷新调度，不在可复用的源图层上留下透明洞。
  Object.defineProperty(mask, 'ignore', { get: () => group.hidden || (!!group.restore && painter._needsManuallyCompositing) })
  group.masks.add(mask)
  return () => {
    group.masks.delete(mask)
    if (!group.masks.size) {
      group.restore?.()
      delete chart[exportMask]
    }
  }
}

/** 微信可能把画布合成在原生浮层之上。由调用方提供 graphic.Rect，按需在画布上擦出透明窗口。 */
export function createEChartsOverlay(Rect: typeof graphic.Rect, radius = 0) {
  // 组件重建时，必须从原来的渲染器注销窗口并移除图元。
  let owner: EChartsType | undefined
  let mask: Mask | undefined
  let releaseMask: (() => void) | undefined
  let disposed = false

  function hide() {
    releaseMask?.()
    releaseMask = undefined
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
      mask = new Rect({ shape, silent: true, z: Number.MAX_VALUE, style: { fill: '#000', blend: 'destination-out' } })
      releaseMask = bindMask(chart, mask)
      chart.getZr().add(mask)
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
