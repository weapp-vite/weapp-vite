import type { EChartsType } from 'echarts'
import { init } from 'echarts'
import { describe, expect, it, vi } from 'vitest'
import { bindChartEvents, dispatchTouch, tooltipEvent } from './events'

it('filters chart and zrender events without removing independent listeners or disabling zoom', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    chart.setOption({ animation: false, xAxis: { type: 'category' }, yAxis: {}, dataZoom: [{ type: 'inside' }], series: [{ type: 'line', data: [1, 2, 3] }] })
    const forward = vi.fn()
    const listener = vi.fn()
    chart.on('datazoom', listener)
    const unbind = bindChartEvents(chart, ['datazoom', 'datazoom', 'zr:mousewheel'], forward)
    chart.dispatchAction({ type: 'dataZoom', start: 50, end: 100 })
    expect(forward).toHaveBeenCalledExactlyOnceWith('datazoom', expect.objectContaining({ start: 50 }))
    chart.getZr().trigger('mousewheel', { wheelDelta: 1 })
    expect(forward).toHaveBeenLastCalledWith('zr:mousewheel', expect.objectContaining({ wheelDelta: 1 }))
    unbind?.()
    forward.mockClear()
    bindChartEvents(chart, [], forward)
    chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
    chart.getZr().trigger('mousewheel', { wheelDelta: 1 })
    expect(forward).not.toHaveBeenCalled()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(chart.getOption().dataZoom).toMatchObject([{ start: 0 }])
    const all = bindChartEvents(chart, undefined, forward)
    chart.dispatchAction({ type: 'dataZoom', start: 50, end: 100 })
    expect(forward).toHaveBeenCalledWith('datazoom', expect.objectContaining({ start: 50 }))
    all?.()
  }
  finally {
    chart.dispose()
  }
})

it('keeps the original tooltip index after zoom without forwarding internal chart data', () => {
  const payload = {
    dataIndex: 4,
    dataIndexInside: 0,
    seriesIndex: 0,
    x: 0,
    y: 37.5,
    dataByCoordSys: [{ axis: 'x' }],
    position: () => [0, 0],
  }
  expect(tooltipEvent(payload)).toEqual({ dataIndex: 4, dataIndexInside: 0, seriesIndex: 0, x: 0, y: 37.5 })
  expect(tooltipEvent({ x: 0, y: Number.NaN })).toEqual({ x: 0 })
})

describe('ECharts touch coordinates', () => {
  it.each([
    { remaining: [] },
    { remaining: [{ x: 90, y: 100 }] },
  ])('uses the released finger for touchend with active touches $remaining', ({ remaining }) => {
    const dispatch = vi.fn()
    const chart = { getZr: () => ({ handler: { dispatch } }) } as unknown as EChartsType
    const position = dispatchTouch(chart, {
      touches: remaining,
      changedTouches: [{ clientX: 52, clientY: 78 }],
    }, 'end', { left: 40, top: 60 })

    expect(position).toMatchObject({ x: 12, y: 18 })
    expect(dispatch).toHaveBeenCalledWith('mouseup', expect.objectContaining({ zrX: 12, zrY: 18 }))
  })

  it('delivers pinch distance and local center to zrender without a DOM', () => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const pinch = vi.fn()
      chart.getZr().on('pinch', pinch)
      const bounds = { left: 40, top: 60 }
      dispatchTouch(chart, { touches: [{ x: 40, y: 50 }, { x: 80, y: 50 }] }, 'start', bounds)
      dispatchTouch(chart, { touches: [{ clientX: 60, clientY: 110 }, { clientX: 140, clientY: 110 }] }, 'move', bounds)
      expect(pinch).toHaveBeenLastCalledWith(expect.objectContaining({ pinchX: 60, pinchY: 50, pinchScale: 2 }))
    }
    finally {
      chart.dispose()
    }
  })

  it('keeps local touch coordinates and translates client coordinates', () => {
    const dispatch = vi.fn()
    const chart = {
      getZr: () => ({ handler: { dispatch } }),
    } as unknown as EChartsType

    const localPosition = dispatchTouch(chart, {
      touches: [{ x: 12, y: 18 }],
    }, 'start', { left: 40, top: 60 })
    const clientPosition = dispatchTouch(chart, {
      touches: [{ clientX: 52, clientY: 78 }],
    }, 'start', { left: 40, top: 60 })

    expect(localPosition).toMatchObject({ x: 12, y: 18 })
    expect(clientPosition).toMatchObject({ x: 12, y: 18 })
  })
})
