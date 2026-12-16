import type { EChartsType } from 'echarts'

export interface EChartsTouchEvent {
  touches?: ArrayLike<{ x?: number, y?: number, clientX?: number, clientY?: number }>
  changedTouches?: ArrayLike<{ x?: number, y?: number, clientX?: number, clientY?: number }>
  wheelDelta?: number
  preventDefault?: () => void
  stopPropagation?: () => void
}

interface EventHandler {
  dispatch: (type: string, event: Record<string, unknown>) => void
  processGesture?: (event: EChartsTouchEvent, phase: 'start' | 'change' | 'end') => void
}

export function dispatchTouch(chart: EChartsType, event: EChartsTouchEvent, phase: 'start' | 'move' | 'end', rect: { left: number, top: number }) {
  const first = phase === 'end'
    ? event.changedTouches?.[0] ?? event.touches?.[0]
    : event.touches?.[0] ?? event.changedTouches?.[0]
  const x = Math.max(0, first?.clientX === undefined ? first?.x ?? 0 : first.clientX - rect.left)
  const y = Math.max(0, first?.clientY === undefined ? first?.y ?? 0 : first.clientY - rect.top)
  const handler = chart.getZr().handler as unknown as EventHandler
  const touch = {
    zrX: x,
    zrY: y,
    zrDelta: event.wheelDelta ?? 0,
    preventDefault: event.preventDefault ?? (() => {}),
    stopPropagation: event.stopPropagation ?? (() => {}),
    stopImmediatePropagation: () => {},
  }

  if (phase === 'start') {
    handler.dispatch('mousedown', touch)
    handler.dispatch('mousemove', touch)
    handler.processGesture?.(event, 'start')
  }
  else if (phase === 'move') {
    handler.dispatch('mousemove', touch)
    handler.processGesture?.(event, 'change')
  }
  else {
    handler.dispatch('mouseup', touch)
    handler.processGesture?.(event, 'end')
  }

  return { x, y, event: touch }
}

export function dispatchMouseEvent(chart: EChartsType, type: string, event: Record<string, unknown>): void {
  const handler = chart.getZr().handler as unknown as EventHandler
  handler.dispatch(type, event)
}
