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

type TouchTransform = (x: number, y: number) => { x: number, y: number }

interface TouchPosition {
  x: number
  y: number
  valid: boolean
  event: {
    zrX: number
    zrY: number
    zrDelta: number
    preventDefault: () => void
    stopPropagation: () => void
    stopImmediatePropagation: () => void
  }
}

function noop() {}

// 方向锁和轻点容差按屏幕距离判断；命中、越界和缩放都使用变换后的图表坐标。
function touchPosition(event: EChartsTouchEvent, end: boolean, rect: CanvasOrigin, transform?: TouchTransform): TouchPosition {
  const first = end ? event.changedTouches?.[0] ?? event.touches?.[0] : activeTouches(event)?.[0]
  const x = first ? localX(first, event, rect) : Number.NaN
  const y = first ? localY(first, event, rect) : Number.NaN
  const localValid = Number.isFinite(x) && Number.isFinite(y)
  const source = localValid && transform ? transform(x, y) : undefined
  const zrX = source ? source.x : x
  const zrY = source ? source.y : y
  const valid = source ? Number.isFinite(zrX) && Number.isFinite(zrY) : localValid
  const touch = {
    zrX: valid ? zrX : -1,
    zrY: valid ? zrY : -1,
    zrDelta: event.wheelDelta ?? 0,
    preventDefault: event.preventDefault?.bind(event) ?? noop,
    stopPropagation: event.stopPropagation?.bind(event) ?? noop,
    stopImmediatePropagation: noop,
  }
  return { x: valid ? x : -1, y: valid ? y : -1, event: touch, valid }
}

function dispatchPinch(chart: EChartsType, event: EChartsTouchEvent, phase: 'start' | 'change', rect: CanvasOrigin, transform?: TouchTransform) {
  const position = touchPosition(event, false, rect, transform)
  const points = activeTouches(event)
  const handler = chart.getZr().handler as unknown as EventHandler
  if (!position.valid || !points || !handler.processGesture) {
    return position
  }
  const touch = position.event
  // zrender 在非 DOM 宿主上从 offsetX/Y 计算双指距离和缩放中心。
  const touches = [{ offsetX: touch.zrX, offsetY: touch.zrY }]
  for (let i = 1; i < points.length; i++) {
    const x = localX(points[i], event, rect)
    const y = localY(points[i], event, rect)
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return position
    }
    const source = transform?.(x, y)
    if (source && (!Number.isFinite(source.x) || !Number.isFinite(source.y))) {
      return position
    }
    touches.push({ offsetX: source ? source.x : x, offsetY: source ? source.y : y })
  }
  handler.processGesture({ ...touch, touches }, phase)
  return position
}

