import type { EChartsType } from 'echarts'
import { init, registerMap } from 'echarts'
import { describe, expect, it, vi } from 'vitest'
import { bindChartEvents, createTouchHandler, dispatchMouseEvent, dispatchTouch, layoutEChartsTooltip, tooltipEvent } from './events'

describe('native tooltip placement', () => {
  const chart = { getWidth: () => 360, getHeight: () => 240 }

  it('flips at the right edge and clamps both vertical extremes', () => {
    expect(layoutEChartsTooltip(chart, { x: 0, y: 0 })).toEqual({ left: 12, top: 6, width: 180, height: 160 })
    expect(layoutEChartsTooltip(chart, { x: 360, y: 240 })).toEqual({ left: 168, top: 74, width: 180, height: 160 })
  })

  it('fits oversized content and ignores a hidden chart', () => {
    expect(layoutEChartsTooltip(chart, { x: -30, y: 700 }, 512, 900)).toEqual({ left: 6, top: 6, width: 348, height: 228 })
    expect(layoutEChartsTooltip({ ...chart, getWidth: () => 0 }, {})).toBeUndefined()
    expect(layoutEChartsTooltip(chart, {}, 100, 100)).toMatchObject({ left: 192, top: 70 })
  })
})

it('forwards the source index of a zoomed bar without its raw record or renderer event', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    chart.setOption({
      animation: false,
      xAxis: { type: 'category', data: ['A', 'B', 'C'] },
      yAxis: {},
      dataZoom: [{ type: 'inside', startValue: 1, endValue: 2 }],
      series: [{ type: 'bar', data: [1, { value: 8, itemStyle: { color: 'red' } }, 4] }],
    })
    const point = chart.convertToPixel({ seriesIndex: 0 }, [1, 4])
    const click = () => {
      for (const type of ['mousedown', 'mouseup', 'click']) {
        dispatchMouseEvent(chart, type, { zrX: point[0], zrY: point[1] })
      }
    }
    const forward = vi.fn()
    const unbind = bindChartEvents(chart, ['itemclick', 'blankclick'], forward)
    click()
    expect(forward).toHaveBeenCalledExactlyOnceWith('itemclick', { seriesIndex: 0, seriesType: 'bar', dataIndex: 1, name: 'B' })
    unbind?.()
    forward.mockClear()
    const all = bindChartEvents(chart, 'all', forward)
    click()
    expect(forward).toHaveBeenCalledWith('click', expect.objectContaining({ data: expect.objectContaining({ value: 8 }) }))
    expect(forward.mock.calls.some(([name]) => name === 'itemclick')).toBe(false)
    all?.()
  }
  finally {
    chart.dispose()
  }
})

it('only forwards local coordinates on blank clicks and leaves independent zrender handlers intact', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    chart.setOption({
      animation: false,
      graphic: [
        { type: 'rect', silent: true, shape: { x: 10, y: 10, width: 40, height: 40 } },
        { type: 'rect', shape: { x: 70, y: 10, width: 40, height: 40 } },
      ],
    })
    const click = (x: number) => {
      for (const type of ['mousedown', 'mouseup', 'click']) {
        dispatchMouseEvent(chart, type, { zrX: x, zrY: 25 })
      }
    }
    const forward = vi.fn()
    const listener = vi.fn()
    chart.getZr().on('click', listener)
    const unbind = bindChartEvents(chart, ['blankclick'], forward)
    click(25)
    click(85)
    expect(forward).not.toHaveBeenCalled()
    click(160)
    expect(forward).toHaveBeenCalledExactlyOnceWith('blankclick', { x: 160, y: 25 })
    unbind?.()
    click(170)
    expect(forward).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledTimes(4)
    const all = bindChartEvents(chart, 'all', forward)
    click(180)
    expect(forward.mock.calls.filter(([name]) => name === 'blankclick')).toHaveLength(1)
    expect(forward).toHaveBeenCalledWith('zr:click', expect.objectContaining({ offsetX: 180 }))
    all?.()
  }
  finally {
    chart.dispose()
  }
})

