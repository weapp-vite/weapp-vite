import { graphic, init, setPlatformAPI, use } from 'echarts/core'
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers'
import { beforeEach, expect, it, vi } from 'vitest'
import { canvasEngine, registerEChartsModules as registerCoreModules } from './core'
import { provideECharts, provideEChartsBundle, provideEChartsCanvasBudget, provideEChartsLoader, provideEChartsOption, provideZRender, useEChartsContext, useEChartsOption } from './injection'
import { dispatchTouch } from './platform/events'
import { registerEChartsModules } from './register'

const bindings = vi.hoisted(() => new Map<symbol, unknown>())
vi.mock('wevu', () => ({
  provide: (key: symbol, value: unknown) => bindings.set(key, value),
  inject: (key: symbol) => bindings.get(key),
}))

beforeEach(() => {
  bindings.clear()
})

it('uses the registered canvas engine unless a scoped engine or loader was provided', async () => {
  registerCoreModules([CanvasRenderer])
  expect(useEChartsContext().echarts).toBeUndefined()
  registerEChartsModules([CanvasRenderer])
  expect(useEChartsContext().echarts).toBe(canvasEngine)

  const custom = { init, setPlatformAPI }
  provideECharts(custom)
  expect(useEChartsContext().echarts).toBe(custom)

  const load = vi.fn(async () => custom)
  provideEChartsLoader(load)
  const context = useEChartsContext()
  expect(context.echarts).toBeUndefined()
  expect(load).not.toHaveBeenCalled()
  expect(await context.loadEngine!()).toBe(custom)
})

it('shares the budget within a provider and keeps other providers independent', () => {
  const usage = provideEChartsCanvasBudget({ maxPixels: 50000 })
  const first = useEChartsContext().canvasBudget!
  const second = useEChartsContext().canvasBudget!
  const request = { width: 100, height: 100, ratio: 2, legacy: false }
  first.reserve('a', request)
  expect(second.reserve('b', request).ratio).toBe(1)
  expect(usage).toMatchObject({ activeCount: 2, usedPixels: 50000 })
  const other = provideEChartsCanvasBudget({ maxPixels: 50000 })
  expect(useEChartsContext().canvasBudget!.reserve('a', request).ratio).toBe(2)
  first.release('a')
  expect(usage.usedPixels).toBe(10000)
  expect(other.usedPixels).toBe(40000)
})

it('draws independent interactive ZRender layers without series or an option', () => {
  use([SVGRenderer])
  const hits: string[] = []
  provideZRender((zr, chart) => {
    const dot = new graphic.Circle({ shape: { cx: 20, cy: 20, r: 10 }, style: { fill: '#123456' } })
    dot.on('mousedown', () => {
      hits.push(chart.id)
    })
    zr.add(dot)
    return {
      resize(width, height) {
        dot.setShape({ cx: width / 2, cy: height / 2 })
      },
      dispose() {
        zr.remove(dot)
      },
    }
  })
  const setup = useEChartsContext().setupZRender!
  const create = () => init(null, undefined, { ssr: true, renderer: 'svg', width: 100, height: 80 })
  const first = create()
  const second = create()
  try {
    const layer = setup(first.getZr(), first)
    setup(second.getZr(), second)
    layer?.resize?.(100, 80)
    expect(first.renderToSVGString()).toContain('#123456')
    expect(second.renderToSVGString()).toContain('#123456')
    const tap = (chart: typeof first, x: number, y: number) =>
      dispatchTouch(chart, { touches: [{ x, y }] }, 'start', { left: 0, top: 0 })
    tap(first, 20, 20)
    tap(first, 50, 40)
    tap(second, 20, 20)
    expect(hits).toEqual([first.id, second.id])
    layer?.dispose?.()
    expect(first.renderToSVGString()).not.toContain('#123456')
    expect(second.renderToSVGString()).toContain('#123456')
  }
  finally {
    first.dispose()
    second.dispose()
  }
})

it('keeps named options lazy, inherited and isolated from later overrides', () => {
  const first = vi.fn(() => ({ title: { text: 'first' } }))
  const second = vi.fn(() => ({ title: { text: 'second' } }))
  provideEChartsOption('first', first)
  provideEChartsOption('second', second)
  const parent = useEChartsContext()
  provideEChartsOption('first', second)
  const child = useEChartsContext()
  expect(parent.namedOptions?.first).toBe(first)
  expect(child.namedOptions?.first).toBe(second)
  expect(child.namedOptions?.second).toBe(second)
  expect(useEChartsOption('constructor')).toBeUndefined()
  expect(first).not.toHaveBeenCalled()
  expect(second).not.toHaveBeenCalled()
})

it('loads the bundle once and evaluates only the requested option with current inputs', async () => {
  const canvasEngine = { init, setPlatformAPI }
  const load = vi.fn(async () => ({ canvasEngine, values: [18, 42] }))
  let index = 0
  const other = vi.fn(() => ({ animation: false }))
  const preload = provideEChartsBundle(load, {
    visits: bundle => ({ series: [{ type: 'bar', data: [bundle.values[index]!] }] }),
    other,
  })
  const visits = useEChartsOption('visits')
  if (typeof visits !== 'function') {
    throw new TypeError('Expected a lazy option getter')
  }
  expect(visits).toThrow('Load the ECharts bundle')
  expect(preload.getBundle()).toBeUndefined()
  expect(load).not.toHaveBeenCalled()
  const pending = preload()
  expect(preload.getBundle()).toBeUndefined()
  expect(useEChartsContext().loadEngine!()).toBe(pending)
  expect(await pending).toBe(canvasEngine)
  expect(preload.getBundle()?.values).toEqual([18, 42])
  expect(other).not.toHaveBeenCalled()
  index = 1
  expect(visits().series).toMatchObject([{ data: [42] }])
  index = 0
  expect(visits().series).toMatchObject([{ data: [18] }])
  expect(other).not.toHaveBeenCalled()
  expect(load).toHaveBeenCalledTimes(1)
})

