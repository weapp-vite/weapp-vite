import type { EChartsPerformanceReport } from './diagnostics'
import { graphic, init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { createEChartsDiagnostics, createEChartsDiagnosticsHistory } from './diagnostics'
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
      longFrames: 1,
      averageRenderMs: 10,
      maxRenderMs: 20,
      slowRenders: 1,
      pixels: 0,
    })
    vi.advanceTimersByTime(1000)
    expect(reports[1]).toMatchObject({ frames: 0, fps: 0, averageRenderMs: null, frameP95Ms: null, slowRenders: 0 })
    expect(reports[0]).not.toHaveProperty('append')
    expect(wake).not.toHaveBeenCalled()
  }
  finally {
    monitor.dispose()
    chart.dispose()
  }
})

it('attributes a gap to its ending frame across windows, excluding long idle and hidden intervals', () => {
  vi.useFakeTimers()
  const chart = create()
  const reports: EChartsPerformanceReport[] = []
  const meter = createEChartsDiagnostics(chart, {
    interval: 250,
    longFrameMs: 80,
    idleGapMs: 500,
    onReport: report => reports.push(report),
  })
  try {
    const emit = () => chart.getZr().trigger('rendered', { elapsedTime: 1 })
    vi.advanceTimersByTime(230)
    emit()
    vi.advanceTimersByTime(80)
    emit()
    vi.advanceTimersByTime(500)
    emit()
    vi.advanceTimersByTime(190)
    expect(reports[0]).toMatchObject({ longFrames: 0, frameP95Ms: null, maxFrameGapMs: null })
    expect(reports[1]).toMatchObject({ frames: 1, longFrames: 1, frameP95Ms: 80, maxFrameGapMs: 80, slowRenders: 0 })
    expect(reports[2]).toMatchObject({ frames: 0, longFrames: 0, maxFrameGapMs: null })
    expect(reports[3]).toMatchObject({ frames: 1, longFrames: 0, frameP95Ms: null, maxFrameGapMs: null })

    meter.pause()
    vi.advanceTimersByTime(100)
    meter.resume()
    emit()
    vi.advanceTimersByTime(60)
    emit()
    vi.advanceTimersByTime(190)
    expect(reports[4]).toMatchObject({ frames: 2, longFrames: 0, frameP95Ms: 60, maxFrameGapMs: 60 })
  }
  finally {
    meter.dispose()
    chart.dispose()
  }
})

it('measures append batch rates without counting preexisting or paused work, even when counters restart', () => {
  vi.useFakeTimers()
  const chart = create()
  const stats = { received: 10, consumed: 6, dropped: 3, pending: 1, maxWaitMs: 12, chart }
  const reports: EChartsPerformanceReport[] = []
  const meter = createEChartsDiagnostics(chart, {
    interval: 500,
    getAppendStats: () => stats,
    onReport: report => reports.push(report),
  })
  try {
    Object.assign(stats, { received: 15, consumed: 9, dropped: 4, pending: 2, maxWaitMs: 24 })
    vi.advanceTimersByTime(500)
    Object.assign(stats, { consumed: 11, pending: 0 })
    vi.advanceTimersByTime(500)
    meter.pause()
    stats.received += 100
    stats.consumed += 100
    vi.advanceTimersByTime(1000)
    meter.resume()
    stats.received++
    stats.dropped++
    vi.advanceTimersByTime(500)
    Object.assign(stats, { received: 10, consumed: 1, dropped: 7, pending: 2, maxWaitMs: 4 })
    vi.advanceTimersByTime(1000)
    expect(reports.map(report => report.append)).toEqual([
      { receivedPerSecond: 10, consumedPerSecond: 6, droppedPerSecond: 2, pending: 2, maxWaitMs: 24 },
      { receivedPerSecond: 0, consumedPerSecond: 4, droppedPerSecond: 0, pending: 0, maxWaitMs: 24 },
      { receivedPerSecond: 2, consumedPerSecond: 0, droppedPerSecond: 2, pending: 0, maxWaitMs: 24 },
      { receivedPerSecond: 20, consumedPerSecond: 2, droppedPerSecond: 14, pending: 2, maxWaitMs: 4 },
      { receivedPerSecond: 0, consumedPerSecond: 0, droppedPerSecond: 0, pending: 2, maxWaitMs: 4 },
    ])
  }
  finally {
    meter.dispose()
    chart.dispose()
  }
})

