import type { BarSeriesOption, EChartsOption, LinesSeriesOption, ScatterSeriesOption } from 'echarts'
import { init } from 'echarts'
import { describe, expect, it, vi } from 'vitest'
import { createCanvasLayerPlan, estimateCanvasLayers, guardChartAnimation } from './layers'

it('stops and reports only the failing ZRender instance, even if it wakes up again', () => {
  const create = () => init(null, undefined, { renderer: 'svg', ssr: true, width: 160, height: 100 })
  const first = create()
  const second = create()
  const animation = first.getZr().animation
  const other = second.getZr().animation
  const stop = vi.spyOn(animation, 'stop')
  const error = new Error('drawImage failed')
  const draw = vi.fn(() => {
    throw error
  })
  const render = vi.fn()
  const report = vi.fn()
  animation.on('frame', draw)
  other.on('frame', render)
  const controller = guardChartAnimation(first, report)
  try {
    animation.update(true)
    expect(draw).not.toHaveBeenCalled()
    animation.update()
    expect(stop).toHaveBeenCalledOnce()
    first.getZr().wakeUp()
    animation.update()
    expect(stop).toHaveBeenCalledTimes(2)
    expect(draw).toHaveBeenCalledOnce()
    expect(report).toHaveBeenCalledExactlyOnceWith(error)
    other.update()
    expect(render).toHaveBeenCalledOnce()
    controller.dispose()
    expect(() => animation.update()).toThrow(error)
  }
  finally {
    controller.dispose()
    first.dispose()
    second.dispose()
  }
})

it('drains the scheduled frame, ignores hidden wakeups and resumes one loop without advancing hidden time', () => {
  vi.useFakeTimers()
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 300, height: 160 })
  const zr = chart.getZr()
  const controller = guardChartAnimation(chart, (error) => {
    throw error
  })
  const frame = vi.fn()
  zr.animation.on('frame', frame)
  try {
    zr.wakeUp()
    vi.advanceTimersByTime(32)
    expect(frame).toHaveBeenCalledTimes(2)
    for (let cycle = 0; cycle < 3; cycle++) {
      frame.mockClear()
      controller.suspend()
      controller.resume()
      controller.suspend()
      zr.wakeUp()
      zr.refresh()
      vi.advanceTimersByTime(1000)
      expect(frame).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
      controller.resume()
      controller.resume()
      vi.advanceTimersByTime(64)
      expect(frame.mock.calls.map(([elapsed]) => elapsed)).toEqual([16, 16, 16])
      expect(vi.getTimerCount()).toBe(1)
    }
    controller.suspend()
    controller.resume()
    controller.dispose()
    vi.advanceTimersByTime(1000)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    controller.dispose()
    chart.dispose()
    vi.useRealTimers()
  }
})

it.each(['_startLoop', '_running', '_paused', 'pause', 'resume', 'start', 'stop'])('resumes one real animation loop without access to %s', (missing) => {
  vi.useFakeTimers()
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 300, height: 160 })
  const zr = chart.getZr()
  const clock = zr.animation
  const frame = vi.fn()
  clock.on('frame', frame)
  zr.wakeUp()
  // 仅对适配层隐藏能力，保留引擎自身运行所需的状态。
  zr.animation = new Proxy(clock, {
    get: (target, key) => key === missing ? undefined : Reflect.get(target, key),
  })
  const controller = guardChartAnimation(chart, (error) => {
    throw error
  })
  try {
    controller.suspend()
    vi.advanceTimersByTime(64)
    expect(frame).not.toHaveBeenCalled()
    controller.resume()
    vi.advanceTimersByTime(48)
    expect(frame).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(1)

    frame.mockClear()
    clock.pause()
    controller.suspend()
    controller.resume()
    vi.advanceTimersByTime(48)
    expect(frame).not.toHaveBeenCalled()
    clock.resume()
    vi.advanceTimersByTime(16)
    expect(frame).toHaveBeenCalledOnce()
  }
  finally {
    controller.dispose()
    zr.animation = clock
    chart.dispose()
    vi.useRealTimers()
  }
})

