import type { EChartsType } from 'echarts'
import type { EChartsEvents, EChartsProps, EChartsTooltipEvent } from '../types'
import type { EChartsCanvasLike } from './canvas'

const chartEvents = [
  'highlight',
  'downplay',
  'selectchanged',
  'legendselectchanged',
  'legendselected',
  'legendunselected',
  'legendselectall',
  'legendinverseselect',
  'legendscroll',
  'datazoom',
  'datarangeselected',
  'timelinechanged',
  'timelineplaychanged',
  'restore',
  'dataviewchanged',
  'magictypechanged',
  'geoselectchanged',
  'geoselected',
  'geounselected',
  'axisareaselected',
  'axisbreakchanged',
  'graphroam',
  'georoam',
  'treeroam',
  'brush',
  'brushEnd',
  'brushselected',
  'globalcursortaken',
  'rendered',
  'finished',
  'showtip',
  'hidetip',
  'click',
  'dblclick',
  'mouseover',
  'mouseout',
  'mousemove',
  'mousedown',
  'mouseup',
  'globalout',
  'contextmenu',
  'zr:click',
  'zr:dblclick',
  'zr:mousemove',
  'zr:mousedown',
  'zr:mouseup',
  'zr:mousewheel',
  'zr:contextmenu',
] as const satisfies readonly (keyof EChartsEvents)[]

/** 根据画布局部逻辑坐标放置原生提示框，优先避开触点，并将尺寸限制在画布内。 */
export function layoutEChartsTooltip(
  chart: Pick<EChartsType, 'getWidth' | 'getHeight'>,
  { x, y }: Pick<EChartsTooltipEvent, 'x' | 'y'>,
  width = 180,
  height = 160,
) {
  const w = chart.getWidth()
  const h = chart.getHeight()
  if (!(w > 0 && h > 0 && width > 0 && height > 0)) {
    return
  }
  const inset = Math.min(6, w / 4, h / 4)
  width = Math.min(width, w - 2 * inset)
  height = Math.min(height, h - 2 * inset)
  const anchorX = x ?? w / 2
  const anchorY = y ?? h / 2
  const left = anchorX + 12 + width <= w - inset ? anchorX + 12 : anchorX - width - 12
  return {
    left: Math.max(inset, Math.min(left, w - inset - width)),
    top: Math.max(inset, Math.min(anchorY - height / 2, h - inset - height)),
    width,
    height,
  }
}

const tooltipFields = ['seriesIndex', 'dataIndex', 'dataIndexInside', 'x', 'y'] as const

/** 仅跨组件传递定位信息，避免将完整坐标系数据和回调送入小程序事件。 */
export function tooltipEvent(payload: EChartsTooltipEvent): EChartsTooltipEvent {
  const event: EChartsTooltipEvent = {}
  for (const key of tooltipFields) {
    const value = payload[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      event[key] = value
    }
  }
  return event
}

function itemClickEvent(payload: EChartsEvents['click']): EChartsEvents['itemclick'] | undefined {
  const { componentType, seriesIndex, seriesType, dataIndex, dataType, name } = payload
  if (componentType !== 'series' || seriesIndex == null || !Number.isInteger(seriesIndex) || seriesIndex < 0
    || !Number.isInteger(dataIndex) || dataIndex < 0) {
    return
  }
  return { seriesIndex, seriesType, dataIndex, dataType, name }
}

/** 只绑定需要跨组件转发的事件，清理时不影响业务自行添加的监听器。 */
export function bindChartEvents(
  chart: EChartsType,
  events: EChartsProps['forwardEvents'],
  forward: (name: typeof chartEvents[number] | 'itemclick' | 'blankclick', payload: unknown) => void,
) {
  if (events?.length === 0) {
    return
  }
  // 派生事件只在显式订阅时生成，默认模式不额外转发一次点击。
  const explicit = events && events !== 'all' ? events : undefined
  const onItemClick = explicit?.includes('itemclick')
    ? (payload: EChartsEvents['click']) => {
        const item = itemClickEvent(payload)
        if (item) {
          forward('itemclick', item)
        }
      }
    : undefined
  if (onItemClick) {
    chart.on('click', onItemClick)
  }
  const onBlankClick = explicit?.includes('blankclick')
    ? ({ target, topTarget, offsetX, offsetY }: EChartsEvents['zr:click']) => {
        // 静默图元只有 topTarget，不能当作空白区域。
        if (!target && !topTarget) {
          forward('blankclick', { x: offsetX, y: offsetY })
        }
      }
    : undefined
  if (onBlankClick) {
    chart.getZr().on('click', onBlankClick)
  }
  const handlers = new Map<string, (payload: unknown) => void>()
  for (const name of chartEvents) {
    if (explicit && !explicit.includes(name)) {
      continue
    }
    const handler: (...args: unknown[]) => void = payload => forward(name, payload)
    if (name.startsWith('zr:')) {
      chart.getZr().on(name.slice(3), handler)
    }
    else {
      chart.on(name, handler)
    }
    handlers.set(name, handler)
  }
  return () => {
    if (onItemClick) {
      chart.off('click', onItemClick)
    }
    if (onBlankClick) {
      chart.getZr().off('click', onBlankClick)
    }
    for (const [name, handler] of handlers) {
      if (name.startsWith('zr:')) {
        chart.getZr().off(name.slice(3), handler)
      }
      else {
        chart.off(name, handler)
      }
    }
    handlers.clear()
  }
}