it('filters chart and zrender events without removing independent listeners or disabling zoom', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    chart.setOption({ animation: false, xAxis: { type: 'category' }, yAxis: {}, dataZoom: [{ type: 'inside' }], series: [{ type: 'line', data: [1, 2, 3] }] })
    const forward = vi.fn()
    const listener = vi.fn()
    chart.on('datazoom', listener)
    const unbind = bindChartEvents(chart, ['datazoom', 'datazoom', 'zr:mousewheel'], forward)
    chart.dispatchAction({ type: 'dataZoom', start: 50, end: 100 })
    expect(forward).toHaveBeenCalledExactlyOnceWith('datazoom', expect.objectContaining({ start: 50 }))
    chart.getZr().trigger('mousewheel', { wheelDelta: 1 })
    expect(forward).toHaveBeenLastCalledWith('zr:mousewheel', expect.objectContaining({ wheelDelta: 1 }))
    unbind?.()
    forward.mockClear()
    bindChartEvents(chart, [], forward)
    chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
    chart.getZr().trigger('mousewheel', { wheelDelta: 1 })
    expect(forward).not.toHaveBeenCalled()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(chart.getOption().dataZoom).toMatchObject([{ start: 0 }])
    const all = bindChartEvents(chart, undefined, forward)
    chart.dispatchAction({ type: 'dataZoom', start: 50, end: 100 })
    expect(forward).toHaveBeenCalledWith('datazoom', expect.objectContaining({ start: 50 }))
    all?.()
  }
  finally {
    chart.dispose()
  }
})

it('forwards axis break state changes only while subscribed', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    const breaks = [{ start: 10, end: 50 }]
    chart.setOption({ animation: false, xAxis: { type: 'category' }, yAxis: { breaks }, series: [{ type: 'bar', data: [4, 60] }] })
    const forward = vi.fn()
    const unbind = bindChartEvents(chart, ['axisbreakchanged'], forward)
    chart.dispatchAction({ type: 'expandAxisBreak', yAxisIndex: 0, breaks })
    expect(forward.mock.calls[0]).toMatchObject(['axisbreakchanged', { breaks: [{ isExpanded: true, yAxisIndex: 0 }] }])
    chart.dispatchAction({ type: 'collapseAxisBreak', yAxisIndex: 0, breaks })
    expect(forward.mock.calls[1]).toMatchObject(['axisbreakchanged', { breaks: [{ isExpanded: false }] }])
    unbind?.()
    chart.dispatchAction({ type: 'toggleAxisBreak', yAxisIndex: 0, breaks })
    expect(forward).toHaveBeenCalledTimes(2)
  }
  finally {
    chart.dispose()
  }
})

it('keeps the original tooltip index after zoom without forwarding internal chart data', () => {
  const payload = {
    dataIndex: 4,
    dataIndexInside: 0,
    seriesIndex: 0,
    x: 0,
    y: 37.5,
    dataByCoordSys: [{ axis: 'x' }],
    position: () => [0, 0],
  }
  expect(tooltipEvent(payload)).toEqual({ dataIndex: 4, dataIndexInside: 0, seriesIndex: 0, x: 0, y: 37.5 })
  expect(tooltipEvent({ x: 0, y: Number.NaN })).toEqual({ x: 0 })
})

