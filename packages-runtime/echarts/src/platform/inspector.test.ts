import type { EChartsType } from 'echarts'
import { env, graphic, init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { createTouchHandler, dispatchMouseEvent } from './events'
import { createEChartsInspector, notifyEChartsInspector as notify } from './inspector'

function setup() {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 360, height: 220 })
  chart.setOption({
    animation: false,
    grid: { left: 30, right: 30, top: 20, bottom: 30 },
    legend: { selected: { A: false } },
    xAxis: { type: 'category', data: ['a', 'b', 'c', 'd', 'e', 'f'] },
    yAxis: { type: 'value' },
    tooltip: { trigger: 'axis', showContent: false, axisPointer: { type: 'cross' } },
    dataZoom: [{ type: 'inside', xAxisIndex: 0 }],
    series: [
      { type: 'line', name: 'A', data: [6, 5, 4, 3, 2, 1] },
      { type: 'bar', name: 'B', data: [1, 2, 3, 4, 5, 6] },
    ],
  })
  const playing = vi.fn()
  const inspector = createEChartsInspector(chart, graphic.Rect, { interval: 1000, onPlayingChange: playing })
  return { chart, inspector, playing }
}

function twoGrids() {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 360, height: 220 })
  const data = ['a', 'b', 'c', 'd', 'e', 'f']
  chart.setOption({
    animation: false,
    grid: [{ top: 10, height: 70, left: 40 }, { top: 130, height: 70, left: 100 }],
    xAxis: [
      { type: 'category', data },
      { type: 'category', data, gridIndex: 1, id: 'dates' },
      { type: 'category', data, gridIndex: 1 },
    ],
    yAxis: [{ type: 'value' }, { type: 'value', gridIndex: 1 }],
    tooltip: { trigger: 'axis', showContent: false },
    dataZoom: [
      { type: 'inside', xAxisIndex: 0, id: 'top', startValue: 0, endValue: 3 },
      { type: 'inside', yAxisIndex: 0 },
      { type: 'inside', xAxisIndex: 1, id: 'bottom', startValue: 1, endValue: 5 },
    ],
    series: [
      { type: 'line', data: [1, 2, 3, 4, 5, 6] },
      { type: 'line', xAxisId: 'dates', yAxisIndex: 1, data: [4, 5, 6, 3, 2, 1] },
      { type: 'bar', xAxisIndex: 2, yAxisIndex: 1, data: [5, 4, 3, 2, 1, 0] },
    ],
  })
  return chart
}

function tap(chart: EChartsType, zrX: number, zrY: number) {
  for (const type of ['mousedown', 'mouseup', 'click']) {
    dispatchMouseEvent(chart, type, { zrX, zrY })
  }
}

afterEach(() => {
  vi.useRealTimers()
})

it('cycles only the visible raw dates, stops on input and detaches when disposed', () => {
  vi.useFakeTimers()
  const { chart, inspector, playing } = setup()
  try {
    const indices: number[] = []
    chart.on('showtip', (event) => {
      if (event && typeof event === 'object' && 'dataIndex' in event && typeof event.dataIndex === 'number') {
        indices.push(event.dataIndex)
      }
    })
    chart.dispatchAction({ type: 'dataZoom', startValue: 3, endValue: 5 })
    inspector.play()
    inspector.play()
    vi.advanceTimersByTime(3100)
    expect(indices).toEqual([3, 4, 5, 3])
    expect(chart.getOption()).toHaveProperty('xAxis.0.axisPointer.status', 'show')
    expect(chart.getOption()).toHaveProperty('yAxis.0.axisPointer.status', 'show')
    dispatchMouseEvent(chart, 'mousemove', { zrX: 180, zrY: 110 })
    expect(playing).toHaveBeenLastCalledWith(false)
    const seen = indices.slice()
    vi.advanceTimersByTime(3000)
    expect(indices).toEqual(seen)
    inspector.play()
    inspector.dispose()
    const stopped = indices.slice()
    vi.advanceTimersByTime(3000)
    expect(indices).toEqual(stopped)
    expect(playing.mock.calls).toEqual([[true], [false], [true], [false]])
  }
  finally {
    inspector.dispose()
    chart.dispose()
  }
})