interface TouchPoint {
  x?: number
  y?: number
  clientX?: number
  clientY?: number
}

export interface EChartsTouchEvent {
  touches?: ArrayLike<TouchPoint>
  changedTouches?: ArrayLike<TouchPoint>
  wheelDelta?: number
  preventDefault?: () => void
  stopPropagation?: () => void
}

interface EventHandler {
  dispatch: (type: string, event: Record<string, unknown>) => void
  processGesture?: (event: Record<string, unknown>, phase: 'start' | 'change' | 'end') => void
}

function localOffset(local: number | undefined, client: number | undefined, origin: number) {
  return local ?? (client ?? origin) - origin
}

function touchPosition(event: EChartsTouchEvent, end: boolean, rect: { left: number, top: number }) {
  const first = end
    ? event.changedTouches?.[0] ?? event.touches?.[0]
    : event.touches?.[0] ?? event.changedTouches?.[0]
  const x = localOffset(first?.x, first?.clientX, rect.left)
  const y = localOffset(first?.y, first?.clientY, rect.top)
  const touch = {
    zrX: x,
    zrY: y,
    zrDelta: event.wheelDelta ?? 0,
    preventDefault: event.preventDefault ?? (() => {}),
    stopPropagation: event.stopPropagation ?? (() => {}),
    stopImmediatePropagation: () => {},
  }

  return { x, y, event: touch }
}

export function dispatchTouch(chart: EChartsType, event: EChartsTouchEvent, phase: 'start' | 'move' | 'end', rect: { left: number, top: number }) {
  const position = touchPosition(event, phase === 'end', rect)
  const { event: touch } = position
  const handler = chart.getZr().handler as unknown as EventHandler

  // zrender 在非 DOM 宿主上从 offsetX/Y 计算双指距离和缩放中心。
  if (event.touches && event.touches.length > 1) {
    const touches = Array.from(event.touches, point => ({
      offsetX: localOffset(point.x, point.clientX, rect.left),
      offsetY: localOffset(point.y, point.clientY, rect.top),
    }))
    handler.processGesture?.({ ...touch, touches }, phase === 'move' ? 'change' : phase)
    return position
  }

  if (phase === 'start') {
    handler.dispatch('mousedown', touch)
    handler.dispatch('mousemove', touch)
  }
  else if (phase === 'move') {
    handler.dispatch('mousemove', touch)
  }
  else {
    handler.dispatch('mouseup', touch)
    handler.processGesture?.({ ...touch, touches: [] }, 'end')
  }

  return position
}

export function dispatchMouseEvent(chart: EChartsType, type: string, event: Record<string, unknown>): void {
  const handler = chart.getZr().handler as unknown as EventHandler
  handler.dispatch(type, event)
}