export function dispatchTouch(chart: EChartsType, event: EChartsTouchEvent, phase: 'start' | 'move' | 'end', rect: CanvasOrigin) {
  if (phase !== 'end' && (activeTouches(event)?.length ?? 0) > 1) {
    return dispatchPinch(chart, event, phase === 'move' ? 'change' : phase, rect)
  }
  const position = touchPosition(event, phase === 'end', rect)
  // 无坐标的取消仍需在画布外释放按下状态，不能伪造左上角触点。
  if (!position.valid && phase !== 'end') {
    return position
  }
  const { event: touch } = position
  const handler = chart.getZr().handler as unknown as EventHandler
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

/**
 * 每帧只派发最新的位置，正常松手前补发末帧，取消或卸载时丢弃。
 * transform 将画布局部坐标映射到图表源坐标；onTouchClick 在触摸或 tap 合成点击前报告源坐标。
 */
export function createTouchHandler(
  chart: EChartsType,
  canvas: Pick<EChartsCanvasLike, 'requestAnimationFrame' | 'cancelAnimationFrame'>,
  bounds: { value: CanvasOrigin },
  horizontalLock?: () => boolean | undefined,
  transform?: TouchTransform,
  onTouchClick?: (x: number, y: number) => void,
) {
  let frame: number | undefined
  let pending: EChartsTouchEvent | undefined
  let tap: { x: number, y: number, time: number } | undefined
  let echo: typeof tap
  // 未判定方向时连悬停也暂缓，避免滚动页面时弹出提示框或启动漫游。
  let owner: 'idle' | 'pending' | 'scroll' | 'chart' | 'pinch' | 'remaining' = 'idle'
  let locked = false
  let holdTimer: ReturnType<typeof setTimeout> | undefined
  let deferredDown: Record<string, unknown> | undefined
  let pressed = false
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
    if (!event || chart.isDisposed()) {
      return
    }
    if (owner === 'pinch') {
      dispatchPinch(chart, event, 'change', bounds.value, transform)
      return
    }
    const position = touchPosition(event, false, bounds.value, transform)
    if (position.valid) {
      dispatchMouseEvent(chart, 'mousemove', position.event)
      if (!chart.isDisposed()) {
        if (outside(position.event.zrX, position.event.zrY)) {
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
    pressed = false
    owner = 'idle'
    cancelLeave()
    inside = false
  }

  function release() {
    if (pressed && !chart.isDisposed()) {
      pressed = false
      dispatchMouseEvent(chart, 'mouseup', { zrX: -1, zrY: -1 })
    }
    if (owner === 'pinch' && !chart.isDisposed()) {
      const handler = chart.getZr().handler as unknown as EventHandler
      handler.processGesture?.({ zrX: -1, zrY: -1, touches: [] }, 'end')
    }
  }

  function hide() {
    echo = undefined
    cancelMove()
    release()
    owner = 'idle'
    leave()
  }

  function startPinch(event: EChartsTouchEvent) {
    cancelMove()
    release()
    if (!chart.isDisposed()) {
      claimChart()
      owner = 'pinch'
      dispatchPinch(chart, event, 'start', bounds.value, transform)
    }
  }

  function scheduleLeave(delay: number) {
    if (inside && !chart.isDisposed() && delay >= 0) {
      cancelLeave()
      if (delay === 0) {
        leave()
      }
      else {
        leaveTimer = setTimeout(leave, delay)
      }
    }
  }

  function press(event: Record<string, unknown>) {
    pressed = true
    dispatchMouseEvent(chart, 'mousedown', event)
  }

  function finishTap(position: TouchPosition, down: Record<string, unknown> | undefined, fromTap: boolean) {
    if (down) {
      press(down)
      if (chart.isDisposed()) {
        return
      }
      pressed = false
      dispatchMouseEvent(chart, 'mouseup', position.event)
    }
    if (!chart.isDisposed()) {
      if (!fromTap) {
        echo = { x: position.x, y: position.y, time: Date.now() }
      }
      onTouchClick?.(position.event.zrX, position.event.zrY)
      dispatchMouseEvent(chart, 'click', position.event)
    }
  }

  return {
    start(event: EChartsTouchEvent, longPressInspect = false) {
      if (chart.isDisposed()) {
        return
      }
      if ((activeTouches(event)?.length ?? 0) > 1) {
        // 纵向滚动一旦交给父容器，追加手指也不能抢回本次手势。
        if (owner !== 'scroll') {
          locked = !!horizontalLock?.()
          startPinch(event)
        }
        return
      }
      cancelMove()
      release()
      const position = touchPosition(event, false, bounds.value, transform)
      if (!position.valid || chart.isDisposed()) {
        owner = 'idle'
        return
      }
      locked = !!horizontalLock?.()
      tap = { x: position.x, y: position.y, time: Date.now() }
      if (longPressInspect || locked) {
        deferredDown = position.event
      }
      if (!locked) {
        claimChart()
        if (!longPressInspect) {
          press(position.event)
        }
        if (!chart.isDisposed()) {
          dispatchMouseEvent(chart, 'mousemove', position.event)
        }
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
      if (!points?.length || owner === 'idle' || owner === 'scroll' || chart.isDisposed()) {
        return false
      }
      const multi = points.length > 1
      if (!multi && (owner === 'pinch' || owner === 'remaining')) {
        return false
      }
      if (!multi && tap) {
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
              owner = 'scroll'
              return false
            }
            claimChart()
          }
          if (deferredDown && (deciding || Date.now() - tap.time < holdDelay)) {
            press(deferredDown)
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
      if (locked) {
        event.preventDefault?.()
        event.stopPropagation?.()
      }
      if (multi && owner !== 'pinch') {
        // 部分宿主只在 move 中报告新增触点。合帧前记录双指起点，避免丢失首段缩放。
        startPinch(event)
        return true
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
      if (owner !== 'idle' || chart.isDisposed() || detail?.x == null || detail.y == null) {
        return
      }
      const position = touchPosition({ touches: [{ clientX: detail.x, clientY: detail.y }] }, false, bounds.value, transform)
      if (!position.valid || outside(position.event.zrX, position.event.zrY)) {
        return
      }
      if (echo && Date.now() - echo.time < 400 && Math.abs(position.x - echo.x) < tapDistance && Math.abs(position.y - echo.y) < tapDistance) {
        echo = undefined
        return
      }
      claimChart()
      dispatchMouseEvent(chart, 'mousemove', position.event)
      owner = 'idle'
      if (!chart.isDisposed()) {
        finishTap(position, position.event, true)
        scheduleLeave(leaveDelay)
      }
    },
    end(event: EChartsTouchEvent, cancelled = false, leaveDelay = 1500) {
      if (owner === 'idle') {
        return
      }
      if (cancelled) {
        hide()
        return
      }
      const remaining = event.touches?.length ?? 0
      if (owner === 'scroll') {
        if (!remaining) {
          owner = 'idle'
        }
        return
      }
      cancelHold()
      if (frame !== undefined) {
        canvas.cancelAnimationFrame(frame)
        flush()
      }
      if (chart.isDisposed()) {
        return
      }
      if (remaining > 1) {
        // 有手指离开后，新的触点对不能沿用上一对的距离。
        startPinch(event)
        return
      }
      if (remaining || owner === 'pinch' || owner === 'remaining' || (event.changedTouches?.length ?? 0) > 1) {
        cancelMove()
        release()
        // 单指残留时不恢复拖动、悬停或点击；最后一指离开才启动隐藏计时。
        owner = remaining ? 'remaining' : 'idle'
        if (!remaining) {
          const { zrX, zrY } = touchPosition(event, true, bounds.value, transform).event
          if (outside(zrX, zrY)) {
            leave()
          }
          else {
            scheduleLeave(leaveDelay)
          }
        }
        return
      }
      const position = touchPosition(event, true, bounds.value, transform)
      const down = deferredDown
      const click = tap && position.valid && Math.abs(tap.x - position.x) < tapDistance
        && Math.abs(tap.y - position.y) < tapDistance && Date.now() - tap.time < holdDelay
      tap = undefined
      deferredDown = undefined
      const wasPending = owner === 'pending'
      owner = 'idle'
      if (pressed) {
        pressed = false
        dispatchMouseEvent(chart, 'mouseup', position.event)
        if (chart.isDisposed()) {
          return
        }
      }
      if (outside(position.event.zrX, position.event.zrY)) {
        leave()
        return
      }
      if (wasPending) {
        if (!click) {
          return
        }
        cancelLeave()
        inside = true
        dispatchMouseEvent(chart, 'mousemove', position.event)
        if (chart.isDisposed()) {
          return
        }
      }
      if (click) {
        finishTap(position, down, false)
      }
      scheduleLeave(leaveDelay)
    },
    hide,
    cancelLeave,
    clear,
  }
}