it('zooms a reversed range, ignores short and cancelled drags and resets only on a nearby double tap', () => {
  vi.useFakeTimers()
  const { chart, inspector } = setup()
  try {
    const at = (x: number) => ({ touches: [{ x, y: 110 }] })
    const release = (x: number) => ({ changedTouches: at(x).touches })
    const pos = (i: number) => chart.convertToPixel({ xAxisIndex: 0 }, i)
    const first = pos(1)
    const last = pos(4)
    expect(inspector.begin(at(-1))).toBe(false)
    inspector.begin(at(first))
    expect(inspector.end(release(first + 4))).toBe(false)
    inspector.begin(at(first))
    inspector.move({ touches: [{ x: first }, { x: last }] })
    expect(inspector.end(release(last))).toBe(false)
    inspector.begin(at(last))
    inspector.move(at(first))
    expect(inspector.end(release(first))).toBe(true)
    const zoom = () => chart.getOption().dataZoom
    expect(zoom()).toMatchObject([{ startValue: 1, endValue: 4 }])
    tap(chart, 60, 110)
    tap(chart, 160, 110)
    vi.advanceTimersByTime(350)
    tap(chart, 160, 110)
    expect(zoom()).toMatchObject([{ startValue: 1, endValue: 4 }])
    tap(chart, 162, 110)
    expect(zoom()).toMatchObject([{ startValue: 0, endValue: 5 }])
    expect(chart.getOption()).toHaveProperty('legend.0.selected.A', false)
  }
  finally {
    inspector.dispose()
    chart.dispose()
  }
})

it('inspects only the selected axis and ignores pointer and zoom events on a different grid', () => {
  vi.useFakeTimers()
  const chart = twoGrids()
  const inspector = createEChartsInspector(chart, graphic.Rect, { xAxisIndex: 1, dataZoomIndex: 2, interval: 1000 })
  try {
    const tips = vi.fn()
    const pointers = vi.fn()
    chart.on('showtip', tips)
    chart.on('updateaxispointer', pointers)
    inspector.play()
    expect(pointers).toHaveBeenLastCalledWith(expect.objectContaining({ axesInfo: [expect.objectContaining({ axisDim: 'x', axisIndex: 1 })] }))
    expect(tips).toHaveBeenLastCalledWith(expect.objectContaining({ seriesIndex: 1, dataIndex: 1 }))
    tap(chart, 180, 40)
    tap(chart, 180, 40)
    expect(chart.getOption().dataZoom).toMatchObject([{ endValue: 3 }, {}, { startValue: 1 }])
    chart.dispatchAction({ type: 'dataZoom', batch: [{ dataZoomId: 'top', startValue: 1, endValue: 3 }] })
    expect(inspector.begin({ touches: [{ x: 180, y: 40 }] })).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(tips).toHaveBeenLastCalledWith(expect.objectContaining({ seriesIndex: 1, dataIndex: 2 }))
    const position = (i: number) => ({ x: chart.convertToPixel({ xAxisIndex: 1 }, i), y: 150 })
    expect(inspector.begin({ touches: [position(2)] })).toBe(true)
    expect(inspector.end({ changedTouches: [position(4)] })).toBe(true)
    expect(chart.getOption().dataZoom).toMatchObject([{ startValue: 1, endValue: 3 }, {}, { startValue: 2, endValue: 4 }])
    tap(chart, 180, 150)
    tap(chart, 180, 150)
    expect(chart.getOption().dataZoom).toMatchObject([{ startValue: 1, endValue: 3 }, {}, { startValue: 0, endValue: 5 }])
  }
  finally {
    inspector.dispose()
    chart.dispose()
  }
})

it('resolves zoom by grid and refuses unrelated or cross-axis zoom targets', () => {
  const chart = twoGrids()
  const bottom = createEChartsInspector(chart, graphic.Rect, { gridIndex: 1 })
  const mismatch = createEChartsInspector(chart, graphic.Rect, { xAxisIndex: 1, dataZoomIndex: 0 })
  try {
    mismatch.reset()
    expect(chart.getOption().dataZoom).toMatchObject([{ endValue: 3 }, {}, { startValue: 1 }])
    bottom.reset()
    expect(chart.getOption().dataZoom).toMatchObject([{ endValue: 3 }, {}, { startValue: 0 }])
    chart.setOption({ dataZoom: [{ id: 'shared', type: 'inside', xAxisIndex: [0, 1], startValue: 2, endValue: 4 }] })
    const ranges = chart.getOption().dataZoom
    expect(bottom.begin({ touches: [{ x: 180, y: 150 }] })).toBe(false)
    bottom.reset()
    expect(chart.getOption().dataZoom).toEqual(ranges)
  }
  finally {
    mismatch.dispose()
    bottom.dispose()
    chart.dispose()
  }
})

