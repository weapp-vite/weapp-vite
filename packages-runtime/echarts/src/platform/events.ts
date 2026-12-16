import type { EChartsType } from 'echarts'
import type { EChartsEvents, EChartsProps, EChartsTooltipEvent } from '../types'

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

/** 只绑定需要跨组件转发的事件，清理时不影响业务自行添加的监听器。 */
export function bindChartEvents(
  chart: EChartsType,
  events: EChartsProps['forwardEvents'],
  forward: (name: typeof chartEvents[number], payload: unknown) => void,
) {
  if (events?.length === 0) {
    return
  }
  const handlers = new Map<string, (payload: unknown) => void>()
  for (const name of chartEvents) {
    if (events && events !== 'all' && !events.includes(name)) {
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
  return Math.max(0, local ?? (client ?? origin) - origin)
}

export function dispatchTouch(chart: EChartsType, event: EChartsTouchEvent, phase: 'start' | 'move' | 'end', rect: { left: number, top: number }) {
  const first = phase === 'end'
    ? event.changedTouches?.[0] ?? event.touches?.[0]
    : event.touches?.[0] ?? event.changedTouches?.[0]
  const x = localOffset(first?.x, first?.clientX, rect.left)
  const y = localOffset(first?.y, first?.clientY, rect.top)
  const handler = chart.getZr().handler as unknown as EventHandler
  const touch = {
    zrX: x,
    zrY: y,
    zrDelta: event.wheelDelta ?? 0,
    preventDefault: event.preventDefault ?? (() => {}),
    stopPropagation: event.stopPropagation ?? (() => {}),
    stopImmediatePropagation: () => {},
  }

  // zrender 在非 DOM 宿主上从 offsetX/Y 计算双指距离和缩放中心。
  if (event.touches && event.touches.length > 1) {
    const touches = Array.from(event.touches, point => ({
      offsetX: localOffset(point.x, point.clientX, rect.left),
      offsetY: localOffset(point.y, point.clientY, rect.top),
    }))
    handler.processGesture?.({ ...touch, touches }, phase === 'move' ? 'change' : phase)
    return { x, y, event: touch }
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

  return { x, y, event: touch }
}

export function dispatchMouseEvent(chart: EChartsType, type: string, event: Record<string, unknown>): void {
  const handler = chart.getZr().handler as unknown as EventHandler
  handler.dispatch(type, event)
}