describe('ECharts touch coordinates', () => {
  it('releases a pressed doughnut slice on pinch and accepts the next single tap', () => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      chart.setOption({ animation: false, series: [{ type: 'pie', radius: [30, 80], data: [1, 1] }] })
      const clicks: number[] = []
      chart.on('click', (event) => {
        clicks.push(event.dataIndex)
      })
      const events: string[] = []
      for (const name of ['mousedown', 'mousemove', 'mouseup', 'globalout']) {
        chart.getZr().on(name, (event) => {
          events.push(`${name}:${event.offsetX}`)
        })
      }
      const touch = createTouchHandler(chart, {
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: vi.fn(),
      }, { value: { left: 0, top: 0 } })
      const right = { x: 210, y: 100 }
      const left = { x: 110, y: 100 }
      touch.start({ touches: [right] })
      touch.start({ touches: [right, left] })
      touch.move({ touches: [right, { x: 90, y: 100 }] })
      touch.end({ touches: [right], changedTouches: [{ x: -10, y: 100 }] }, false, 0)
      expect(touch.move({ touches: [right] })).toBe(false)
      expect(events).toEqual(['mousedown:210', 'mousemove:210', 'mouseup:-1'])
      touch.end({ changedTouches: [right] }, false, 0)
      expect(events.slice(3)).toEqual(['globalout:undefined'])
      touch.start({ touches: [right] })
      touch.end({ changedTouches: [right, left] }, false, 0)
      touch.start({ touches: [left] })
      touch.end({ changedTouches: [left] }, false, 0)
      expect(clicks).toEqual([1])
    }
    finally {
      chart.dispose()
    }
  })

  it('keeps scroll ownership until all fingers lift and claims every horizontal move before coalescing', () => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const moves: number[] = []
      chart.getZr().on('mousemove', (event) => {
        moves.push(event.offsetY)
      })
      const pinch = vi.fn()
      chart.getZr().on('pinch', pinch)
      const touch = createTouchHandler(chart, {
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: vi.fn(),
      }, { value: { left: 20, top: 40 } }, () => true, (x, y) => ({ x: y, y: 200 - x }))
      const preventDefault = vi.fn()
      const stopPropagation = vi.fn()
      const at = (x: number, y: number) => ({ touches: [{ x, y }], preventDefault, stopPropagation })
      const start = at(60, 240)
      const vertical = at(61, 260)
      const pair = { touches: [...vertical.touches, { x: 100, y: 260 }], preventDefault, stopPropagation }
      touch.start(start)
      touch.move(vertical)
      touch.start(pair)
      touch.move(pair)
      touch.end({ touches: vertical.touches, changedTouches: [pair.touches[1]] })
      touch.move(at(100, 240))
      touch.end({ changedTouches: vertical.touches }, false, -1)
      expect(preventDefault).not.toHaveBeenCalled()
      expect(stopPropagation).not.toHaveBeenCalled()
      expect(pinch).not.toHaveBeenCalled()
      expect(moves).toEqual([])

      touch.start(start)
      expect(touch.move(at(90, 240))).toBe(true)
      expect(touch.move(at(100, 160))).toBe(false)
      touch.end({ changedTouches: [{ x: 100, y: 160 }] }, false, -1)
      expect(preventDefault).toHaveBeenCalledTimes(2)
      expect(stopPropagation).toHaveBeenCalledTimes(2)
      expect(moves).toEqual([100])
    }
    finally {
      chart.dispose()
    }
  })

  it('transforms every finger, rebases the remaining pair and deduplicates tap echoes in a rotated canvas', () => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const pinch = vi.fn()
      const click = vi.fn()
      const onTouchClick = vi.fn()
      chart.getZr().on('pinch', pinch)
      chart.getZr().on('click', click)
      const touch = createTouchHandler(chart, {
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: vi.fn(),
      }, { value: { left: 20, top: 40 } }, undefined, (x, y) => ({ x: y, y: 200 - x }), onTouchClick)
      const first = { x: 40, y: 240 }
      const second = { clientX: 100, clientY: 280 }
      const third = { pageX: 140, pageY: 500 }
      const currentTarget = { offsetLeft: 20, offsetTop: 260 }
      touch.start({ touches: [first] })
      touch.move({ touches: [first, second] })
      touch.move({ touches: [{ x: 0, y: 240 }, second] })
      touch.end({ touches: [second], changedTouches: [first] })
      expect(pinch).toHaveBeenLastCalledWith(expect.objectContaining({ pinchX: 240, pinchY: 160, pinchScale: 2 }))
      touch.start({ touches: [first, second, third], currentTarget })
      touch.end({ touches: [second, third], changedTouches: [first], currentTarget })
      touch.move({ touches: [second, { pageX: 180, pageY: 500 }], currentTarget })
      touch.end({ changedTouches: [second, third], currentTarget }, false, -1)
      expect(pinch).toHaveBeenLastCalledWith(expect.objectContaining({ pinchX: 240, pinchY: 80, pinchScale: 2 }))
      touch.start({ touches: [first] })
      touch.end({ changedTouches: [{ clientX: 60, clientY: 280 }] }, false, -1)
      touch.tapOnly({ x: 60, y: 280 }, -1)
      expect(onTouchClick).toHaveBeenCalledExactlyOnceWith(240, 160)
      touch.tapOnly({ x: 70, y: 320 }, -1)
      expect(onTouchClick).toHaveBeenCalledTimes(2)
      expect(onTouchClick).toHaveBeenLastCalledWith(280, 150)
      expect(click).toHaveBeenCalledTimes(2)
      expect(click).toHaveBeenLastCalledWith(expect.objectContaining({ offsetX: 280, offsetY: 150 }))
    }
    finally {
      chart.dispose()
    }
  })

  it('drops late moves and duplicate ends after hiding or cancelling a press or pinch', () => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const events: string[] = []
      for (const name of ['mouseup', 'click', 'globalout']) {
        chart.getZr().on(name, (event) => {
          events.push(`${name}:${event.offsetX}`)
        })
      }
      const touch = createTouchHandler(chart, {
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: vi.fn(),
      }, { value: { left: 0, top: 0 } })
      const single = { touches: [{ x: 90, y: 60 }] }
      const pair = { touches: [...single.touches, { x: 110, y: 60 }] }
      touch.start(single)
      touch.hide()
      expect(touch.move(pair)).toBe(false)
      touch.end(single, true)
      touch.start(single)
      touch.end(single, true)
      touch.start(pair)
      touch.move(pair)
      touch.end(pair, true)
      expect(touch.move(single)).toBe(false)
      touch.end({ changedTouches: single.touches }, false, 0)
      expect(events).toEqual(['mouseup:-1', 'globalout:undefined', 'mouseup:-1', 'globalout:undefined', 'globalout:undefined'])
    }
    finally {
      chart.dispose()
    }
  })

  it('deduplicates one matching tap after a click without blocking rapid mixed input', () => {
    vi.useFakeTimers()
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    const clicks: number[] = []
    chart.getZr().on('click', (event) => {
      clicks.push(event.offsetX)
    })
    const touch = createTouchHandler(chart, {
      requestAnimationFrame: fn => setTimeout(fn, 16, 0) as unknown as number,
      cancelAnimationFrame: id => clearTimeout(id),
    }, { value: { left: 8, top: -40 } })
    try {
      const hit = [{ x: 0, y: 55 }]
      touch.start({ touches: hit })
      touch.end({ changedTouches: hit }, false, -1)
      vi.advanceTimersByTime(20)
      touch.tapOnly({ x: 108, y: 15 }, -1)
      touch.tapOnly({ x: 9, y: 16 }, -1)
      touch.tapOnly({ x: 8, y: 15 }, -1)
      touch.tapOnly({ x: 8, y: 15 }, -1)
      touch.tapOnly({ y: 15 })
      touch.tapOnly({ x: Number.NaN, y: 15 })
      expect(clicks).toEqual([0, 100, 0, 0])
      touch.start({ touches: hit })
      touch.end({ changedTouches: hit }, false, -1)
      vi.advanceTimersByTime(401)
      touch.tapOnly({ x: 8, y: 15 }, -1)
      touch.start({ touches: hit })
      touch.end({ changedTouches: hit }, true)
      touch.tapOnly({ x: 8, y: 15 }, -1)
      expect(clicks).toEqual([0, 100, 0, 0, 0, 0, 0])
    }
    finally {
      touch.clear()
      chart.dispose()
      vi.useRealTimers()
    }
  })

  it('defers chart events until a horizontal drag, tap or long press wins over scrolling', () => {
    vi.useFakeTimers()
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const events: string[] = []
      for (const name of ['mousedown', 'mouseup', 'click', 'mousemove', 'globalout']) {
        chart.getZr().on(name, (event) => {
          events.push(`${name}:${event.offsetX}`)
        })
      }
      let lock = true
      const touch = createTouchHandler(chart, {
        requestAnimationFrame: fn => setTimeout(fn, 16, 0) as unknown as number,
        cancelAnimationFrame: id => clearTimeout(id),
      }, { value: { left: 20, top: 40 } }, () => lock)
      const at = (x: number, y = 50) => ({ touches: [{ x, y }] })
      const release = (x: number, y = 50) => touch.end({ changedTouches: at(x, y).touches }, false, -1)

      touch.start(at(40), true)
      touch.move(at(43, 57))
      vi.advanceTimersByTime(16)
      touch.move({ touches: [{ clientX: 63, clientY: 105 }] })
      touch.move(at(190))
      vi.advanceTimersByTime(300)
      release(40)
      touch.start(at(40), true)
      touch.end({}, true)
      vi.advanceTimersByTime(300)
      expect(events).toEqual([])

      touch.start(at(40))
      touch.move(at(58, 53))
      touch.move(at(65, 150))
      release(65, 150)
      expect(events.splice(0)).toEqual(['mousedown:40', 'mousemove:65', 'mouseup:65'])

      touch.start(at(40))
      touch.move(at(65))
      touch.end({}, true)
      vi.advanceTimersByTime(16)
      expect(events.splice(0)).toEqual(['mousedown:40', 'mouseup:-1', 'globalout:undefined'])

      touch.start(at(70))
      release(70)
      expect(events.splice(0)).toEqual(['mousemove:70', 'mousedown:70', 'mouseup:70', 'click:70'])

      touch.start(at(80), true)
      vi.advanceTimersByTime(300)
      expect(events.splice(0)).toEqual(['mousemove:80'])
      touch.move(at(110))
      release(110)
      expect(events.splice(0)).toEqual(['mousemove:110'])

      lock = false
      touch.start(at(50))
      expect(events).toEqual(['mousedown:50', 'mousemove:50'])
      touch.clear()
    }
    finally {
      chart.dispose()
      vi.useRealTimers()
    }
  })

  it.each(['tree', 'graph', 'geo'] as const)('pans and pinches a real %s without roaming on vertical scroll', (type) => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      if (type === 'geo') {
        registerMap('touch-square', {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            properties: { name: 'square' },
            geometry: {
              type: 'Polygon',
              coordinates: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]],
            },
          }],
        })
        chart.setOption({ animation: false, geo: { map: 'touch-square', roam: true } })
      }
      else {
        const data = type === 'graph'
          ? [{ name: 'A', x: 10, y: 20 }, { name: 'B', x: 40, y: 70 }]
          : [{ name: 'A', children: [{ name: 'B' }] }]
        chart.setOption({ animation: false, series: [{ type, roam: true, data }] })
      }
      const forward = vi.fn()
      bindChartEvents(chart, [`${type}roam`], forward)
      const touch = createTouchHandler(chart, {
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: vi.fn(),
      }, { value: { left: 40, top: 60 } }, () => true)
      const from = { touches: [{ x: 150, y: 90 }] }
      touch.start(from)
      touch.move({ touches: [{ x: 153, y: 125 }] })
      touch.end({ changedTouches: from.touches }, false, -1)
      expect(forward).not.toHaveBeenCalled()
      touch.start(from)
      touch.move({ touches: [{ pageX: 220, pageY: 160 }] })
      touch.end({ changedTouches: [{ x: 180, y: 100 }] }, false, -1)
      expect(forward).toHaveBeenCalledWith(`${type}roam`, expect.objectContaining({ dx: 30, dy: 10 }))

      touch.start(from, true)
      touch.start({ touches: [{ x: 140, y: 95 }, { x: 180, y: 95 }] }, true)
      touch.move({
        target: { offsetLeft: 40, offsetTop: 260 },
        touches: [{ clientX: 160, clientY: 155 }, { pageX: 240, pageY: 355 }],
      })
      touch.end({ changedTouches: [{ x: 120, y: 95 }] }, false, -1)
      expect(forward).toHaveBeenLastCalledWith(`${type}roam`, expect.objectContaining({ originX: 160, originY: 95, zoom: expect.any(Number) }))
      expect(forward.mock.calls.at(-1)?.[1].zoom).toBeGreaterThan(1)
    }
    finally {
      chart.dispose()
    }
  })

  it('keeps long-press inspection separate from taps, quick drags and pinch', () => {
    vi.useFakeTimers()
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const events: string[] = []
      for (const name of ['mousedown', 'mouseup', 'click', 'mousemove', 'pinch']) {
        chart.getZr().on(name, (event) => {
          events.push(`${name}:${event.offsetX}`)
        })
      }
      const touch = createTouchHandler(chart, {
        requestAnimationFrame: fn => setTimeout(fn, 16, 0) as unknown as number,
        cancelAnimationFrame: id => clearTimeout(id),
      }, { value: { left: 0, top: 0 } })
      const at = (x: number) => ({ touches: [{ x, y: 50 }] })
      const release = (x: number) => touch.end({ changedTouches: at(x).touches }, false, -1)

      touch.start(at(40), true)
      touch.move(at(44))
      vi.advanceTimersByTime(300)
      touch.move(at(200))
      release(200)
      expect(events.splice(0)).toEqual(['mousemove:40', 'mousemove:44', 'mousemove:200'])

      touch.start(at(40), true)
      vi.advanceTimersByTime(299)
      touch.move(at(50))
      vi.advanceTimersByTime(100)
      release(50)
      expect(events.splice(0)).toEqual(['mousemove:40', 'mousedown:40', 'mousemove:50', 'mouseup:50'])

      touch.start(at(70), true)
      release(70)
      expect(events.splice(0)).toEqual(['mousemove:70', 'mousedown:70', 'mouseup:70', 'click:70'])
      touch.start(at(80), true)
      touch.end({ changedTouches: at(80).touches }, true)
      expect(events.splice(0)).toEqual(['mousemove:80'])

      touch.start(at(40), true)
      touch.move(at(65))
      touch.start({ touches: [{ x: 65, y: 50 }, { x: 120, y: 50 }] }, true)
      touch.move({ touches: [{ x: 45, y: 50 }, { x: 140, y: 50 }] })
      vi.advanceTimersByTime(16)
      expect(events).toContain('mouseup:-1')
      expect(events.some(event => event.startsWith('pinch:'))).toBe(true)
      touch.clear()
    }
    finally {
      chart.dispose()
      vi.useRealTimers()
    }
  })

  it('leaves through ZRender only after the last tap and cancels stale timers', () => {
    vi.useFakeTimers()
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const forward = vi.fn()
      bindChartEvents(chart, ['globalout'], forward)
      const touch = createTouchHandler(chart, { requestAnimationFrame: vi.fn(), cancelAnimationFrame: vi.fn() }, { value: { left: 0, top: 0 } })
      const point = { x: 42, y: 51 }
      const start = { touches: [point] }
      const end = { touches: [], changedTouches: [point] }
      touch.start(start)
      touch.end(end)
      vi.advanceTimersByTime(1400)
      touch.start(start)
      touch.end(end, false, 500)
      vi.advanceTimersByTime(499)
      expect(forward).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(forward).toHaveBeenCalledExactlyOnceWith('globalout', expect.anything())
      touch.start(start)
      touch.end(end, false, -1)
      vi.advanceTimersByTime(2000)
      expect(forward).toHaveBeenCalledTimes(1)
      touch.hide()
      touch.hide()
      expect(forward).toHaveBeenCalledTimes(2)
      touch.start(start)
      touch.end(end, false, 0)
      expect(forward).toHaveBeenCalledTimes(3)
      touch.start(start)
      touch.end(end)
      touch.clear()
      vi.advanceTimersByTime(2000)
      expect(forward).toHaveBeenCalledTimes(3)
    }
    finally {
      chart.dispose()
      vi.useRealTimers()
    }
  })

  it('leaves once outside the canvas, supports reentry and ignores partial pinch releases', () => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const out = vi.fn()
      const click = vi.fn()
      chart.getZr().on('globalout', out)
      chart.getZr().on('click', click)
      let frame!: FrameRequestCallback
      const touch = createTouchHandler(chart, {
        requestAnimationFrame(fn) {
          frame = fn
          return 1
        },
        cancelAnimationFrame: vi.fn(),
      }, { value: { left: 20, top: 40 } })
      const point = { x: 3, y: 8 }
      touch.start({ touches: [point] })
      for (const clientX of [18, 16, 70, 341]) {
        touch.move({ touches: [{ clientX, clientY: 48 }] })
        frame(0)
      }
      touch.end({ changedTouches: [{ x: 321, y: 8 }] })
      expect(out).toHaveBeenCalledTimes(2)
      touch.start({ touches: [point, { x: 30, y: 10 }] })
      touch.end({ touches: [point], changedTouches: [{ x: 30, y: 10 }] }, false, 0)
      expect(out).toHaveBeenCalledTimes(2)
      touch.end({ touches: [], changedTouches: [point] }, false, 0)
      expect(out).toHaveBeenCalledTimes(3)
      expect(click).not.toHaveBeenCalled()
    }
    finally {
      chart.dispose()
    }
  })

  it('commits a fast drag before release without clicking when it returns to the start', () => {
    const dispatch = vi.fn()
    const chart = { getZr: () => ({ handler: { dispatch } }), isDisposed: () => false, getWidth: () => 320, getHeight: () => 200 } as unknown as EChartsType
    const canvas = { requestAnimationFrame: vi.fn(() => 0), cancelAnimationFrame: vi.fn() }
    const touch = createTouchHandler(chart, canvas, { value: { left: 40, top: 60 } })
    const point = (x: number) => ({ touches: [{ clientX: x + 40, clientY: 70 }] })
    touch.start(point(10))
    dispatch.mockClear()
    touch.move(point(60))
    touch.move(point(12))
    touch.end({ changedTouches: point(12).touches }, false, -1)
    expect(canvas.requestAnimationFrame).toHaveBeenCalledTimes(1)
    expect(canvas.cancelAnimationFrame).toHaveBeenCalledWith(0)
    expect(dispatch.mock.calls.map(([type, e]) => [type, e.zrX])).toEqual([['mousemove', 12], ['mouseup', 12]])
  })

  it('drops cancelled and disposed moves and does not replay a delivered frame', () => {
    const dispatch = vi.fn()
    const chart = { getZr: () => ({ handler: { dispatch } }), isDisposed: () => false, getWidth: () => 320, getHeight: () => 200 } as unknown as EChartsType
    let frame!: FrameRequestCallback
    const canvas = {
      requestAnimationFrame(fn: FrameRequestCallback) {
        frame = fn
        return 1
      },
      cancelAnimationFrame: vi.fn(),
    }
    const touch = createTouchHandler(chart, canvas, { value: { left: 0, top: 0 } })
    const point = { touches: [{ x: 6, y: 8 }] }
    touch.start(point)
    dispatch.mockClear()
    touch.move(point)
    touch.end(point, true)
    frame(0)
    expect(dispatch.mock.calls.map(([type]) => type)).toEqual(['mouseup', 'mouseout'])
    touch.start(point)
    dispatch.mockClear()
    touch.move(point)
    frame(1)
    touch.end({ changedTouches: point.touches })
    expect(dispatch.mock.calls.map(([type]) => type)).toEqual(['mousemove', 'mouseup', 'click'])
    touch.start(point)
    dispatch.mockClear()
    touch.move(point)
    touch.clear()
    frame(2)
    expect(dispatch).not.toHaveBeenCalled()
  })

  it.each([
    { remaining: [] },
    { remaining: [{ x: 90, y: 100 }] },
  ])('uses the released finger for touchend with active touches $remaining', ({ remaining }) => {
    const dispatch = vi.fn()
    const chart = { getZr: () => ({ handler: { dispatch } }) } as unknown as EChartsType
    const position = dispatchTouch(chart, {
      touches: remaining,
      changedTouches: [{ clientX: 52, clientY: 78 }],
    }, 'end', { left: 40, top: 60 })

    expect(position).toMatchObject({ x: 12, y: 18 })
    expect(dispatch).toHaveBeenCalledWith('mouseup', expect.objectContaining({ zrX: 12, zrY: 18 }))
  })

  it('delivers pinch distance and local center to zrender without a DOM', () => {
    const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
    try {
      const pinch = vi.fn()
      chart.getZr().on('pinch', pinch)
      const bounds = { left: 40, top: 60 }
      dispatchTouch(chart, { touches: [{ x: 40, y: 50 }, { x: 80, y: 50 }] }, 'start', bounds)
      dispatchTouch(chart, { touches: [{ clientX: 60, clientY: 110 }, { clientX: 140, clientY: 110 }] }, 'move', bounds)
      expect(pinch).toHaveBeenLastCalledWith(expect.objectContaining({ pinchX: 60, pinchY: 50, pinchScale: 2 }))
    }
    finally {
      chart.dispose()
    }
  })

  it('keeps local touch coordinates and translates client coordinates', () => {
    const dispatch = vi.fn()
    const chart = {
      getZr: () => ({ handler: { dispatch } }),
    } as unknown as EChartsType

    const localPosition = dispatchTouch(chart, {
      touches: [{ x: 12, y: 18 }],
    }, 'start', { left: 40, top: 60 })
    const clientPosition = dispatchTouch(chart, {
      touches: [{ clientX: 52, clientY: 78 }],
    }, 'start', { left: 40, top: 60 })

    expect(localPosition).toMatchObject({ x: 12, y: 18 })
    expect(clientPosition).toMatchObject({ x: 12, y: 18 })
    const mixed = dispatchTouch(chart, {
      currentTarget: { offsetLeft: 40, offsetTop: 260 },
      changedTouches: [{ x: 0, clientX: 100, clientY: Number.NaN, pageY: 278 }],
    }, 'start', { left: 40, top: 60 })
    expect(mixed).toMatchObject({ x: 0, y: 18 })
    dispatch.mockClear()
    dispatchTouch(chart, { touches: [{ x: 0 }] }, 'start', { left: 40, top: 60 })
    expect(dispatch).not.toHaveBeenCalled()
  })
})
