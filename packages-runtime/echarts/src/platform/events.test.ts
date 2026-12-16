import type { EChartsType } from 'echarts'
import { describe, expect, it, vi } from 'vitest'
import { dispatchTouch } from './events'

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