it('retries a rejected bundle and supplies the successful module to the default getter', async () => {
  const canvasEngine = { init, setPlatformAPI }
  const load = vi.fn(async () => ({ canvasEngine, name: 'Sales' })).mockRejectedValueOnce(new Error('offline'))
  const preload = provideEChartsBundle(load, bundle => ({ title: { text: bundle.name } }))
  await expect(preload()).rejects.toThrow('offline')
  expect(preload.getBundle()).toBeUndefined()
  expect(await useEChartsContext().loadEngine!()).toBe(canvasEngine)
  expect(preload.getBundle()?.name).toBe('Sales')
  const option = useEChartsOption()
  expect(typeof option === 'function' && option().title).toEqual({ text: 'Sales' })
})

it('times out once per shared request and ignores the previous bundle after retry', async () => {
  vi.useFakeTimers()
  try {
    const canvasEngine = { init, setPlatformAPI }
    const old = Promise.withResolvers<{ canvasEngine: typeof canvasEngine, title: string }>()
    const load = vi.fn(async () => ({ canvasEngine, title: 'new' })).mockReturnValueOnce(old.promise)
    const preload = provideEChartsBundle(load, bundle => ({ title: { text: bundle.title } }), { timeout: 100 })
    expect(vi.getTimerCount()).toBe(0)
    const pending = preload()
    const rejected = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(75)
    expect(useEChartsContext().loadEngine!()).toBe(pending)
    await vi.advanceTimersByTimeAsync(25)
    await rejected
    expect(preload.getBundle()).toBeUndefined()
    expect(await preload()).toBe(canvasEngine)
    expect(vi.getTimerCount()).toBe(0)
    old.resolve({ canvasEngine, title: 'old' })
    await vi.advanceTimersByTimeAsync(100)
    expect(preload.getBundle()?.title).toBe('new')
    const option = useEChartsOption()
    expect(typeof option === 'function' && option().title).toEqual({ text: 'new' })
    expect(await preload()).toBe(canvasEngine)
    expect(load).toHaveBeenCalledTimes(2)
  }
  finally {
    vi.useRealTimers()
  }
})

it('clears engine deadlines on failure and leaves unlimited requests alone', async () => {
  vi.useFakeTimers()
  try {
    const load = vi.fn(async () => ({ init, setPlatformAPI })).mockRejectedValueOnce(new Error('offline'))
    const preload = provideEChartsLoader(load, { timeout: 100 })
    await expect(preload()).rejects.toThrow('offline')
    expect(vi.getTimerCount()).toBe(0)
    const slow = Promise.withResolvers<{ init: typeof init, setPlatformAPI: typeof setPlatformAPI }>()
    const pending = provideEChartsLoader(() => slow.promise, { timeout: 0 })()
    await vi.advanceTimersByTimeAsync(60000)
    expect(vi.getTimerCount()).toBe(0)
    slow.resolve({ init, setPlatformAPI })
    await expect(pending).resolves.toMatchObject({ init })
    expect(() => provideEChartsLoader(load, { timeout: -1 })).toThrow(RangeError)
  }
  finally {
    vi.useRealTimers()
  }
})

it('shares a pending preload with first render and caches the engine for later charts', async () => {
  const engine = { init, setPlatformAPI }
  const load = vi.fn(async () => engine)
  const preload = provideEChartsLoader(load)
  expect(load).not.toHaveBeenCalled()
  const pending = preload()
  expect(useEChartsContext().loadEngine!()).toBe(pending)
  expect(await pending).toBe(engine)
  expect(await useEChartsContext().loadEngine!()).toBe(engine)
  expect(await preload()).toBe(engine)
  expect(load).toHaveBeenCalledTimes(1)
})

it('allows chart initialization to retry a failed preload', async () => {
  const engine = { init, setPlatformAPI }
  const load = vi.fn(async () => engine).mockRejectedValueOnce(new Error('offline'))
  const preload = provideEChartsLoader(load)
  await expect(preload()).rejects.toThrow('offline')
  expect(await useEChartsContext().loadEngine!()).toBe(engine)
  expect(load).toHaveBeenCalledTimes(2)
})

it('shares a lazy engine only within its provider and retries after a failed download', async () => {
  const engine = { init, setPlatformAPI }
  const load = vi.fn(async () => engine).mockRejectedValueOnce(new Error('offline'))
  provideEChartsLoader(load)
  const first = useEChartsContext().loadEngine!
  const second = useEChartsContext().loadEngine!
  expect(load).not.toHaveBeenCalled()
  const pending = first()
  expect(second()).toBe(pending)
  await expect(pending).rejects.toThrow('offline')
  expect(await second()).toBe(engine)
  expect(await first()).toBe(engine)
  expect(load).toHaveBeenCalledTimes(2)
  provideEChartsLoader(load)
  expect(await useEChartsContext().loadEngine!()).toBe(engine)
  expect(load).toHaveBeenCalledTimes(3)
  provideECharts(engine)
  expect(useEChartsContext()).toMatchObject({ echarts: engine, loadEngine: undefined })
})
