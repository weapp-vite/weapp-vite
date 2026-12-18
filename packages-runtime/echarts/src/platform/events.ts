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
  pageX?: number
  pageY?: number
}

interface TouchTarget {
  offsetLeft?: number
  offsetTop?: number
}

export interface EChartsTouchEvent {
  touches?: ArrayLike<TouchPoint>
  changedTouches?: ArrayLike<TouchPoint>
  target?: TouchTarget
  currentTarget?: TouchTarget
  wheelDelta?: number
  preventDefault?: () => void
  stopPropagation?: () => void
}

interface EventHandler {
  dispatch: (type: string, event: Record<string, unknown>) => void
  processGesture?: (event: Record<string, unknown>, phase: 'start' | 'change' | 'end') => void
}

interface CanvasOrigin {
  left: number
  top: number
}

// CanvasTouch 是画布局部坐标；普通 Touch 的 client 和 page 分别以视口和页面为原点。
function localOffset(local: number | undefined, client: number | undefined, page: number | undefined, origin: number, pageOrigin: number | undefined) {
  if (typeof local === 'number' && Number.isFinite(local)) {
    return local
  }
  if (typeof client === 'number' && Number.isFinite(client)) {
    return client - origin
  }
  return (page ?? Number.NaN) - (pageOrigin ?? origin)
}

function localX(point: TouchPoint, event: EChartsTouchEvent, rect: CanvasOrigin) {
  return localOffset(point.x, point.clientX, point.pageX, rect.left, event.currentTarget?.offsetLeft ?? event.target?.offsetLeft)
}

function localY(point: TouchPoint, event: EChartsTouchEvent, rect: CanvasOrigin) {
  return localOffset(point.y, point.clientY, point.pageY, rect.top, event.currentTarget?.offsetTop ?? event.target?.offsetTop)
}

function activeTouches(event: EChartsTouchEvent) {
  return event.touches?.length ? event.touches : event.changedTouches
}

function touchPosition(event: EChartsTouchEvent, end: boolean, rect: CanvasOrigin) {
  const first = end ? event.changedTouches?.[0] ?? event.touches?.[0] : activeTouches(event)?.[0]
  const x = first ? localX(first, event, rect) : Number.NaN
  const y = first ? localY(first, event, rect) : Number.NaN
  const valid = Number.isFinite(x) && Number.isFinite(y)
  const touch = {
    zrX: valid ? x : -1,
    zrY: valid ? y : -1,
    zrDelta: event.wheelDelta ?? 0,
    preventDefault: event.preventDefault ?? (() => {}),
    stopPropagation: event.stopPropagation ?? (() => {}),
    stopImmediatePropagation: () => {},
  }

  return { x: touch.zrX, y: touch.zrY, event: touch, valid }
}