it('suspends and disposes across module copies without reviving stopped inspectors or stale selections', async () => {
  // 静态导入会复用工厂模块；重新加载以模拟组件源码和应用分包各自打包的副本。
  vi.resetModules()
  const { notifyEChartsInspector } = await import('./inspector')
  // 只统计轮播定时器，避免混入 ZRender 自己的逐帧调度。
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const { chart, inspector, playing } = setup()
  try {
    const tips = vi.fn()
    chart.on('showtip', tips)
    inspector.play()
    notifyEChartsInspector(chart, false)
    expect(playing).toHaveBeenLastCalledWith(false)
    vi.advanceTimersByTime(3100)
    expect(tips).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
    notifyEChartsInspector(chart, true)
    notifyEChartsInspector(chart, true)
    expect(tips).toHaveBeenLastCalledWith(expect.objectContaining({ dataIndex: 1 }))
    notifyEChartsInspector(chart, false)
    inspector.stop()
    notifyEChartsInspector(chart, true)
    vi.advanceTimersByTime(3100)
    expect(tips).toHaveBeenCalledTimes(2)
    expect(inspector.begin({ touches: [{ x: 90, y: 110 }] })).toBe(true)
    notifyEChartsInspector(chart, false)
    notifyEChartsInspector(chart, true)
    expect(inspector.end({ changedTouches: [{ x: 270, y: 110 }] })).toBe(false)
    inspector.play()
    notifyEChartsInspector(chart, 'dispose')
    inspector.play()
    expect(playing.mock.calls).toEqual([[true], [false], [true], [false], [true], [false]])
    vi.advanceTimersByTime(3100)
    expect(vi.getTimerCount()).toBe(0)
    expect(tips).toHaveBeenCalledTimes(3)
  }
  finally {
    chart.dispose()
  }
})

it('remembers visibility before binding and isolates multiple controllers by chart and zoom axis', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const chart = twoGrids()
  const other = setup()
  try {
    notify(chart, false)
    const topPlaying = vi.fn()
    const bottomPlaying = vi.fn()
    const top = createEChartsInspector(chart, graphic.Rect, { onPlayingChange: topPlaying })
    const bottom = createEChartsInspector(chart, graphic.Rect, { gridIndex: 1, onPlayingChange: bottomPlaying })
    top.play()
    bottom.play()
    other.inspector.play()
    expect(vi.getTimerCount()).toBe(1)
    notify(chart, true)
    expect(vi.getTimerCount()).toBe(3)
    chart.dispatchAction({ type: 'dataZoom', batch: [{ dataZoomId: 'bottom', startValue: 2, endValue: 4 }] })
    expect(bottomPlaying.mock.calls).toEqual([[true], [false]])
    expect(topPlaying.mock.calls).toEqual([[true]])
    bottom.play()
    notify(chart, 'dispose')
    expect(vi.getTimerCount()).toBe(1)
    expect(topPlaying).toHaveBeenLastCalledWith(false)
    expect(bottomPlaying).toHaveBeenLastCalledWith(false)
    expect(other.playing.mock.calls).toEqual([[true]])
  }
  finally {
    notify(chart, 'dispose')
    notify(other.chart, 'dispose')
    chart.dispose()
    other.chart.dispose()
  }
})

it('shows both crosshair axes during a long press without panning the selected window', () => {
  vi.useFakeTimers()
  // Node 默认跳过轴指示器的全局事件注册；在此用例启用与小程序相同的事件路径。
  const node = env.node
  env.node = false
  const { chart, inspector } = setup()
  const touch = createTouchHandler(chart, {
    requestAnimationFrame: fn => setTimeout(fn, 16, 0) as unknown as number,
    cancelAnimationFrame: id => clearTimeout(id),
  }, { value: { left: 0, top: 0 } }, () => true)
  try {
    chart.dispatchAction({ type: 'dataZoom', startValue: 2, endValue: 4 })
    touch.start({ touches: [{ x: 100, y: 90 }] }, true)
    vi.advanceTimersByTime(320)
    touch.move({ touches: [{ x: 250, y: 150 }] })
    vi.advanceTimersByTime(20)
    expect(chart.getOption()).toMatchObject({
      xAxis: [{ axisPointer: { status: 'show' } }],
      yAxis: [{ axisPointer: { status: 'show' } }],
      dataZoom: [{ startValue: 2, endValue: 4 }],
    })
    touch.hide()
    expect(chart.getOption()).toHaveProperty('yAxis.0.axisPointer.status', 'hide')
  }
  finally {
    touch.clear()
    inspector.dispose()
    chart.dispose()
    env.node = node
  }
})
