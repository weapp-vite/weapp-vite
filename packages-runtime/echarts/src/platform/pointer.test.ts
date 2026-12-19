import { init } from 'echarts'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { createTouchHandler } from './events'
import { createPointerHandler } from './pointer'

function setup(transform?: (x: number, y: number) => { x: number, y: number }) {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const bounds = { value: { left: 15, top: -40 } }
  let report: (x: number, y: number) => void
  const touch = createTouchHandler(chart, {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
  }, bounds, undefined, transform, (x, y) => report(x, y))
  const pointer = createPointerHandler(chart, bounds, touch, transform)
  report = pointer.touchClick
  onTestFinished(() => {
    touch.clear()
    chart.dispose()
  })
  return { bounds, chart, pointer, touch }
}

describe('desktop chart pointers', () => {
  it('keeps local zeros and converts detail, viewport and scrolled page coordinates per axis', () => {
    const { bounds, chart, pointer } = setup()
    const positions: number[][] = []
    chart.getZr().on('mousemove', ({ offsetX, offsetY }) => {
      positions.push([offsetX, offsetY])
    })
    pointer.dispatch('mousemove', { detail: { x: 32, y: 5 } })
    pointer.dispatch('mousemove', { x: 0, y: 14 })
    pointer.dispatch('mousemove', { offsetX: 0, clientX: 122, detail: { localY: 7, clientY: 88 } })
    pointer.dispatch('mousemove', {
      clientX: 19,
      clientY: Number.NaN,
      detail: { pageX: 99, pageY: 280 },
      target: { offsetTop: 30 },
      currentTarget: { offsetTop: 250 },
    })
    bounds.value = { left: 24, top: 12 }
    pointer.dispatch('mousemove', { clientX: 21, clientY: 30 })
    pointer.dispatch('mousemove', { detail: { clientX: 27 } })
    pointer.dispatch('mousemove', { detail: { clientX: Number.NaN, clientY: 99 } })
    expect(positions).toEqual([[17, 45], [0, 14], [0, 7], [4, 30], [-3, 18]])
  })

  it('releases missing mouse coordinates outside the canvas and still leaves the chart', () => {
    const { chart, pointer } = setup()
    const up = vi.fn()
    const out = vi.fn()
    chart.getZr().on('mouseup', up)
    chart.getZr().on('globalout', out)
    pointer.dispatch('mousedown', { x: 60, y: 40 })
    pointer.dispatch('mouseup', {})
    pointer.dispatch('mouseout', {})
    expect(up).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ offsetX: -1, offsetY: -1 }))
    expect(out).toHaveBeenCalledTimes(1)
  })

  it('preserves the button and binds native cancellation to the browser event', () => {
    const { chart, pointer } = setup()
    const stopped: unknown[] = []
    const event = {
      detail: { clientX: 54, clientY: 20, button: 2 },
      preventDefault() { stopped.push(this) },
      stopPropagation() { stopped.push(this) },
    }
    const menu = vi.fn()
    chart.getZr().on('contextmenu', (e) => {
      menu(e.offsetX, e.offsetY, e.which)
      e.stop()
    })
    pointer.dispatch('contextmenu', event)
    expect(menu).toHaveBeenCalledExactlyOnceWith(39, 60, 3)
    expect(stopped).toEqual([event, event])
  })

  it('normalizes legacy, pixel, horizontal, line and page wheels and ignores compatibility echoes', () => {
    const { chart, pointer } = setup()
    const deltas: number[] = []
    chart.getZr().on('mousewheel', (e) => {
      deltas.push(e.wheelDelta)
    })
    const position = { localX: 23, localY: 51 }
    pointer.dispatch('mousewheel', { detail: { ...position, wheelDelta: 120, deltaY: 90 } })
    pointer.dispatch('mousewheel', { ...position, detail: 3 })
    pointer.dispatch('wheel', { ...position, deltaY: -20, deltaMode: 0 })
    pointer.dispatch('mousewheel', { ...position, wheelDelta: 120 })
    pointer.dispatch('wheel', { detail: { ...position, deltaY: 0, deltaX: 80 } })
    pointer.dispatch('wheel', { detail: { ...position, deltaY: 3, deltaMode: 1 } })
    pointer.dispatch('wheel', { ...position, deltaY: -1, deltaMode: 2 })
    pointer.dispatch('wheel', { ...position, deltaY: 0 })
    pointer.dispatch('wheel', { deltaY: 1 })
    expect(deltas).toEqual([1, -1, 0.5, -2, -1, 5])
  })

  it('zooms the chart only when the configured modifier is pressed over the plot', () => {
    const { chart, pointer } = setup()
    chart.setOption({
      animation: false,
      xAxis: { type: 'value', min: 0, max: 100 },
      yAxis: { type: 'value', min: 0, max: 100 },
      dataZoom: [{ type: 'inside', zoomOnMouseWheel: 'ctrl', throttle: 0 }],
      series: [{ type: 'line', data: [[0, 0], [100, 100]] }],
    })
    const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, [50, 50])
    const detail = { clientX: x + 15, clientY: y - 40, wheelDelta: 120 }
    const zoom = vi.fn()
    chart.on('datazoom', zoom)
    pointer.dispatch('mousewheel', { detail })
    expect(zoom).not.toHaveBeenCalled()
    pointer.dispatch('mousewheel', { detail: { ...detail, ctrlKey: true } })
    expect(zoom).toHaveBeenCalledTimes(1)
    expect(chart.getOption().dataZoom).toMatchObject([{ start: expect.closeTo(100 / 22), end: expect.closeTo(100 - 100 / 22) }])
  })

  it('routes click-only hosts to the hit item without manufacturing clicks after a drag', () => {
    const { chart, pointer } = setup()
    chart.setOption({ animation: false, graphic: [{ type: 'rect', shape: { x: 20, y: 30, width: 50, height: 50 } }] })
    const clicks = vi.fn()
    chart.getZr().on('click', clicks)
    const hit = { detail: { x: 50, y: 5 } }
    pointer.dispatch('click', hit)
    pointer.dispatch('mousedown', { x: 0, y: 0 })
    pointer.dispatch('mouseup', hit)
    pointer.dispatch('click', hit)
    pointer.dispatch('click', {})
    expect(clicks).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ offsetX: 35, offsetY: 45, target: expect.anything() }))
  })

  it('consumes one matching touch, tap or mouse echo in either order after rotation', () => {
    const { chart, pointer, touch } = setup((x, y) => ({ x: y, y: 200 - x }))
    const clicks: number[][] = []
    chart.getZr().on('click', (e) => {
      clicks.push([e.offsetX, e.offsetY])
    })
    const hit = { detail: { x: 55, y: 10 } }
    const mouse = { offsetX: 40, offsetY: 50 }
    pointer.tap(hit, -1)
    pointer.dispatch('click', mouse)
    expect(clicks).toEqual([[50, 160]])
    pointer.dispatch('click', mouse)
    pointer.tap(hit, -1)
    expect(clicks).toHaveLength(2)
    const touches = [{ x: 40, y: 50 }]
    touch.start({ touches })
    touch.end({ changedTouches: touches }, false, -1)
    pointer.dispatch('click', mouse)
    pointer.tap(hit, -1)
    pointer.dispatch('click', mouse)
    expect(clicks).toEqual(Array.from({ length: 4 }, () => [50, 160]))
  })

  it('does not suppress another location, an expired echo or the first click after hiding', () => {
    vi.useFakeTimers()
    try {
      const { chart, pointer } = setup()
      const clicks: number[] = []
      chart.getZr().on('click', (e) => {
        clicks.push(e.offsetX)
      })
      const hit = { localX: 20, localY: 15 }
      pointer.tap(hit, -1)
      pointer.dispatch('click', { localX: 80, localY: 15 })
      vi.advanceTimersByTime(401)
      pointer.dispatch('click', hit)
      pointer.clear()
      pointer.tap(hit, -1)
      expect(clicks).toEqual([20, 80, 20, 20])
    }
    finally {
      vi.useRealTimers()
    }
  })
})
