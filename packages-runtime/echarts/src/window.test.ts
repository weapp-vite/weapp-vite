import type { EChartsOption } from 'echarts'
import { init } from 'echarts'
import { expect, it, vi } from 'vitest'
import { appendChartData, captureAppendedData, prepareAppendWindow } from './appended'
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

it('counts typed rows by dimension, including consumed rows in a neighbouring series', () => {
  const chart = create()
  const option: EChartsOption = { ...axes, series: [
    { type: 'scatter', id: 'x', dimensions: ['time', 'y', 'z'], data: new Float64Array([1, 2, 3]) },
    { type: 'scatter', id: 'y', dimensions: ['a', 'b'], data: new Float32Array([4, 5]) },
  ] }
  const limits = { maxAgeMs: 10, maxPoints: 2 }
  try {
    chart.setOption(option)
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
