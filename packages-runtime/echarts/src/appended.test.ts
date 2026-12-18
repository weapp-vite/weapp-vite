import type { EChartsOption } from 'echarts'
import { init } from 'echarts'
import { expect, it } from 'vitest'
import { appendChartData, resetAppendedData } from './appended'
import { applyChartTheme, snapshotChartOption } from './update'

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
    second.setOption(saved)
    resetAppendedData(second, first)
    first.dispose()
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
