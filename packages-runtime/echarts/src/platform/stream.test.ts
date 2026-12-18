import type { EChartsStreamWindow } from './stream'
import { init } from 'echarts'
import { expect, it, vi } from 'vitest'
import { createEChartsStream } from './stream'

function setup(capacity: number, windowMs: number, columns?: number) {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 362, height: 275 })
  const zr = chart.getZr()
  const frames: { time: number, value: number, previous?: number, size: number, points: number[][] }[] = []
  function onFrame(view: EChartsStreamWindow) {
    const points: number[][] = []
    view.forEach((t, v) => points.push([t, v]), columns)
    frames.push({ time: view.time, value: view.value, previous: view.previousValue, size: view.size, points })
  }
  const stream = createEChartsStream(zr, { capacity, windowMs, onFrame })
  const frame = () => zr.animation.trigger('frame', 16)
  return { chart, frames, stream, frame }
}

it('keeps a bounded 1 kHz AED window through ten simulated minutes of intermittent frames', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 362, height: 275 })
  const zr = chart.getZr()
  let frames = 0
  let maxPoints = 0
  let oldest = 0
  let latest = 0
  let size = 0
  const stream = createEChartsStream(zr, {
    capacity: 4001,
    windowMs: 4000,
    onFrame(view) {
      frames++
      size = view.size
      let count = 0
      view.forEach((time) => {
        if (!count++) {
          oldest = time
        }
        latest = time
      }, 174)
      maxPoints = Math.max(maxPoints, count)
    },
  })
  try {
    for (let t = 0; t <= 600000; t++) {
      stream.push(t, t % 550 < 250 ? 55 : 0)
      if (t % 50 === 0 && t % 60000 >= 5000) {
        zr.animation.trigger('frame', 50)
      }
    }
    stream.flush()
    expect({ oldest, latest, size, frames }).toEqual({ oldest: 596000, latest: 600000, size: 4001, frames: 11001 })
    expect(maxPoints).toBeLessThanOrEqual(350)
    stream.push(600001, 1)
    stream.dispose()
    zr.animation.trigger('frame', 50)
    expect(latest).toBe(600000)
  }
  finally {
    stream.dispose()
    chart.dispose()
  }
})

it('coalesces a 1 kHz AED signal and retains narrow peaks and recoil in timestamp order', () => {
  const { chart, frames, stream, frame } = setup(4001, 4000, 174)
  try {
    for (let t = 0; t <= 5000; t++) {
      stream.push(t, t === 3701 ? 80 : t === 3702 ? 0 : 12)
      if (t % 20 === 0) {
        frame()
      }
    }
    frame()
    expect(frames).toHaveLength(251)
    const last = frames.at(-1)!
    expect(last).toMatchObject({ time: 5000, value: 12, previous: 12, size: 4001 })
    expect(last.points[0]).toEqual([1000, 12])
    expect(last.points.at(-1)).toEqual([5000, 12])
    expect(last.points).toContainEqual([3701, 80])
    expect(last.points).toContainEqual([3702, 0])
    expect(last.points.length).toBeLessThanOrEqual(350)
    expect(last.points.every(([time], i) => !i || time > last.points[i - 1]![0]!)).toBe(true)
  }
  finally {
    stream.dispose()
    chart.dispose()
  }
})

it('wraps, rejects stale or invalid samples, expires old points and cancels queued draws', () => {
  const { chart, frames, stream, frame } = setup(3, 10)
  try {
    for (let i = 1; i <= 5; i++) {
      stream.push(i, i * 2)
    }
    stream.flush()
    expect(frames[0]?.points).toEqual([[3, 6], [4, 8], [5, 10]])
    expect(stream.push(5, 0)).toBe(false)
    expect(stream.push(2, 4)).toBe(false)
    expect(stream.push(Infinity, 4)).toBe(false)
    expect(stream.push(6, Number.NaN)).toBe(false)
    frame()
    expect(frames).toHaveLength(1)
    stream.push(20, 14)
    frame()
    expect(frames[1]).toMatchObject({ previous: undefined, points: [[20, 14]] })
    stream.push(23, 80)
    stream.clear()
    frame()
    stream.push(0, 0)
    frame()
    expect(frames[2]?.points).toEqual([[0, 0]])
    stream.push(1, 55)
    stream.dispose()
    expect(stream.push(2, 50)).toBe(false)
    frame()
    expect(frames).toHaveLength(3)
  }
  finally {
    stream.dispose()
    chart.dispose()
  }
})

it('does not let one stream clear or dispose the pending frame of another', () => {
  const { chart, stream, frame } = setup(2, 5)
  const onFrame = vi.fn()
  const other = createEChartsStream(chart.getZr(), { capacity: 1, windowMs: 5, onFrame })
  try {
    other.push(0, 3)
    other.push(1, 4)
    stream.dispose()
    frame()
    expect(onFrame).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ size: 1, value: 4, previousValue: undefined }))
    expect(() => createEChartsStream(chart.getZr(), { capacity: 0, windowMs: 5, onFrame })).toThrow(RangeError)
    expect(() => createEChartsStream(chart.getZr(), { capacity: 3, windowMs: 0, onFrame })).toThrow(RangeError)
  }
  finally {
    other.dispose()
    chart.dispose()
  }
})
