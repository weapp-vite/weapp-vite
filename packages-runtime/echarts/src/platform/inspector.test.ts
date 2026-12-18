import { env, graphic, init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { createTouchHandler, dispatchMouseEvent } from './events'
import { createEChartsInspector } from './inspector'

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
    function click(x: number) {
      for (const type of ['mousedown', 'mouseup', 'click']) {
        dispatchMouseEvent(chart, type, { zrX: x, zrY: 110 })
      }
    }
    click(60)
    click(160)
    vi.advanceTimersByTime(350)
    click(160)
    expect(zoom()).toMatchObject([{ startValue: 1, endValue: 4 }])
    click(162)
    expect(zoom()).toMatchObject([{ startValue: 0, endValue: 5 }])
    expect(chart.getOption()).toHaveProperty('legend.0.selected.A', false)
  }
  finally {
    inspector.dispose()
    chart.dispose()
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