/** 每帧只派发最新的位置，正常松手前补发末帧，取消或卸载时丢弃。 */
export function createTouchHandler(
  chart: EChartsType,
  canvas: Pick<EChartsCanvasLike, 'requestAnimationFrame' | 'cancelAnimationFrame'>,
  bounds: { value: { left: number, top: number } },
) {
  let frame: number | undefined
  let pending: EChartsTouchEvent | undefined
  let tap: { x: number, y: number, time: number } | undefined
  // 只在区分长按的模式下暂缓 mousedown，避免先启动 dataZoom 再回滚。
  let deferredDown: ReturnType<typeof touchPosition>['event'] | undefined
  let panning = false
  let leaveTimer: ReturnType<typeof setTimeout> | undefined
  let inside = false

  function cancelLeave() {
    if (leaveTimer !== undefined) {
      clearTimeout(leaveTimer)
      leaveTimer = undefined
    }
  }

  function outside(x: number, y: number) {
    return x < 0 || y < 0 || x > chart.getWidth() || y > chart.getHeight()
  }

  function leave() {
    cancelLeave()
    if (inside && !chart.isDisposed()) {
      inside = false
      // 由 ZRender 统一派发 mouseout 和 globalout，沿用 ECharts 的提示框与指示器策略。
      dispatchMouseEvent(chart, 'mouseout', {})
    }
  }

  function flush() {
    frame = undefined
    const event = pending
    pending = undefined
    if (event && !chart.isDisposed()) {
      const { x, y } = dispatchTouch(chart, event, 'move', bounds.value)
      if (!chart.isDisposed() && event.touches?.length === 1) {
        if (outside(x, y)) {
          leave()
        }
        else {
          inside = true
        }
      }
    }
  }

  function cancelMove() {
    if (frame !== undefined) {
      canvas.cancelAnimationFrame(frame)
      frame = undefined
    }
    pending = undefined
    tap = undefined
    deferredDown = undefined
  }

  function clear() {
    cancelMove()
    panning = false
    cancelLeave()
    inside = false
  }

  function stopPan() {
    if (panning && !chart.isDisposed()) {
      panning = false
      dispatchMouseEvent(chart, 'mouseup', { zrX: -1, zrY: -1 })
    }
  }

  function hide() {
    cancelMove()
    stopPan()
    leave()
  }

  function nearStart(x: number, y: number) {
    return tap && Math.abs(tap.x - x) < 10 && Math.abs(tap.y - y) < 10
  }

  return {
    start(event: EChartsTouchEvent, longPressInspect = false) {
      stopPan()
      if (chart.isDisposed()) {
        return
      }
      cancelMove()
      cancelLeave()
      inside = true
      const single = (event.touches?.length ?? 0) <= 1
      const defer = longPressInspect && single
      const position = dispatchTouch(chart, event, defer ? 'move' : 'start', bounds.value)
      if (single) {
        tap = { x: position.x, y: position.y, time: Date.now() }
        if (defer) {
          deferredDown = position.event
        }
      }
    },
    move(event: EChartsTouchEvent) {
      if ((event.touches?.length ?? 0) > 1) {
        stopPan()
        tap = undefined
        deferredDown = undefined
      }
      else if (tap) {
        const point = event.touches?.[0] ?? event.changedTouches?.[0]
        if (!point || !nearStart(
          localOffset(point.x, point.clientX, bounds.value.left),
          localOffset(point.y, point.clientY, bounds.value.top),
        )) {
          if (deferredDown && Date.now() - tap.time < 300) {
            panning = true
            dispatchMouseEvent(chart, 'mousedown', deferredDown)
            deferredDown = undefined
            if (chart.isDisposed()) {
              return false
            }
          }
          tap = undefined
        }
      }
      pending = event
      if (frame !== undefined) {
        return false
      }
      frame = canvas.requestAnimationFrame(flush)
      return true
    },
    end(event: EChartsTouchEvent, cancelled = false, leaveDelay = 1500) {
      const down = deferredDown
      if (cancelled) {
        cancelMove()
      }
      else if (frame !== undefined) {
        canvas.cancelAnimationFrame(frame)
        flush()
      }
      if (chart.isDisposed()) {
        return
      }
      panning = false
      const position = down ? touchPosition(event, true, bounds.value) : dispatchTouch(chart, event, 'end', bounds.value)
      const click = tap && nearStart(position.x, position.y) && Date.now() - tap.time < 300
      tap = undefined
      deferredDown = undefined
      if (chart.isDisposed()) {
        return
      }
      if (cancelled || outside(position.x, position.y)) {
        leave()
        return
      }
      if (event.touches?.length) {
        return
      }
      if (click) {
        if (down) {
          dispatchMouseEvent(chart, 'mousedown', down)
          if (chart.isDisposed()) {
            return
          }
          dispatchMouseEvent(chart, 'mouseup', position.event)
          if (chart.isDisposed()) {
            return
          }
        }
        dispatchMouseEvent(chart, 'click', position.event)
      }
      if (inside && !chart.isDisposed() && leaveDelay >= 0) {
        cancelLeave()
        if (leaveDelay === 0) {
          leave()
        }
        else {
          leaveTimer = setTimeout(leave, leaveDelay)
        }
      }
    },
    hide,
    cancelLeave,
    clear,
  }
}