it('reports point throughput and window outcomes without treating a draining queue as a reset', () => {
  vi.useFakeTimers()
  const chart = create()
  const stats = {
    received: 5,
    consumed: 2,
    dropped: 1,
    pending: 2,
    maxWaitMs: 40,
    receivedPoints: 150,
    consumedPoints: 60,
    failedPoints: 5,
    cancelledPoints: 3,
    partial: 1,
    pendingBytes: 656,
    currentWaitMs: 30,
  }
  const history = createEChartsDiagnosticsHistory()
  const meter = createEChartsDiagnostics(chart, {
    interval: 500,
    getAppendStats: () => stats,
    onReport: history.onReport,
  })
  try {
    Object.assign(stats, {
      received: 7,
      consumed: 4,
      dropped: 2,
      pending: 1,
      receivedPoints: 180,
      consumedPoints: 117,
      failedPoints: 7,
      cancelledPoints: 6,
      partial: 2,
      pendingBytes: 400,
      currentWaitMs: 10,
    })
    vi.advanceTimersByTime(500)
    expect(history.snapshot().reports[0]?.append).toStrictEqual({
      receivedPerSecond: 4,
      consumedPerSecond: 4,
      droppedPerSecond: 2,
      receivedPointsPerSecond: 60,
      consumedPointsPerSecond: 114,
      partial: 1,
      failedPoints: 2,
      cancelledPoints: 3,
      pending: 1,
      pendingBytes: 400,
      currentWaitMs: 10,
      maxWaitMs: 40,
    })

    // 只有失败点数回退，也应重置所有累计计数的基线。
    Object.assign(stats, { receivedPoints: 200, consumedPoints: 142, failedPoints: 2 })
    vi.advanceTimersByTime(500)
    expect(history.snapshot().reports[1]?.append).toMatchObject({
      receivedPerSecond: 14,
      consumedPerSecond: 8,
      droppedPerSecond: 4,
      receivedPointsPerSecond: 400,
      consumedPointsPerSecond: 284,
      partial: 2,
      failedPoints: 2,
      cancelledPoints: 6,
    })

    meter.pause()
    stats.receivedPoints += 1000
    stats.consumedPoints += 990
    stats.cancelledPoints += 10
    meter.resume()
    vi.advanceTimersByTime(500)
    expect(history.snapshot().reports[2]?.append).toMatchObject({
      receivedPointsPerSecond: 0,
      consumedPointsPerSecond: 0,
      partial: 0,
      failedPoints: 0,
      cancelledPoints: 0,
    })
  }
  finally {
    meter.dispose()
    chart.dispose()
  }
})

it('exports bounded, isolated histories without chart data, custom fields or exception details', () => {
  vi.useFakeTimers()
  const chart = create()
  const history = createEChartsDiagnosticsHistory(2)
  const getOption = vi.spyOn(chart, 'getOption')
  const secret = 'private series data'
  history.recordError(new Error(secret))
  const meter = createEChartsDiagnostics(chart, {
    budget: { activeCount: 1, usedPixels: 20 },
    getAppendStats: () => ({
      received: 4,
      consumed: 2,
      dropped: 1,
      pending: 1,
      maxWaitMs: 12,
      receivedPoints: 40,
      consumedPoints: 20,
      failedPoints: 4,
      cancelledPoints: 6,
      partial: 1,
      pendingBytes: 80,
      currentWaitMs: 7,
      data: secret,
    }),
    onReport(report) {
      const budget = { ...report.budget!, toJSON: () => secret }
      const append = { ...report.append!, chart, toJSON: () => secret }
      const enriched = { ...report, budget, append, option: secret, toJSON: () => secret }
      history.onReport(enriched)
      budget.usedPixels = 300
      append.pending = 500
      append.pendingBytes = 5000
    },
  })
  try {
    vi.advanceTimersByTime(1000)
    const first = history.snapshot()
    expect(first.errors).toEqual([{ atMs: 0, kind: 'Error' }])
    expect(first.reports[0]).toMatchObject({ atMs: 1000, budget: { usedPixels: 20 } })
    expect(first.reports[0]?.append).toEqual({
      receivedPerSecond: 0,
      consumedPerSecond: 0,
      droppedPerSecond: 0,
      receivedPointsPerSecond: 0,
      consumedPointsPerSecond: 0,
      partial: 0,
      failedPoints: 0,
      cancelledPoints: 0,
      pending: 1,
      pendingBytes: 80,
      currentWaitMs: 7,
      maxWaitMs: 12,
    })
    expect(Object.isFrozen(first.reports[0]?.append)).toBe(true)
    const report = first.reports[0]!
    expect(() => history.onReport({ ...report, append: { ...report.append!, failedPoints: Infinity } })).toThrow(TypeError)
    expect(history.snapshot()).toEqual(first)
    history.recordError(Object.assign(new TypeError(secret), { name: secret, cause: chart }))
    vi.advanceTimersByTime(1000)
    history.recordError({ message: secret, stack: secret, chart })
    vi.advanceTimersByTime(1000)
    const saved = history.snapshot()
    expect(saved.errors).toEqual([{ atMs: 1000, kind: 'TypeError' }, { atMs: 2000, kind: 'unknown' }])
    expect(saved.reports.map(r => r.atMs)).toEqual([2000, 3000])
    expect(first.reports.map(r => r.atMs)).toEqual([1000])
    const json = history.exportJSON()
    expect(JSON.parse(json)).toEqual(saved)
    expect(json).not.toContain(secret)
    expect(getOption).not.toHaveBeenCalled()
    saved.reports.pop()
    saved.errors.pop()
    expect(history.exportJSON()).toBe(json)
  }
  finally {
    meter.dispose()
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
    expect(reports[0]).toMatchObject({ frames: 302, frameP95Ms: 2, maxFrameGapMs: 100, longFrames: 1, budget: { activeCount: 1, usedPixels: 32000 } })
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
  expect(() => createEChartsDiagnostics(chart, { longFrameMs: 0, onReport })).toThrow(RangeError)
  expect(() => createEChartsDiagnostics(chart, { longFrameMs: 100, idleGapMs: 100, onReport })).toThrow(RangeError)
  expect(() => createEChartsDiagnosticsHistory(1.5)).toThrow(RangeError)
  expect(() => createEChartsDiagnosticsHistory(Infinity)).toThrow(RangeError)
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
