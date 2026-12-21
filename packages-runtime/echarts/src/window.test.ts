import type { EChartsOption } from 'echarts'
import { init } from 'echarts'
import { expect, it, vi } from 'vitest'
import { appendChartData, captureAppendedData, getAppendLayout, prepareAppendWindow } from './appended'
import { createCanvasAdapter } from './platform/canvas'
import { applyChartTheme, snapshotChartOption } from './update'

function create() {
  return init(null, undefined, { renderer: 'svg', ssr: true, width: 320, height: 160 })
}

const axes = { animation: false, xAxis: {}, yAxis: {} }

it('keeps only the target tail before ingestion, including oversized batches and unnamed series', () => {
  const chart = create()
  const initial = [[1, 2]]
  const option: EChartsOption = { ...axes, series: [{ type: 'line', data: [7] }, { type: 'scatter', data: initial }] }
  try {
    chart.setOption(option)
    const getOption = vi.spyOn(chart, 'getOption')
    const append = vi.spyOn(chart, 'appendData')
    const limits = { maxPoints: 2 }
    const batch = { seriesIndex: 1, data: [[2, 3], [3, 4], [4, 5]] }
    expect(getAppendLayout(chart, 1)).toEqual({ lines: false, stride: 1, typed: false })
    const plan = prepareAppendWindow(chart, batch, limits)
    expect(plan).toMatchObject({ count: 2, replace: true })
    appendChartData(chart, batch, limits, plan)
    appendChartData(chart, { seriesIndex: 1, data: [[5, 6]] }, limits)
    expect(getOption).not.toHaveBeenCalled()
    expect(append).not.toHaveBeenCalled()
    expect(snapshotChartOption(chart, option)?.series).toMatchObject([{ data: [7] }, { data: [[4, 5], [5, 6]] }])
    expect(batch.data).toEqual([[2, 3], [3, 4], [4, 5]])
    expect(initial).toEqual([[1, 2]])
  }
  finally {
    chart.dispose()
  }
})

it('retains timestamps on the inclusive boundary, intersects both limits and resumes after theme and DPR rebuilds', () => {
  const chart = create()
  const next = create()
  const option: EChartsOption = { ...axes, series: [{ id: 'a', type: 'scatter', data: [[0, 1], [5, 2]] }] }
  const limits = { maxAgeMs: 10, maxPoints: 3 }
  try {
    chart.setOption(option)
    appendChartData(chart, { seriesIndex: 0, data: [{ value: [15, 3], name: 'edge' }] }, limits)
    expect(chart.getOption()).toHaveProperty('series.0.data', [[5, 2], { value: [15, 3], name: 'edge' }])
    applyChartTheme(chart, 'dark', option)
    const saved = snapshotChartOption(chart, option)!
    const restore = captureAppendedData(chart)
    next.setOption(saved)
    restore?.(next)
    appendChartData(next, { seriesIndex: 0, data: [[15, 4], [15, 5]] }, limits)
    expect(snapshotChartOption(next, option)).toHaveProperty('series.0.data', [{ value: [15, 3], name: 'edge' }, [15, 4], [15, 5]])
    appendChartData(next, { seriesIndex: 0, data: [[16, 6]] }, limits)
    expect(snapshotChartOption(next, option)).toHaveProperty('series.0.data', [[15, 4], [15, 5], [16, 6]])
    appendChartData(next, { seriesIndex: 0, data: [[17, 7], [40, 8]] }, { maxAgeMs: 10 })
    expect(snapshotChartOption(next)).toHaveProperty('series.0.data', [[40, 8]])
  }
  finally {
    chart.dispose()
    next.dispose()
  }
})

it('keeps the model current across interleaved age evictions and native appends, painting only the final frame', () => {
  const fill = vi.fn()
  const context = { save() {}, restore() {}, setTransform() {}, clearRect() {}, beginPath() {}, arc() {}, moveTo() {}, closePath() {}, fill }
  const adapter = createCanvasAdapter({ id: 'window', width: 320, height: 160, context2D: context as unknown as CanvasRenderingContext2D })
  const chart = init(adapter as unknown as HTMLCanvasElement, undefined, { renderer: 'canvas', width: 320, height: 160, devicePixelRatio: 1 })
  try {
    chart.setOption({ animation: false, xAxis: { show: false }, yAxis: { show: false }, series: [{ type: 'scatter', clip: false, data: [[0, 1], [1, 2]] }] })
    fill.mockClear()
    const append = (time: number, value: number) => appendChartData(chart, { seriesIndex: 0, data: [[time, value]] }, { maxAgeMs: 5 })
    append(6, 3)
    append(6, 4)
    expect(chart.getOption()).toHaveProperty('series.0.data', [[1, 2], [6, 3], [6, 4]])
    append(8, 5)
    append(9, 6)
    expect(chart.getOption()).toHaveProperty('series.0.data', [[6, 3], [6, 4], [8, 5], [9, 6]])
    expect(fill).not.toHaveBeenCalled()
    chart.getZr().animation.update()
    expect(fill).toHaveBeenCalledTimes(4)
  }
  finally {
    chart.dispose()
  }
})

