import { graphic, init } from 'echarts'
import { expect, it, vi } from 'vitest'
import { layoutEChartsTooltip } from './events'
import { createEChartsOverlay, createEChartsTooltip } from './overlay'

function createChart() {
  return init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
}

it('keeps a single transparent window aligned with the native tooltip and only leaves on active close', () => {
  const chart = createChart()
  try {
    const tooltip = createEChartsTooltip(graphic.Rect, 10)
    const zr = chart.getZr()
    const out = vi.fn()
    zr.on('globalout', out)
    expect(tooltip.show(chart, { x: 0, y: 0 }, 100, 80)).toEqual({ left: 12, top: 6, width: 100, height: 80 })
    const [mask] = zr.storage.getDisplayList(true)
    expect(mask).toMatchObject({ silent: true, style: { blend: 'destination-out' }, shape: { x: 12, y: 6, width: 100, height: 80, r: 10 } })
    expect(tooltip.show(chart, { x: 320, y: 200 }, 140, 90)).toEqual({ left: 168, top: 104, width: 140, height: 90 })
    expect(zr.storage.getDisplayList(true)).toHaveLength(1)
    expect(zr.storage.getDisplayList()[0]).toBe(mask)
    expect(mask).toMatchObject({ shape: { x: 168, y: 104, width: 140, height: 90 } })
    tooltip.hide()
    expect(zr.storage.getDisplayList(true)).toHaveLength(0)
    expect(out).not.toHaveBeenCalled()
    tooltip.show(chart, {})
    tooltip.close()
    tooltip.close()
    expect(out).toHaveBeenCalledTimes(1)
    expect(zr.storage.getDisplayList(true)).toHaveLength(0)
  }
  finally {
    chart.dispose()
  }
})

it('moves a viewport popup across the canvas edge without shifting its rounded corners or removing other overlays', () => {
  const chart = createChart()
  try {
    const popup = createEChartsOverlay(graphic.Rect, 8)
    const tip = createEChartsOverlay(graphic.Rect)
    const storage = chart.getZr().storage
    tip.show(chart, layoutEChartsTooltip(chart, { x: 0, y: 0 }))
    const [tipMask] = storage.getDisplayList(true)
    const origin = { left: 20, top: 50 }
    const box = { left: 10, top: 110, width: 140, height: 100 }
    expect(popup.show(chart, box, origin)).toEqual({ left: -10, top: 60, width: 140, height: 100 })
    expect(storage.getDisplayList(true)).toContainEqual(expect.objectContaining({ shape: expect.objectContaining({ x: -10, y: 60, width: 140, height: 100, r: 8 }) }))
    expect(popup.show(chart, { ...box, top: 250 }, origin)).toBeUndefined()
    expect(storage.getDisplayList(true)).toHaveLength(1)
    expect(storage.getDisplayList()[0]).toBe(tipMask)
    tip.dispose()
    expect(storage.getDisplayList(true)).toHaveLength(0)
  }
  finally {
    chart.dispose()
  }
})

it('detaches from the original chart on replacement, clears stale layouts and ignores events after disposal', () => {
  const first = createChart()
  const next = createChart()
  try {
    const tip = createEChartsTooltip(graphic.Rect)
    tip.show(first, {})
    tip.show(next, {})
    expect(first.getZr().storage.getDisplayList(true)).toHaveLength(0)
    expect(next.getZr().storage.getDisplayList(true)).toHaveLength(1)
    expect(tip.show(next, {}, 0, 100)).toBeUndefined()
    expect(next.getZr().storage.getDisplayList(true)).toHaveLength(0)
    tip.show(first, {})
    first.dispose()
    expect(tip.show(first, {})).toBeUndefined()
    tip.show(next, {})
    tip.dispose()
    expect(tip.show(next, {})).toBeUndefined()
    expect(next.getZr().storage.getDisplayList(true)).toHaveLength(0)
  }
  finally {
    if (!first.isDisposed()) {
      first.dispose()
    }
    next.dispose()
  }
})
