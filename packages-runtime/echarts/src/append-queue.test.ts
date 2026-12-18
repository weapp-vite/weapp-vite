import type { EChartsAppendStats, EChartsType } from '../types'
import { init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { createAppendQueue, inspectAppendBatch } from './append-queue'
import { appendChartData, validatePackedLines } from './appended'

type Batch = Parameters<EChartsType['appendData']>[0]

function setup() {
  vi.useFakeTimers()
  const stats: EChartsAppendStats = { received: 0, consumed: 0, dropped: 0, pending: 0, maxWaitMs: 0 }
  const errors: unknown[] = []
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 200, height: 120 })
  chart.setOption({
    animation: false,
    xAxis: {},
    yAxis: {},
    series: [
      { type: 'scatter', dimensions: ['x', 'y'], data: new Float64Array([0, 1]) },
      { type: 'lines', coordinateSystem: 'cartesian2d', data: [] },
      { type: 'scatter', data: [] },
    ],
  })
  const queue = createAppendQueue({
    stats,
    onError(error) { errors.push(error) },
    inspect: batch => inspectAppendBatch(chart, batch, batch.seriesIndex === 1 ? undefined : { maxAgeMs: 20000 }),
  })
  function push(seriesIndex: number, data: unknown) {
    stats.received++
    queue.push({ seriesIndex, data }, 64, 'merge')
  }
  return { chart, stats, errors, queue, push }
}

afterEach(() => vi.useRealTimers())

it('slices ten thousand typed samples on row boundaries and resumes at the next unconsumed row', async () => {
  const { chart, stats, errors, queue, push } = setup()
  try {
    const input = Float64Array.from({ length: 20000 }, (_, index) => index)
    push(0, input)
    input.fill(-1)
    const seen: number[] = []
    const apply = ({ data }: Batch) => {
      expect(data).toBeInstanceOf(Float64Array)
      expect(data.length % 2).toBe(0)
      expect(data.length).toBeLessThanOrEqual(1024)
      seen.push(...data)
    }
    const done = queue.play(apply)
    expect(seen.length).toBeLessThan(20000)
    expect(stats.pending).toBe(1)
    queue.pause()
    const paused = seen.length
    vi.advanceTimersByTime(500)
    expect(seen).toHaveLength(paused)
    push(0, new Float64Array([20000, 20001]))
    queue.play(apply)
    vi.advanceTimersByTime(1000)
    await done
    expect(seen).toEqual(Array.from({ length: 20002 }, (_, i) => i))
    expect(stats).toMatchObject({ consumed: 2, dropped: 0, pending: 0 })
    expect(stats.maxWaitMs).toBeGreaterThanOrEqual(500)
    expect(errors).toEqual([])
  }
  finally {
    queue.clear()
    chart.dispose()
  }
})

it('isolates broken packed paths and incomplete typed rows from both neighbours', () => {
  const { chart, stats, errors, queue, push } = setup()
  try {
    push(1, [2, 0, 0, 1, 1])
    push(1, [3, 1, 1])
    push(1, [2, 2, 2, 3, 3])
    push(1, [[[4, 4], [5, 5]]])
    push(0, new Float64Array([1]))
    push(0, new Float64Array([2]))
    push(0, new Float64Array([3, 4]))
    push(2, [[0, 1]])
    push(2, [[2, 1], [1, 1]])
    push(2, [[4, 1]])
    push(2, new Float64Array([5, 6]))
    expect(queue.size).toBe(5)
    const accepted: unknown[] = []
    queue.play((batch) => {
      appendChartData(chart, batch, batch.seriesIndex === 1 ? { maxPoints: 5 } : { maxAgeMs: 20000 })
      accepted.push(batch.data)
    })
    vi.advanceTimersByTime(1000)
    expect(errors).toHaveLength(5)
    expect(accepted).toEqual([[2, 0, 0, 1, 1], [2, 2, 2, 3, 3], [[[4, 4], [5, 5]]], new Float64Array([3, 4]), [[0, 1]], [[4, 1]]])
    expect(stats).toMatchObject({ received: 11, consumed: 6, dropped: 5, pending: 0 })
  }
  finally {
    queue.clear()
    chart.dispose()
  }
})

it('never cuts a packed polyline or replays another series after selective cancellation', () => {
  const { chart, stats, queue, push, errors } = setup()
  try {
    const line = [600, ...Array.from({ length: 1200 }, (_, i) => i)]
    push(1, [...line, ...line, ...line, ...line, ...line, ...line])
    push(2, [[1, 2]])
    const paths: number[] = []
    queue.play(({ data }) => paths.push(validatePackedLines(data)))
    expect(paths).toEqual([1, 1, 1, 1])
    queue.clear(index => index === 2)
    vi.advanceTimersByTime(1000)
    expect(paths).toEqual([1, 1, 1, 1, 1, 1])
    expect(stats).toMatchObject({ pending: 0, dropped: 1, consumed: 1 })
    expect(errors).toEqual([])
  }
  finally {
    queue.clear()
    chart.dispose()
  }
})