it('does not synthesize a redraw token or repaint when the painter cannot cancel progressive batches', () => {
  vi.useFakeTimers()
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 300, height: 160 })
  const zr = chart.getZr()
  const rendered = vi.fn()
  const controller = guardChartAnimation(chart, vi.fn())
  try {
    Reflect.set(zr.painter, '_needsManuallyCompositing', true)
    zr.flush()
    zr.on('rendered', rendered)
    zr.wakeUp()
    controller.suspend()
    controller.resume()
    vi.advanceTimersByTime(32)
    zr.flush()
    expect(rendered).not.toHaveBeenCalled()
    controller.dispose()
    expect('_redrawId' in zr.painter).toBe(false)
  }
  finally {
    controller.dispose()
    chart.dispose()
    vi.useRealTimers()
  }
})

it('keeps a 30 FPS budget on a 16 ms source clock without dropping to 21 FPS', () => {
  vi.useFakeTimers({ now: 0 })
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 300, height: 160 })
  const zr = chart.getZr()
  const frame = vi.fn()
  const controller = guardChartAnimation(chart, vi.fn())
  try {
    controller.setFrameInterval?.(1000 / 30)
    zr.animation.on('frame', frame)
    for (let i = 0; i < 63; i++) {
      vi.setSystemTime(i * 16)
      zr.animation.update()
    }
    expect(frame).toHaveBeenCalledTimes(30)
  }
  finally {
    controller.dispose()
    chart.dispose()
    vi.useRealTimers()
  }
})

it('limits only animated frames and leaves immediate draws and gestures responsive', () => {
  vi.useFakeTimers({ now: 0 })
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 300, height: 160 })
  const zr = chart.getZr()
  const frame = vi.fn()
  const wheel = vi.fn()
  const target = { x: 0 }
  const controller = guardChartAnimation(chart, (error) => {
    throw error
  })
  try {
    zr.animation.on('frame', frame)
    zr.on('mousewheel', wheel)
    zr.animation.animate(target, {}).when(100, { x: 100 }).start()
    controller.setFrameInterval?.(48)
    vi.advanceTimersByTime(32)
    expect(frame).toHaveBeenCalledOnce()
    expect(target.x).toBe(0)
    zr.trigger('mousewheel', { wheelDelta: 1 })
    expect(wheel).toHaveBeenCalledOnce()
    zr.refreshImmediately()
    expect(target.x).toBeCloseTo(16)
    vi.advanceTimersByTime(32)
    expect(frame).toHaveBeenCalledTimes(2)
    expect(target.x).toBeCloseTo(48)
    controller.setFrameInterval?.(0)
    vi.advanceTimersByTime(16)
    expect(frame).toHaveBeenCalledTimes(3)
    expect(target.x).toBeCloseTo(64)
  }
  finally {
    controller.dispose()
    chart.dispose()
    vi.useRealTimers()
  }
})

it('does not restart the clock when the engine is disposed before the resume frame', () => {
  vi.useFakeTimers()
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 300, height: 160 })
  const zr = chart.getZr()
  const controller = guardChartAnimation(chart, vi.fn())
  try {
    zr.wakeUp()
    controller.suspend()
    controller.resume()
    chart.dispose()
    vi.advanceTimersByTime(100)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    controller.dispose()
    vi.useRealTimers()
  }
})

it('keeps idle charts asleep and delivers a stream pushed during suspension on return', () => {
  vi.useFakeTimers()
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 300, height: 160 })
  const zr = chart.getZr()
  const controller = guardChartAnimation(chart, vi.fn())
  const frame = vi.fn()
  zr.animation.on('frame', frame)
  try {
    zr.animation.stop()
    controller.suspend()
    controller.resume()
    vi.advanceTimersByTime(100)
    expect(vi.getTimerCount()).toBe(0)
    expect(frame).not.toHaveBeenCalled()
    controller.suspend()
    zr.wakeUp()
    vi.advanceTimersByTime(500)
    expect(vi.getTimerCount()).toBe(0)
    controller.resume()
    vi.advanceTimersByTime(32)
    expect(frame).toHaveBeenCalledOnce()
  }
  finally {
    controller.dispose()
    chart.dispose()
    vi.useRealTimers()
  }
})

const trail: LinesSeriesOption = { type: 'lines', effect: { show: true } }
const scatter: ScatterSeriesOption = { type: 'scatter', progressive: 1, progressiveThreshold: 2, data: [[1, 1]] }

