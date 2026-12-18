import type { EChartsOption } from 'echarts'
import { init } from 'echarts'
import { expect, it } from 'vitest'
import { appendChartData, captureAppendedData, getAppendSeriesId, pruneAppendedData, resetAppendedData } from './appended'
import { applyChartTheme, prepareChartUpdate, resolveUpdateOptions, snapshotChartOption } from './update'

function create() {
  return init(null, undefined, { renderer: 'svg', ssr: true, width: 320, height: 160 })
}

it('keeps appended points through theme and repeated DPR rebuilds without mutating the prop or unrelated series', () => {
  const first = create()
  const second = create()
  const original = [[1, 2]]
  const option: EChartsOption = {
    animation: false,
    xAxis: { min: 0, max: 100 },
    yAxis: { min: 0, max: 100 },
    series: [{ id: 'points', type: 'scatter', data: original }, { id: 'other', type: 'line', data: [4] }],
  }
  try {
    first.setOption(option)
    for (let i = 2; i <= 64; i++) {
      appendChartData(first, { seriesIndex: 0, data: [[i, i + 1]] })
    }
    applyChartTheme(first, 'dark', option)
    const saved = snapshotChartOption(first, option)!
    const restore = captureAppendedData(first)
    first.dispose()
    second.setOption(saved)
    restore?.(second)
    expect(snapshotChartOption(second, option)).toHaveProperty('series.0.data.63', [64, 65])
    appendChartData(second, { seriesIndex: 0, data: [[65, 66]] })
    applyChartTheme(second, 'default', option)
    expect(second.getOption()).toHaveProperty('series.0.data.64', [65, 66])
    expect(second.getOption()).toHaveProperty('series.0.data.63', [64, 65])
    expect(second.getOption()).toHaveProperty('series.1.data', [4])
    expect(original).toEqual([[1, 2]])
    second.setOption(option, true)
    resetAppendedData(second)
    expect(snapshotChartOption(second, option)).toHaveProperty('series.0.data', original)
  }
  finally {
    if (!first.isDisposed()) {
      first.dispose()
    }
    second.dispose()
  }
})

it('keeps appended rows when the same source is reordered twice, but respects fresh values and explicit replacement', () => {
  const chart = create()
  const a = { type: 'scatter' as const, id: 'a', data: [[1, 2]] }
  const b = { type: 'scatter' as const, id: 'b', data: [[3, 4]] }
  function update(series: typeof a[], explicit = false) {
    const option = { series }
    const options = resolveUpdateOptions(option, explicit ? { replaceMerge: 'series' } : undefined)
    chart.setOption(prepareChartUpdate(chart, option, options), options)
    pruneAppendedData(chart)
  }
  try {
    chart.setOption({ animation: false, xAxis: {}, yAxis: {}, series: [a, b] })
    appendChartData(chart, { seriesIndex: 1, data: [[5, 6]] })
    update([{ ...b, data: [[3, 4]] }, a])
    expect(chart.getOption()).toHaveProperty('series.1.data', [[3, 4], [5, 6]])
    update([a, b])
    expect(chart.getOption()).toHaveProperty('series.1.data', [[3, 4], [5, 6]])
    update([{ ...b, data: [[7, 8]] }, a])
    expect(chart.getOption()).toHaveProperty('series.1.data', [[7, 8]])
    appendChartData(chart, { seriesIndex: 1, data: [[5, 6]] })
    update([{ ...b, data: [[7, 8]] }, a], true)
    expect(chart.getOption()).toHaveProperty('series.1.data', [[7, 8]])
    expect(b.data).toEqual([[3, 4]])
  }
  finally {
    chart.dispose()
  }
})

it('follows the appended series through reordered rebuilds and drops deleted identities', () => {
  const first = create()
  const next = create()
  const a = { id: 'a', type: 'scatter' as const, data: [[1, 1]] }
  const b = { id: 'b', type: 'scatter' as const, data: [[2, 2]] }
  const base = { animation: false, xAxis: {}, yAxis: {} }
  try {
    first.setOption({ ...base, series: [a, b] })
    appendChartData(first, { seriesIndex: 1, data: [[3, 3]] })
    const reordered = { ...base, series: [b, a] }
    next.setOption(snapshotChartOption(first, reordered)!)
    resetAppendedData(next, first)
    expect(getAppendSeriesId(next, 0)).toBe('b')
    const changed = { ...base, series: [b, { ...a, data: [[9, 9]] }] }
    expect(snapshotChartOption(next, changed)?.series).toMatchObject([
      { id: 'b', data: [[2, 2], [3, 3]] },
      { id: 'a', data: [[9, 9]] },
    ])
    applyChartTheme(next, 'dark', reordered)
    expect(snapshotChartOption(next, reordered)).toHaveProperty('series.0.data.1', [3, 3])
    next.setOption({ series: [a] }, { replaceMerge: 'series' })
    pruneAppendedData(next)
    next.setOption({ series: [b, a] }, { replaceMerge: 'series' })
    expect(snapshotChartOption(next, { series: [{ ...b, data: [[8, 8]] }] })).toHaveProperty('series.0.data', [[8, 8]])
  }
  finally {
    first.dispose()
    next.dispose()
  }
})

it('preserves packed line coordinates without mutating the caller batch', () => {
  const chart = create()
  try {
    const coords = new Float64Array([2, 0, 1, 3, 4])
    const option: EChartsOption = {
      animation: false,
      xAxis: { min: 0, max: 10 },
      yAxis: { min: 0, max: 10 },
      series: [{ type: 'lines', coordinateSystem: 'cartesian2d', dimensions: ['value'], data: coords }],
    }
    chart.setOption(option)
    const batch = { seriesIndex: 0, data: new Float64Array([2, 4, 5, 7, 8]) }
    appendChartData(chart, batch)
    expect(batch.data).toEqual(new Float64Array([2, 4, 5, 7, 8]))
    expect(snapshotChartOption(chart, option)).toHaveProperty('series.0.data', new Float64Array([...coords, ...batch.data]))
  }
  finally {
    chart.dispose()
  }
})

it('reconstructs consumed typed batches for manual and declarative charts and accepts subsequent appends', () => {
  const chart = create()
  const next = create()
  const option: EChartsOption = {
    animation: false,
    xAxis: { min: 0, max: 10 },
    yAxis: { min: 0, max: 10 },
    series: [{ type: 'scatter', dimensions: ['x', 'y'], data: new Float32Array([1, 2]) }],
  }
  try {
    chart.setOption(option)
    appendChartData(chart, { seriesIndex: 0, data: new Float32Array([3, 4, 5, 6]) })
    const expected = new Float32Array([1, 2, 3, 4, 5, 6])
    expect(snapshotChartOption(chart, option)).toHaveProperty('series.0.data', expected)
    const snapshot = snapshotChartOption(chart)!
    expect(snapshot).toHaveProperty('series.0.data', expected)
    next.setOption(snapshot)
    appendChartData(next, { seriesIndex: 0, data: new Float32Array([7, 8]) })
    expect(snapshotChartOption(next)).toHaveProperty('series.0.data', new Float32Array([...expected, 7, 8]))
  }
  finally {
    chart.dispose()
    next.dispose()
  }
})