it('retains all samples on the inclusive boundary after a large timestamp jump', () => {
  const chart = create()
  try {
    const data = Array.from({ length: 128 }, (_, i) => [i, i])
    chart.setOption({ ...axes, series: [{ type: 'scatter', data }] })
    const limits = { maxAgeMs: 128 }
    appendChartData(chart, { seriesIndex: 0, data: [[127, 200], [128, 201]] }, limits)
    appendChartData(chart, { seriesIndex: 0, data: [[255, 202]] }, limits)
    expect(chart.getOption()).toHaveProperty('series.0.data', [[127, 127], [127, 200], [128, 201], [255, 202]])
  }
  finally {
    chart.dispose()
  }
})

it('counts typed rows by dimension, including consumed rows in a neighbouring series', () => {
  const chart = create()
  const option: EChartsOption = { ...axes, series: [
    { type: 'scatter', id: 'x', dimensions: ['time', 'y', 'z'], data: new Float64Array([1, 2, 3]) },
    { type: 'scatter', id: 'y', dimensions: ['a', 'b'], data: new Float32Array([4, 5]) },
  ] }
  const limits = { maxAgeMs: 10, maxPoints: 2 }
  try {
    chart.setOption(option)
    expect(getAppendLayout(chart, 0)).toEqual({ lines: false, stride: 3, typed: true })
    appendChartData(chart, { seriesIndex: 1, data: new Float32Array([6, 7]) })
    appendChartData(chart, { seriesIndex: 0, data: new Float64Array([2, 3, 4]) }, limits)
    expect(() => appendChartData(chart, { seriesIndex: 0, data: new Float64Array([3, 4]) }, limits)).toThrow(RangeError)
    appendChartData(chart, { seriesIndex: 0, data: new Float64Array([12, 4, 5]) }, limits)
    expect(snapshotChartOption(chart)).toHaveProperty('series.0.data', new Float64Array([2, 3, 4, 12, 4, 5]))
    applyChartTheme(chart, 'dark', option)
    appendChartData(chart, { seriesIndex: 0, data: new Float64Array([13, 5, 6, 14, 6, 7, 30, 7, 8]) }, limits)
    const snapshot = snapshotChartOption(chart, option)
    expect(snapshot).toHaveProperty('series.0.data', new Float64Array([30, 7, 8]))
    expect(snapshot).toHaveProperty('series.1.data', new Float32Array([4, 5, 6, 7]))
  }
  finally {
    chart.dispose()
  }
})

it('evicts whole compact lines, preserving all vertices and accepting further packed input after a theme change', () => {
  const chart = create()
  const option: EChartsOption = { ...axes, series: [{
    type: 'lines',
    coordinateSystem: 'cartesian2d',
    dimensions: ['value'],
    data: new Float64Array([2, 0, 0, 1, 1, 2, 2, 2, 3, 3]),
  }] }
  const limits = { maxPoints: 2 }
  try {
    chart.setOption(option)
    const batch = { seriesIndex: 0, data: new Float64Array([3, 4, 4, 5, 5, 6, 6]) }
    expect(getAppendLayout(chart, 0)).toEqual({ lines: true, stride: 1, typed: true })
    expect(() => appendChartData(chart, batch, { maxAgeMs: 1 })).toThrow(RangeError)
    appendChartData(chart, batch, limits)
    const middle = [[4, 4], [5, 5], [6, 6]]
    expect(snapshotChartOption(chart, option)).toHaveProperty('series.0.data', [[[2, 2], [3, 3]], middle])
    applyChartTheme(chart, 'dark', option)
    appendChartData(chart, { seriesIndex: 0, data: [2, 7, 7, 8, 8] }, limits)
    expect(snapshotChartOption(chart)).toHaveProperty('series.0.data', [middle, [[7, 7], [8, 8]]])
    appendChartData(chart, { seriesIndex: 0, data: [2, 9, 9, 10, 10, 2, 11, 11, 12, 12] }, { maxPoints: 1 })
    expect(snapshotChartOption(chart)).toHaveProperty('series.0.data', [[[11, 11], [12, 12]]])
  }
  finally {
    chart.dispose()
  }
})

it('rejects invalid bounds and out-of-order or non-finite times without partially appending', () => {
  const chart = create()
  try {
    chart.setOption({ ...axes, series: [{ type: 'scatter', data: [[10, 2]] }] })
    const sample = { seriesIndex: 0, data: [[20, 3]] }
    for (const limits of [{ maxPoints: 0 }, { maxPoints: 1.5 }, { maxAgeMs: -1 }, { maxAgeMs: Infinity }]) {
      expect(() => appendChartData(chart, sample, limits)).toThrow(RangeError)
    }
    const limits = { maxAgeMs: 5 }
    for (const data of [[[9, 2]], [[20, 3], [19, 4]], [[NaN, 3]]]) {
      expect(() => appendChartData(chart, { seriesIndex: 0, data }, limits)).toThrow(RangeError)
    }
    expect(chart.getOption()).toHaveProperty('series.0.data', [[10, 2]])
    appendChartData(chart, sample, limits)
    expect(chart.getOption()).toHaveProperty('series.0.data', [[20, 3]])
  }
  finally {
    chart.dispose()
  }
})