export function dispatchTouch(chart: EChartsType, event: EChartsTouchEvent, phase: 'start' | 'move' | 'end', rect: CanvasOrigin) {
  const position = touchPosition(event, phase === 'end', rect)
  // 无坐标的取消仍需在画布外释放按下状态，不能伪造左上角触点。
  if (!position.valid && phase !== 'end') {
    return position
  }
  const { event: touch } = position
  const handler = chart.getZr().handler as unknown as EventHandler

  // zrender 在非 DOM 宿主上从 offsetX/Y 计算双指距离和缩放中心。
  const points = phase === 'end' ? event.touches : activeTouches(event)
  if (points && points.length > 1) {
    const touches = []
    for (let i = 0; i < points.length; i++) {
      const reuse = i === 0 && phase !== 'end'
      const offsetX = reuse ? position.x : localX(points[i], event, rect)
      const offsetY = reuse ? position.y : localY(points[i], event, rect)
      if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) {
        return position
      }
      touches.push({ offsetX, offsetY })
    }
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

const tapDistance = 10
const holdDelay = 300

/** 每帧只派发最新的位置，正常松手前补发末帧，取消或卸载时丢弃。 */
export function createTouchHandler(
  chart: EChartsType,
  canvas: Pick<EChartsCanvasLike, 'requestAnimationFrame' | 'cancelAnimationFrame'>,
  bounds: { value: CanvasOrigin },
  horizontalLock?: () => boolean | undefined,
) {
  let frame: number | undefined
  let pending: EChartsTouchEvent | undefined
  let tap: { x: number, y: number, time: number } | undefined
  let echo: typeof tap
  // 未判定方向时连悬停也暂缓，避免滚动页面时弹出提示框或启动漫游。
  let owner: 'pending' | 'scroll' | 'chart' = 'chart'
  let holdTimer: ReturnType<typeof setTimeout> | undefined
  let deferredDown: Record<string, unknown> | undefined
  let panning = false
  let leaveTimer: ReturnType<typeof setTimeout> | undefined
  let inside = false

  function cancelLeave() {
    if (leaveTimer !== undefined) {
      clearTimeout(leaveTimer)
      leaveTimer = undefined
    }
  }

  function cancelHold() {
    if (holdTimer !== undefined) {
      clearTimeout(holdTimer)
      holdTimer = undefined
    }
  }

  function claimChart() {
    cancelHold()
    cancelLeave()
    owner = 'chart'
    inside = true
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
      const { x, y, valid } = dispatchTouch(chart, event, 'move', bounds.value)
      if (valid && !chart.isDisposed() && activeTouches(event)?.length === 1) {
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
    cancelHold()
    if (owner === 'pending') {
      owner = 'scroll'
    }
    if (frame !== undefined) {
      canvas.cancelAnimationFrame(frame)
      frame = undefined
    }
    pending = undefined
    tap = undefined
    deferredDown = undefined
  }

  function clear() {
    echo = undefined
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
    echo = undefined
    cancelMove()
    stopPan()
    leave()
  }

  return {
    start(event: EChartsTouchEvent, longPressInspect = false) {
      stopPan()
      if (chart.isDisposed()) {
        return
      }
      cancelMove()
      const single = (activeTouches(event)?.length ?? 0) <= 1
      const lock = single && horizontalLock?.()
      const position = lock
        ? touchPosition(event, false, bounds.value)
        : dispatchTouch(chart, event, longPressInspect && single ? 'move' : 'start', bounds.value)
      if (!position.valid) {
        owner = 'scroll'
        return
      }
      if (single) {
        tap = { x: position.x, y: position.y, time: Date.now() }
        if (longPressInspect || lock) {
          deferredDown = position.event
        }
      }
      if (!lock) {
        claimChart()
        return
      }
      owner = 'pending'
      if (longPressInspect) {
        holdTimer = setTimeout(() => {
          if (!chart.isDisposed()) {
            claimChart()
            tap = undefined
            dispatchMouseEvent(chart, 'mousemove', position.event)
          }
        }, holdDelay)
      }
    },
    move(event: EChartsTouchEvent) {
      const points = activeTouches(event)
      if (!points?.length) {
        return false
      }
      if (points.length > 1) {
        stopPan()
        claimChart()
        tap = undefined
        deferredDown = undefined
      }
      else if (owner === 'scroll') {
        return false
      }
      else if (tap) {
        const dx = Math.abs(tap.x - localX(points[0], event, bounds.value))
        const dy = Math.abs(tap.y - localY(points[0], event, bounds.value))
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
          return false
        }
        if (dx >= tapDistance || dy >= tapDistance) {
          const deciding = owner === 'pending'
          if (deciding) {
            if (dy >= dx) {
              cancelMove()
              return false
            }
            claimChart()
          }
          if (deferredDown && (deciding || Date.now() - tap.time < holdDelay)) {
            panning = true
            dispatchMouseEvent(chart, 'mousedown', deferredDown)
            deferredDown = undefined
            if (chart.isDisposed()) {
              return false
            }
          }
          tap = undefined
        }
        else if (owner === 'pending') {
          return false
        }
      }
      pending = event
      if (frame !== undefined) {
        return false
      }
      frame = canvas.requestAnimationFrame(flush)
      return true
    },
    // Skyline、桌面端可能只发 tap。只消费一次同位置的触摸回声，不吞掉后续独立点击。
    tapOnly(detail: { x?: number, y?: number } | undefined, leaveDelay = 1500) {
      if (detail?.x == null || detail.y == null) {
        return
      }
      const x = detail.x - bounds.value.left
      const y = detail.y - bounds.value.top
      if (!Number.isFinite(x) || !Number.isFinite(y) || outside(x, y)) {
        return
      }
      if (echo && Date.now() - echo.time < 400 && Math.abs(x - echo.x) < tapDistance && Math.abs(y - echo.y) < tapDistance) {
        echo = undefined
        return
      }
      const points = [{ x, y }]
      this.start({ touches: points })
      this.end({ changedTouches: points }, false, leaveDelay, true)
    },
    end(event: EChartsTouchEvent, cancelled = false, leaveDelay = 1500, fromTap = false) {
      if (owner === 'scroll' || (owner === 'pending' && cancelled)) {
        cancelMove()
        return
      }
      cancelHold()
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
      const click = tap && Math.abs(tap.x - position.x) < tapDistance
        && Math.abs(tap.y - position.y) < tapDistance && Date.now() - tap.time < holdDelay
      tap = undefined
      deferredDown = undefined
      if (chart.isDisposed()) {
        return
      }
      if (owner === 'pending') {
        if (!click || event.touches?.length || outside(position.x, position.y)) {
          owner = 'scroll'
          return
        }
        claimChart()
        dispatchMouseEvent(chart, 'mousemove', position.event)
        if (chart.isDisposed()) {
          return
        }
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
        if (!fromTap) {
          echo = { x: position.x, y: position.y, time: Date.now() }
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
