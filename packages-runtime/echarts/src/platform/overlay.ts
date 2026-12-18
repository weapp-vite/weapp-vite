import type { EChartsType } from 'echarts'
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

/** 微信可能把画布合成在原生浮层之上。由调用方提供 graphic.Rect，按需在画布上擦出透明窗口。 */
export function createEChartsOverlay(Rect: typeof graphic.Rect, radius = 0) {
  // 图元只留在闭包中；组件重建时，必须从原来的渲染器移除。
  let owner: EChartsType | undefined
  let mask: InstanceType<typeof Rect> | undefined
  let disposed = false

  function hide() {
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
      mask = new Rect({ shape, silent: true, z: 1000, style: { fill: '#000', blend: 'destination-out' } })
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
