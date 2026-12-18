import type { EChartsPerformanceReport } from './diagnostics'
import { graphic, init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { createEChartsDiagnostics } from './diagnostics'
import { createCanvasBudget } from './platform/budget'
import { createCanvasAdapter } from './platform/canvas'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function create() {
  return init(null, undefined, { ssr: true, renderer: 'svg', width: 160, height: 100 })
}

it('distinguishes slow paints, frame gaps and idle time, without waking the renderer', () => {
  vi.useFakeTimers()
  const chart = create()
  const zr = chart.getZr()
  const wake = vi.spyOn(zr, 'wakeUp')
  const reports: EChartsPerformanceReport[] = []
  const monitor = createEChartsDiagnostics(chart, { onReport: value => reports.push(value) })
  try {
    for (const cost of [2, 8, 20]) {
      vi.advanceTimersByTime(cost === 20 ? 50 : 16)
      zr.trigger('rendered', { elapsedTime: cost })
    }
    vi.advanceTimersByTime(918)
    expect(reports[0]).toMatchObject({
      durationMs: 1000,
      frames: 3,
      fps: 3,
      frameP95Ms: 50,
      maxFrameGapMs: 50,
      averageRenderMs: 10,
      maxRenderMs: 20,
      slowRenders: 1,
      pixels: 0,
    })
    vi.advanceTimersByTime(1000)
    expect(reports[1]).toMatchObject({ frames: 0, fps: 0, averageRenderMs: null, frameP95Ms: null, slowRenders: 0 })
    expect(wake).not.toHaveBeenCalled()
  }
  finally {
    monitor.dispose()
    chart.dispose()
  }
})

it('bounds the percentile sample without discarding peak stalls and snapshots shared budgets', () => {
  vi.useFakeTimers()
  const chart = create()
  const pool = createCanvasBudget({ maxPixels: 1000000 })
  const reports: EChartsPerformanceReport[] = []
  const meter = createEChartsDiagnostics(chart, { onReport: report => reports.push(report), budget: pool.usage })
  try {
    pool.reserve('one', { width: 100, height: 80, ratio: 2, legacy: false })
    const emit = () => chart.getZr().trigger('rendered', { elapsedTime: 1 })
    emit()
    vi.advanceTimersByTime(100)
    emit()
    for (let i = 0; i < 300; i++) {
      vi.advanceTimersByTime(2)
      emit()
    }
    vi.advanceTimersByTime(300)
    pool.release('one')
    vi.advanceTimersByTime(1000)
    expect(reports[0]).toMatchObject({ frames: 302, frameP95Ms: 2, maxFrameGapMs: 100, budget: { activeCount: 1, usedPixels: 32000 } })
    expect(reports[1]?.budget).toEqual({ activeCount: 0, usedPixels: 0 })
  }
  finally {
    meter.dispose()
    chart.dispose()
  }
})

it('excludes time spent hidden and stops reporting after disposal of either owner', () => {
  vi.useFakeTimers()
  const chart = create()
  const onReport = vi.fn()
  expect(() => createEChartsDiagnostics(chart, { interval: 0, onReport })).toThrow(RangeError)
  expect(() => createEChartsDiagnostics(chart, { renderBudgetMs: Infinity, onReport })).toThrow(RangeError)
  const monitor = createEChartsDiagnostics(chart, { interval: 500, onReport })
  const second = createEChartsDiagnostics(chart, { interval: 500, onReport: vi.fn() })
  monitor.pause()
  vi.advanceTimersByTime(4000)
  expect(onReport).not.toHaveBeenCalled()
  monitor.resume()
  monitor.resume()
  chart.getZr().trigger('rendered', { elapsedTime: 7 })
  vi.advanceTimersByTime(500)
  expect(onReport).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ fps: 2, frames: 1, frameP95Ms: null }))
  second.dispose()
  second.resume()
  expect(vi.getTimerCount()).toBe(1)
  chart.dispose()
  vi.advanceTimersByTime(500)
  expect(vi.getTimerCount()).toBe(0)
  expect(onReport).toHaveBeenCalledTimes(1)
  expect(() => createEChartsDiagnostics(chart, { onReport })).toThrow('disposed')
})

it('reads the actual backing stores of a layered canvas instead of multiplying logical size by DPR twice', () => {
  vi.useFakeTimers()
  function canvas() {
    const context = new Proxy({} as CanvasRenderingContext2D, {
      get: (target, key) => Reflect.get(target, key) ?? vi.fn(),
    })
    return { width: 80, height: 40, getContext: () => context }
  }
  const node = canvas()
  const adapter = createCanvasAdapter({ id: 'meter', width: 80, height: 40, node })
  const chart = init(adapter as unknown as HTMLCanvasElement, undefined, { ssr: true, renderer: 'canvas', devicePixelRatio: 2, width: 80, height: 40 })
  const onReport = vi.fn()
  const meter = createEChartsDiagnostics(chart, { onReport })
  try {
    vi.stubGlobal('document', { createElement: canvas })
    const zr = chart.getZr()
    zr.add(new graphic.Rect({ shape: { width: 40, height: 40 } }))
    zr.flush()
    vi.advanceTimersByTime(1000)
    expect(onReport).toHaveBeenLastCalledWith(expect.objectContaining({ width: 160, height: 80, buffers: 1, pixels: 12800, estimatedBytes: 51200 }))
    zr.add(new graphic.Rect({ zlevel: 2, shape: { width: 20, height: 20 } }))
    zr.flush()
    vi.advanceTimersByTime(1000)
    expect(onReport).toHaveBeenLastCalledWith(expect.objectContaining({ buffers: 3, pixels: 38400, estimatedBytes: 153600 }))
  }
  finally {
    meter.dispose()
    chart.dispose()
  }
})
