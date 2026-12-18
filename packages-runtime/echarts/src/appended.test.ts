import type { EChartsOption } from 'echarts'
import { init } from 'echarts'
import { expect, it, vi } from 'vitest'
import { createAppendQueue } from './append-queue'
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

it('replays buffered batches in order without retaining mutable caller data or evicting on overflow', () => {
  const queue = createAppendQueue()
  const batch = { seriesIndex: 2, data: [{ value: [1, 2], itemStyle: { color: 'red' } }] }
  const coordinates = new Float32Array([0, 3, 4, 0])
  queue.push(batch, 2)
  queue.push({ seriesIndex: 0, data: coordinates.subarray(1, 3) }, 2)
  batch.seriesIndex = 0
  batch.data[0].value[1] = 99
  batch.data[0].itemStyle.color = 'green'
  batch.data.length = 0
  coordinates.fill(0)
  expect(() => queue.push({ seriesIndex: 1, data: [[5, 6]] }, 2)).toThrow(RangeError)

  const replayed: unknown[] = []
  queue.drain(params => replayed.push(params))
  queue.drain(params => replayed.push(params))
  expect(replayed).toEqual([
    { seriesIndex: 2, data: [{ value: [1, 2], itemStyle: { color: 'red' } }] },
    { seriesIndex: 0, data: new Float32Array([3, 4]) },
  ])
})

it('bounds aggregate nested elements, releases space on drain and cancels buffered data on clear', () => {
  const queue = createAppendQueue()
  const point = { seriesIndex: 0, data: [[1, 2]] }
  const large = { seriesIndex: 1, data: new Uint8Array(99998) }
  queue.push(large, 2)
  expect(() => queue.push(point, 2)).toThrow(RangeError)
  const replayed: number[] = []
  queue.drain(params => replayed.push(params.seriesIndex))
  queue.push(large, 2)
  queue.clear()
  expect(() => queue.push({ seriesIndex: 0, data: new Float32Array(100001) }, 2)).toThrow(RangeError)
  queue.push(point, 1)
  queue.drain(params => replayed.push(params.seriesIndex))
  expect(replayed).toEqual([1, 0])
})

it('resumes at the failing batch without duplicating earlier appends', () => {
  const queue = createAppendQueue()
  for (const seriesIndex of [0, 1, 2]) {
    queue.push({ seriesIndex, data: [[1, 2]] }, 3)
  }
  const replayed: number[] = []
  expect(() => queue.drain(({ seriesIndex }) => {
    if (seriesIndex === 1) {
      throw new Error('canvas unavailable')
    }
    replayed.push(seriesIndex)
  })).toThrow('canvas unavailable')
  queue.drain(params => replayed.push(params.seriesIndex))
  expect(replayed).toEqual([0, 1, 2])
})

it('bounds a replay frame by elapsed time and count, allowing suspension without overtaking', async () => {
  vi.useFakeTimers()
  const queue = createAppendQueue()
  try {
    const seen: number[] = []
    const push = (value: number) => queue.push({ seriesIndex: 0, data: [value] }, 20)
    for (let i = 0; i < 10; i++) {
      push(i)
    }
    const apply = ({ data }: { data: number[] }) => {
      seen.push(data[0]!)
      if (data[0] === 1) {
        vi.setSystemTime(Date.now() + 7)
      }
    }
    const done = queue.play(apply)
    expect(seen).toEqual([0, 1])
    queue.pause()
    vi.advanceTimersByTime(100)
    expect(queue.size).toBe(8)
    push(10)
    queue.play(apply)
    expect(seen).toEqual([0, 1, 2, 3, 4, 5])
    vi.advanceTimersByTime(16)
    await done
    expect(queue.size).toBe(1)
    vi.advanceTimersByTime(16)
    expect(seen).toEqual(Array.from({ length: 11 }, (_, i) => i))
    expect(vi.getTimerCount()).toBe(0)
    for (let i = 0; i < 10; i++) {
      push(i)
    }
    const cancelled = queue.play(apply)
    queue.clear()
    await cancelled
    expect(vi.getTimerCount()).toBe(0)
    expect(queue.size).toBe(0)
  }
  finally {
    queue.clear()
    vi.useRealTimers()
  }
})

it('retains the last background batch per series atomically when full', () => {
  const queue = createAppendQueue()
  const send = (seriesIndex: number, data: number[]) => queue.push({ seriesIndex, data }, 2, 'latest')
  send(0, [1])
  send(1, [2])
  send(0, [3])
  expect(() => send(0, Array.from({ length: 100000 }, (_, i) => i))).toThrow(RangeError)
  expect(() => send(2, [4])).toThrow(RangeError)
  const values: number[] = []
  queue.drain(({ data }) => values.push(...data))
  expect(values).toEqual([2, 3])
})

it('coalesces adjacent background batches without crossing a series or representation boundary', () => {
  const queue = createAppendQueue()
  const send = (seriesIndex: number, data: number[][] | Float32Array) => queue.push({ seriesIndex, data }, 3, 'merge')
  send(0, [[1, 2]])
  send(0, [[2, 3]])
  const typed = new Float32Array([4, 5])
  send(0, typed)
  send(0, typed)
  typed.fill(9)
  send(1, typed)
  const parts: unknown[] = []
  queue.drain(({ data }) => parts.push(data))
  expect(parts).toEqual([[[1, 2], [2, 3]], new Float32Array([4, 5, 4, 5]), typed])
})

it('replays multi-segment compact lines and rejects malformed coordinates before changing the chart', () => {
  const chart = create()
  const initial = new Float64Array([2, 0, 1, 3, 4])
  const packed = [2, 4, 5, 7, 8, 3, 1, 2, 3, 4, 5, 6]
  const option: EChartsOption = {
    animation: false,
    xAxis: {},
    yAxis: {},
    series: [{ type: 'lines', coordinateSystem: 'cartesian2d', dimensions: ['value'], data: initial }],
  }
  try {
    const queue = createAppendQueue()
    const data = new Float64Array(packed)
    queue.push({ seriesIndex: 0, data }, 1)
    data.fill(0)
    chart.setOption(option)
    for (const invalid of [[2, 0, 1], [1.5, 0, 1, 2, 3], [2, 1, 2, NaN, 3], [...packed, -1]]) {
      expect(() => appendChartData(chart, { seriesIndex: 0, data: invalid })).toThrow(RangeError)
    }
    queue.drain(params => appendChartData(chart, params))
    expect(snapshotChartOption(chart, option)).toHaveProperty('series.0.data', new Float64Array([...initial, ...packed]))
  }
  finally {
    chart.dispose()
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
