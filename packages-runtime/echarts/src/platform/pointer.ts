import type { EChartsType } from 'echarts'
import type { EChartsTouchEvent } from './events'
import { dispatchMouseEvent } from './events'

interface PointerFields {
  x?: number
  y?: number
  offsetX?: number
  offsetY?: number
  localX?: number
  localY?: number
  clientX?: number
  clientY?: number
  pageX?: number
  pageY?: number
  wheelDelta?: number
  deltaMode?: number
  deltaX?: number
  deltaY?: number
  button?: number
  buttons?: number
  which?: number
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
}

/** 微信和企业微信可将鼠标字段放在 detail 中，浏览器的 detail 则是数字。 */
export interface EChartsPointerEvent extends PointerFields {
  type?: string
  detail?: PointerFields | number
  target?: object | null
  currentTarget?: object | null
  preventDefault?: () => void
  stopPropagation?: () => void
  stopImmediatePropagation?: () => void
}

function finite(value?: number, fallback?: number) {
  return Number.isFinite(value) ? value : Number.isFinite(fallback) ? fallback : undefined
}

function coordinate(event: EChartsPointerEvent, detail: PointerFields | undefined, axis: 'x' | 'y', origin: number) {
  const offset = axis === 'x' ? 'offsetX' : 'offsetY'
  const local = axis === 'x' ? 'localX' : 'localY'
  const position = finite(event[offset], detail?.[offset]) ?? finite(event[local], detail?.[local])
  if (position != null) {
    return position
  }
  // DOM 中 x/y 是 clientX/Y 的别名；小程序 tap 的 detail.x/y 也是视口坐标。
  const client = axis === 'x' ? 'clientX' : 'clientY'
  const viewport = finite(event[client], detail?.[client])
  if (viewport != null) {
    return viewport - origin
  }
  const page = axis === 'x' ? 'pageX' : 'pageY'
  const absolute = finite(event[page], detail?.[page])
  if (absolute != null) {
    const key = axis === 'x' ? 'offsetLeft' : 'offsetTop'
    const current = event.currentTarget as EChartsTouchEvent['currentTarget']
    const target = event.target as EChartsTouchEvent['target']
    return absolute - (finite(current?.[key], target?.[key]) ?? origin)
  }
  return finite(event[axis]) ?? (finite(detail?.[axis]) ?? Number.NaN) - origin
}

function wheelDelta(event: EChartsPointerEvent, detail: PointerFields | undefined, chart: EChartsType) {
  const legacy = finite(event.wheelDelta, detail?.wheelDelta)
  if (legacy) {
    return legacy / 120
  }
  const delta = finite(event.deltaY, detail?.deltaY) || finite(event.deltaX, detail?.deltaX)
  if (!delta) {
    return typeof event.detail === 'number' ? -event.detail / 3 : 0
  }
  // ZRender 将 40 个像素归为一格；按行、按页的设备分别用三行和可视高度换算。
  const mode = event.deltaMode ?? detail?.deltaMode
  return mode === 1 ? -delta / 3 : mode === 2 ? -delta * chart.getHeight() / 40 : -delta / 40
}

interface ClickEcho {
  x: number
  y: number
  time: number
}

function matches(echo: ClickEcho | undefined, x: number, y: number) {
  return echo && Date.now() - echo.time < 400 && Math.abs(echo.x - x) < 10 && Math.abs(echo.y - y) < 10
}

interface TouchBridge {
  tapOnly: (detail: { x: number, y: number }, leaveDelay?: number) => void
  cancelLeave: () => void
}

function noop() {}