describe('single-canvas buffer estimates', () => {
  it('counts distinct zlevels, not drawing order, point contents or the largest level number', () => {
    expect(estimateCanvasLayers()).toBe(1)
    expect(estimateCanvasLayers({ series: [{ type: 'line', z: 5 }, { type: 'bar', z: 10 }] })).toBe(1)
    expect(estimateCanvasLayers({
      geo: { zlevel: -2 },
      title: { text: 'A', zlevel: 20 },
      series: [{ type: 'line', zlevel: 20 }, { type: 'bar', zlevel: 0 }],
    })).toBe(4)
  })

  it('includes nested graphic layers without walking ordinary dataset records', () => {
    expect(estimateCanvasLayers({
      graphic: { elements: [{ type: 'group', children: [{ type: 'rect', zlevel: 3 }] }] },
      dataset: { source: [{ zlevel: 10, cost: 1 }] },
    })).toBe(3)
  })

  it('reserves distinct levels across media and timeline overrides before internal switches', () => {
    expect(estimateCanvasLayers({
      baseOption: { series: { id: 'a', type: 'bar', data: [1] } },
      options: [{ series: { id: 'a', zlevel: 1 } }, { series: { id: 'a', zlevel: 2 } }],
      media: [{ option: { series: { id: 'a', zlevel: 2 } } }, { option: { series: { id: 'a', zlevel: 3 } } }],
    })).toBe(5)
  })

  it('shares a trail buffer only for consecutive lines with the same effect and level', () => {
    expect(estimateCanvasLayers({ series: { ...trail, effect: { show: true, trailLength: 0 } } })).toBe(1)
    expect(estimateCanvasLayers({ series: { ...trail, effect: { show: false, trailLength: 0.3 } } })).toBe(1)
    expect(estimateCanvasLayers({ series: [trail, { ...trail, effect: { show: true, trailLength: 0.2 } }] })).toBe(4)
    expect(estimateCanvasLayers({ series: [trail, { ...trail, effect: { show: true, trailLength: 0.5 } }] })).toBe(6)
    expect(estimateCanvasLayers({ series: [trail, scatter] })).toBe(5)
    expect(estimateCanvasLayers({ series: [scatter, trail] })).toBe(4)
  })

  it('accounts for incremental sublayers and the distinct scatter zlevel threshold', () => {
    const data = [[1, 1], [2, 2]]
    const atThreshold = { ...scatter, data }
    expect(estimateCanvasLayers({ series: scatter })).toBe(1)
    expect(estimateCanvasLayers({ series: [atThreshold, atThreshold] })).toBe(3)
    expect(estimateCanvasLayers({ series: { ...atThreshold, progressive: 0 } })).toBe(1)
    const above = { ...atThreshold, progressiveThreshold: 1 }
    expect(estimateCanvasLayers({ series: [above, above] })).toBe(4)
    expect(estimateCanvasLayers({ series: { ...above, progressive: 0 } })).toBe(3)
    const bar: BarSeriesOption = { type: 'bar', progressiveThreshold: 2, data: [1, 2] }
    expect(estimateCanvasLayers({ series: bar })).toBe(1)
    expect(estimateCanvasLayers({ title: { text: 'A' }, series: { ...bar, large: true } })).toBe(4)
  })
})

