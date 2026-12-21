import type { EChartsOption, LinesSeriesOption } from 'echarts'
import { init, registerMap, setPlatformAPI } from 'echarts'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createCanvasAdapter } from './canvas'
import { installEChartsCanvasPlatform } from './echarts'
import { bindChartEvents, createTouchHandler } from './events'
import { createCanvasLayerPlan, estimateCanvasLayers, releaseCanvasLayers } from './layers'

const map = 'wevu-test-region'
registerMap(map, {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    properties: { name: 'Region' },
    geometry: { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] },
  }],
})
const routes: LinesSeriesOption = {
  id: 'route',
  type: 'lines',
  effect: { show: true, trailLength: 0.4 },
  data: [{ coords: [[2, 3], [8, 7]] }],
}

// 只替代宿主 2D 上下文，记录 CanvasRenderer 实际绘制与合成的内容。
function canvas() {
  const text: string[] = []
  const drawImage = vi.fn()
  const clip = vi.fn()
  const context = {
    save() {},
    restore() {},
    setTransform() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    rect() {},
    fill() {},
    stroke() {},
    strokeText() {},
    clearRect() { text.length = 0 },
    fillText(value: string) { text.push(value) },
    measureText: (value: string) => ({ width: value.length * 6 }),
    arc: vi.fn(),
    clip,
    drawImage,
  }
  return { width: 300, height: 150, context, text, drawImage, clip, getContext: () => context as unknown as CanvasRenderingContext2D }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function createChart() {
  vi.useFakeTimers()
  vi.stubEnv('IS_MINIPROGRAM', 'true')
  const screen = canvas()
  const offscreen: typeof screen[] = []
  vi.stubGlobal('wx', {
    createOffscreenCanvas() {
      const node = canvas()
      offscreen.push(node)
      return node
    },
  })
  installEChartsCanvasPlatform({ init, setPlatformAPI })
  const size = { width: 320, height: 200 }
  const adapter = createCanvasAdapter({ id: 'chart', ...size, node: screen })
  const chart = init(adapter as unknown as HTMLCanvasElement, undefined, { ...size, renderer: 'canvas', devicePixelRatio: 2 })
  const touch = createTouchHandler(chart, adapter, { value: { left: 0, top: 0 } })
  function dispose() {
    touch.clear()
    if (!chart.isDisposed()) {
      releaseCanvasLayers(chart)
      chart.dispose()
    }
  }
  onTestFinished(dispose)
  // 测量文字的小画布由引擎共享，不占用整帧的像素预算。
  const buffers = () => offscreen.filter(node => node.width === screen.width && node.height === screen.height)
  return { chart, touch, screen, buffers, dispose }
}

it('repaints clipped pictorial symbols on the same canvas after changing the repeat count', () => {
  const { chart, screen, buffers } = createChart()
  const option: EChartsOption = {
    animation: false,
    xAxis: { type: 'category', show: false, data: ['A'] },
    yAxis: { show: false, max: 10 },
    series: { type: 'pictorialBar', symbol: 'circle', symbolRepeat: 4, symbolClip: true, symbolSize: 10, data: [6] },
  }
  chart.setOption(option)
  expect(screen.context.arc).toHaveBeenCalledTimes(4)
  expect(screen.clip).toHaveBeenCalled()
  screen.context.arc.mockClear()
  chart.setOption({ series: { symbolRepeat: 2 } })
  expect(screen.context.arc).toHaveBeenCalledTimes(2)
  expect(buffers()).toHaveLength(0)
  expect(estimateCanvasLayers(option)).toBe(1)
})

it('drills down into a treemap through a logical-coordinate tap at DPR 2', () => {
  const { chart, screen, touch } = createChart()
  chart.setOption({
    series: {
      type: 'treemap',
      animation: false,
      leafDepth: 1,
      breadcrumb: { show: false },
      data: [{ name: 'Group', children: [{ name: 'East', value: 1 }, { name: 'West', value: 2 }] }],
    },
  })
  expect(screen.text.join('')).toContain('Group')
  expect(screen.text).not.toContain('East')
  const point = [{ x: 160, y: 100 }]
  touch.start({ touches: point })
  touch.end({ changedTouches: point })
  chart.getZr().flush()
  expect(screen.text).toEqual(expect.arrayContaining(['East', 'West']))
})

it('budgets the new effect layer when an id switches series type and retains the old cached canvas', () => {
  const { chart, buffers } = createChart()
  const plan = createCanvasLayerPlan()
  const initial: EChartsOption = { animation: false, geo: { map }, series: { id: 'route', type: 'pie', zlevel: 3, data: [1] } }
  const first = plan.estimate(initial)
  chart.setOption(initial)
  plan.commit()
  expect(buffers()).toHaveLength(first - 1)
  const next = { series: routes }
  const reserved = plan.estimate(next)
  chart.setOption(next)
  vi.advanceTimersByTime(48)
  expect(buffers()).toHaveLength(4)
  expect(reserved).toBe(1 + buffers().length)
})

it('composites a geo trail separately from the treemap and stops copying frames before releasing its buffers', () => {
  const { chart, screen, buffers, dispose } = createChart()
  const option: EChartsOption = {
    geo: { map },
    series: [routes, { type: 'treemap', data: [{ name: 'A', value: 2 }] }],
  }
  const reserved = estimateCanvasLayers(option)
  chart.setOption(option)
  screen.drawImage.mockClear()
  vi.advanceTimersByTime(48)
  const layers = buffers()
  expect(layers).toHaveLength(3)
  expect(reserved).toBe(1 + layers.length)
  expect(screen.drawImage).toHaveBeenCalled()
  const frames = layers.map(node => node.drawImage.mock.calls.length)
  expect(frames.filter(count => count > 1)).toHaveLength(2)
  dispose()
  expect(layers.map(node => node.drawImage.mock.calls.length)).toEqual(frames)
  expect(layers.map(node => [node.width, node.height])).toEqual([[1, 1], [1, 1], [1, 1]])
  expect([screen.width, screen.height]).toEqual([640, 400])
})

it('does not create full-sized layers when disposing a chart with no active routes', () => {
  const { chart, buffers, dispose } = createChart()
  chart.setOption({
    geo: { map },
    series: [{ ...routes, data: [] }, { type: 'pie', zlevel: 2, data: [1] }],
  })
  expect(buffers()).toHaveLength(2)
  dispose()
  expect(buffers()).toHaveLength(0)
})

it('does not select pie sectors on a pinch and accepts the next single tap', () => {
  const { chart, touch } = createChart()
  chart.setOption({
    animation: false,
    series: { type: 'pie', selectedMode: 'single', data: [{ name: 'Right', value: 1 }, { name: 'Left', value: 1 }] },
  })
  const forward = vi.fn()
  bindChartEvents(chart, ['itemclick'], forward)
  const select = vi.fn()
  chart.on('selectchanged', select)
  const left = { x: 120, y: 100 }
  const right = { x: 200, y: 100 }
  touch.start({ touches: [left] })
  touch.start({ touches: [left, right] })
  touch.move({ touches: [{ x: 110, y: 100 }, { x: 210, y: 100 }] })
  touch.end({ touches: [right], changedTouches: [left] })
  touch.end({ touches: [], changedTouches: [right] })
  expect(forward).not.toHaveBeenCalled()
  expect(select).not.toHaveBeenCalled()
  touch.start({ touches: [right] })
  touch.end({ changedTouches: [right] })
  expect(forward).toHaveBeenCalledExactlyOnceWith('itemclick', { seriesIndex: 0, seriesType: 'pie', dataIndex: 0, name: 'Right' })
  expect(select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ selected: [{ seriesIndex: 0, dataIndex: [0] }] }))
})