/** 按事件能力接入桌面宿主，不依赖设备名称。触摸和 tap 合成点击后通过 touchClick 回报源坐标。 */
export function createPointerHandler(
  chart: EChartsType,
  bounds: { value: { left: number, top: number } },
  touch: TouchBridge,
  transform?: (x: number, y: number) => { x: number, y: number },
) {
  let touchEcho: ClickEcho | undefined
  let mouseEcho: ClickEcho | undefined
  let hasDown = false
  let wheelSupported = false

  return {
    clear() {
      touchEcho = undefined
      mouseEcho = undefined
      hasDown = false
    },
    touchClick(x: number, y: number) {
      touchEcho = { x, y, time: Date.now() }
    },
    tap(event: EChartsPointerEvent, leaveDelay?: number) {
      const detail = typeof event.detail === 'object' ? event.detail : undefined
      const { left, top } = bounds.value
      const x = coordinate(event, detail, 'x', left)
      const y = coordinate(event, detail, 'y', top)
      if (!Number.isFinite(x) || !Number.isFinite(y) || chart.isDisposed()) {
        return
      }
      if (matches(mouseEcho, x, y)) {
        mouseEcho = undefined
        return
      }
      // tapOnly 自行执行旋转变换和触摸回声检查，传入原始视口坐标。
      touch.tapOnly({ x: x + left, y: y + top }, leaveDelay)
    },
    dispatch(type: string, event: EChartsPointerEvent) {
      if (chart.isDisposed() || (type === 'mousewheel' && wheelSupported)) {
        return false
      }
      const detail = typeof event.detail === 'object' ? event.detail : undefined
      const x = coordinate(event, detail, 'x', bounds.value.left)
      const y = coordinate(event, detail, 'y', bounds.value.top)
      const valid = Number.isFinite(x) && Number.isFinite(y)
      if (!valid && type !== 'mouseup' && type !== 'mouseout') {
        return false
      }
      const point = valid && transform ? transform(x, y) : undefined
      const zrX = valid ? point?.x ?? x : -1
      const zrY = valid ? point?.y ?? y : -1
      let zrDelta = 0
      if (type === 'wheel' || type === 'mousewheel') {
        zrDelta = wheelDelta(event, detail, chart)
        if (!zrDelta || !Number.isFinite(zrDelta)) {
          return false
        }
        // 与 ZRender 一致：收到标准 wheel 后忽略浏览器附带的旧事件。
        wheelSupported = type === 'wheel'
        type = 'mousewheel'
      }
      const standalone = type === 'click' && !hasDown
      if (type === 'mousedown') {
        hasDown = true
      }
      else if (type === 'click') {
        hasDown = false
        if (zrX < 0 || zrY < 0 || zrX > chart.getWidth() || zrY > chart.getHeight()) {
          return false
        }
        if (matches(touchEcho, zrX, zrY)) {
          touchEcho = undefined
          return false
        }
        mouseEcho = { x, y, time: Date.now() }
      }
      const button = event.button ?? detail?.button
      const native = {
        zrX,
        zrY,
        zrDelta,
        button,
        buttons: event.buttons ?? detail?.buttons,
        which: event.which || detail?.which || (button == null ? undefined : button + 1),
        altKey: event.altKey ?? detail?.altKey,
        ctrlKey: event.ctrlKey ?? detail?.ctrlKey,
        metaKey: event.metaKey ?? detail?.metaKey,
        shiftKey: event.shiftKey ?? detail?.shiftKey,
        preventDefault: event.preventDefault?.bind(event) ?? noop,
        stopPropagation: event.stopPropagation?.bind(event) ?? noop,
        stopImmediatePropagation: event.stopImmediatePropagation?.bind(event) ?? noop,
      }
      touch.cancelLeave()
      // 部分宿主只发 click；ZRender 必须先记录按下点，不能对已有拖拽重新补按。
      if (standalone) {
        dispatchMouseEvent(chart, 'mousedown', native)
        if (chart.isDisposed()) {
          return false
        }
        dispatchMouseEvent(chart, 'mouseup', native)
        if (chart.isDisposed()) {
          return false
        }
      }
      dispatchMouseEvent(chart, type, native)
      return true
    },
  }
}