describe('canvas layer reservations', () => {
  it('charges the active keyed series rather than a reused array position', () => {
    const plan = createCanvasLayerPlan()
    plan.estimate({ series: [{ type: 'line', id: 'old' }, { ...scatter, id: 'live' }] })
    plan.commit()
    // 主画布、普通下层、散点渐进层和上方的折线层。
    expect(plan.estimateAppend({ seriesIndex: 0, data: [[3, 4]] }, 'live')).toBe(4)
  })

  it('does not charge old offscreen buffers after a release and a new initialization', () => {
    const plan = createCanvasLayerPlan()
    expect(plan.estimate({ series: [trail] })).toBeGreaterThan(1)
    plan.commit()
    plan.estimate({ series: [{ type: 'line', zlevel: 5 }] })
    plan.reset()
    plan.commit()
    expect(plan.estimate({ series: [{ type: 'bar', data: [12, 13] }] })).toBe(1)
  })

  it('keeps cached levels across partial updates, but discards rejected estimates and resets on replacement', () => {
    const plan = createCanvasLayerPlan()
    const option = (zlevel: number): EChartsOption => ({ series: { id: 'sales', type: 'bar', zlevel } })
    expect(plan.estimate(option(1))).toBe(3)
    plan.commit()
    expect(plan.estimate(option(2))).toBe(4)
    expect(plan.estimate(option(3))).toBe(4)
    plan.commit()
    expect(plan.estimate(option(1))).toBe(4)
    expect(plan.estimate(option(1), true)).toBe(3)
    plan.commit()
    expect(plan.estimate({ series: { id: 'sales', data: [1, 2] } })).toBe(3)
  })

  it('requires a fresh painter only when a replacement abandons cached offscreen buffers', () => {
    const plan = createCanvasLayerPlan()
    const first: EChartsOption = { series: { type: 'line', zlevel: 1 } }
    plan.estimate({ series: { type: 'line' } })
    plan.commit()
    expect(plan.estimate(first, true)).toBe(3)
    expect(plan.needsReset()).toBe(false)
    plan.commit()
    expect(plan.estimate(first, true)).toBe(3)
    expect(plan.needsReset()).toBe(false)
    expect(plan.estimate({ series: { type: 'line', zlevel: 2 } }, true)).toBe(3)
    expect(plan.needsReset()).toBe(true)
    plan.commit()
    expect(plan.needsReset()).toBe(false)
    plan.estimate(first)
    expect(plan.needsReset()).toBe(false)
    plan.estimate({ series: { type: 'line' } }, true)
    expect(plan.needsReset()).toBe(true)
  })

  it('merges partial series by id, and retains only data counts, not mutable input', () => {
    const plan = createCanvasLayerPlan()
    const data = [[1, 1]]
    const option: EChartsOption = { series: [{ id: 'normal', type: 'bar' }, { ...scatter, id: 'points', data }] }
    expect(plan.estimate(option)).toBe(1)
    plan.commit()
    data.push([2, 2])
    expect(plan.estimate({ title: { text: 'A' } })).toBe(1)
    expect(plan.estimate({ series: { id: 'points', data: [[1, 1], [2, 2]] } })).toBe(3)
    plan.commit()
    expect(plan.estimate({ series: { id: 'points', progressiveThreshold: 1 } })).toBe(4)
  })

  it('resets series defaults on a type change while keeping identity and already allocated buffers', () => {
    const plan = createCanvasLayerPlan()
    plan.estimate({ series: [{ id: 'base', type: 'pie' }, { ...trail, id: 'route', zlevel: 4 }] })
    plan.commit()
    expect(plan.estimate({ series: [{}, { type: 'scatter', progressiveThreshold: 2, data: [[1, 1]] }] })).toBe(4)
    plan.commit()
    // 按 id 追加到被替换的第二个系列；新系列默认使用底层，不能继承旧飞线的 zlevel。
    expect(plan.estimateAppend({ seriesIndex: 0, data: [[2, 2]] }, 'route')).toBe(5)
    plan.commit()
    // 切回飞线时，未启用的拖尾不能继承旧模型的 effect。
    expect(plan.estimate({ series: { id: 'route', type: 'lines', zlevel: 3 } })).toBe(6)
  })

  it('keeps both named and positional series in a mixed option', () => {
    const plan = createCanvasLayerPlan()
    expect(plan.estimate({ series: [{ id: 'a', type: 'pie', zlevel: 3 }, { ...scatter, zlevel: 5 }] })).toBe(4)
    plan.commit()
    expect(plan.estimateAppend({ seriesIndex: 1, data: [[2, 2]] })).toBe(5)
  })

  it('does not reserve progressive layers for rows evicted by an append window', () => {
    const plan = createCanvasLayerPlan()
    plan.estimate({ series: { ...scatter, progressiveThreshold: 3 } })
    plan.commit()
    const batch = { seriesIndex: 0, data: [[2, 2], [3, 3], [4, 4]] }
    expect(plan.estimateAppend(batch, undefined, { count: 2, replace: true })).toBe(1)
    plan.commit()
    expect(plan.estimateAppend(batch, undefined, { count: 2, replace: true })).toBe(1)
  })

  it('counts committed append batches once and does not reserve rejected data', () => {
    const plan = createCanvasLayerPlan()
    const batch = { seriesIndex: 0, data: [[2, 2]] }
    plan.estimate({ series: { ...scatter, progressiveThreshold: 3 } })
    plan.commit()
    expect(plan.estimateAppend(batch)).toBe(1)
    expect(plan.estimateAppend(batch)).toBe(1)
    plan.commit()
    expect(plan.estimateAppend(batch)).toBe(3)
    plan.commit()
    expect(plan.estimateAppend(batch)).toBe(3)
    plan.commit()
    expect(plan.estimate({ title: { text: 'A' } })).toBe(5)
  })
})
