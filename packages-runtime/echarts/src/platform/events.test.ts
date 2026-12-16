import type { EChartsType } from 'echarts'
import { init } from 'echarts'
import { describe, expect, it, vi } from 'vitest'
import { dispatchTouch, tooltipEvent } from './events'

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
