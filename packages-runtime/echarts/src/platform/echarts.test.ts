import type { EChartsType } from 'echarts'
import type { EChartsEngine } from '../types'
import { TitleComponent } from 'echarts/components'
import { graphic, init, setPlatformAPI, use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { afterEach, expect, it, vi } from 'vitest'
import { createCanvasAdapter } from './canvas'
import { exportCanvasGroup, installEChartsCanvasPlatform, releaseCanvasImages, setCanvasGroup, waitForCanvasImages } from './echarts'
import { createEChartsOverlay, createEChartsTooltip } from './overlay'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function install() {
  vi.stubEnv('IS_MINIPROGRAM', 'true')
  const setPlatformAPI = vi.fn<EChartsEngine['setPlatformAPI']>()
  installEChartsCanvasPlatform({ setPlatformAPI, init: vi.fn<EChartsEngine['init']>() })
  return setPlatformAPI.mock.calls[0]![0]
}

it('loads images through the WeChat offscreen canvas and resets fonts between measurements', async () => {
  const context = {
    font: '',
    measureText(text: string) {
      return { width: Number.parseInt(this.font) * text.length }
    },
  }
  const createImage = vi.fn(() => ({
    onload: undefined as (() => void) | undefined,
    onerror: undefined as (() => void) | undefined,
    url: '',
    get src() {
      return this.url
    },
    set src(url: string) {
      this.url = url
      if (url === 'marker.png') {
        this.onload?.()
      }
      else {
        this.onerror?.()
      }
    },
  }))
  const createOffscreenCanvas = vi.fn(() => ({ createImage, getContext: () => context }))
  vi.stubGlobal('wx', { createOffscreenCanvas })
  const platform = install()
  expect(createOffscreenCanvas).not.toHaveBeenCalled()
  expect(platform.measureText!('AB', '20px sans-serif').width).toBe(40)
  expect(platform.measureText!('AB').width).toBe(24)
  expect(createImage).not.toHaveBeenCalled()
  const loaded = vi.fn()
  const failed = vi.fn()
  const marker = platform.loadImage!('marker.png', loaded, failed)
  const missing = platform.loadImage!('missing.png', loaded, failed)
  expect(loaded).not.toHaveBeenCalled()
  expect(failed).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(loaded.mock.contexts).toEqual([marker])
  expect(failed.mock.contexts).toEqual([missing])
  expect(createOffscreenCanvas).toHaveBeenCalledTimes(1)
})

it('composites the native source for ECharts export and preserves ordinary image sources', () => {
  const drawImage = vi.fn()
  const context = { drawImage }
  const offscreen = { getContext: () => context }
  vi.stubGlobal('wx', { createOffscreenCanvas: () => offscreen })
  const platform = install()
  const native = { width: 320, height: 200, getContext: () => ({} as CanvasRenderingContext2D) }
  const adapter = createCanvasAdapter({ id: 'chart', width: 320, height: 200, node: native })
  const target = platform.createCanvas!().getContext('2d')!
  target.drawImage(adapter as unknown as HTMLCanvasElement, 0, 0, 160, 100)
  const image = {} as HTMLImageElement
  target.drawImage(image, 10, 12)
  expect(drawImage.mock.calls).toEqual([[native, 0, 0, 160, 100], [image, 10, 12]])
  expect(drawImage.mock.contexts).toEqual([context, context])
})

it('fits the whole group, omits detached charts and releases the output on encoding failures', () => {
  const drawImage = vi.fn()
  const context = { drawImage }
  const target = {
    width: 0,
    height: 0,
    getContext: () => context,
    toDataURL: () => `data:image/png;base64,${target.width}x${target.height}`,
  }
  vi.stubGlobal('wx', { createOffscreenCanvas: () => target })
  function member(top: number) {
    const canvas = createCanvasAdapter({
      id: String(top),
      width: 200,
      height: 100,
      getLayout: () => ({ left: 10, top, width: 200, height: 100 }),
      node: { width: 400, height: 200, getContext: () => ({} as CanvasRenderingContext2D) },
    })
    return {
      getDom: () => canvas,
      getDevicePixelRatio: () => 2,
      isDisposed: () => false,
      getZr: () => ({ flush() {} }),
    } as unknown as EChartsType
  }
  const first = member(-20)
  const second = member(130)
  let visible = true
  try {
    setCanvasGroup(first, 'weekly')
    setCanvasGroup(second, 'weekly', () => visible)
    expect(exportCanvasGroup(first, {}, 50000, 4096)).toBe('data:image/png;base64,200x250')
    expect(drawImage.mock.calls.map(call => call.slice(1))).toEqual([[0, 0, 200, 100], [0, 150, 200, 100]])
    visible = false
    expect(exportCanvasGroup(first, {}, 100000, 4096)).toBe('data:image/png;base64,400x200')
    setCanvasGroup(first)
    expect(() => exportCanvasGroup(second, {}, 100000, 4096)).toThrow('No visible charts')
    visible = true
    expect(exportCanvasGroup(second, {}, 100000, 4096)).toBe('data:image/png;base64,400x200')
    target.toDataURL = () => 'data:,'
    expect(() => exportCanvasGroup(second, {}, 100000, 4096)).toThrow('empty image')
    expect([target.width, target.height]).toEqual([1, 1])
  }
  finally {
    setCanvasGroup(first)
    setCanvasGroup(second)
  }
})

it('exports real ECharts component layers and gradients without changing the displayed chart', () => {
  // 仅替代宿主画布，记录 CanvasRenderer 实际绘制的文字、底色和合成顺序。
  const frames: { width: number, height: number }[] = []
  let fail = false
  function canvas() {
    const marks: unknown[] = []
    function gradient(...coordinates: number[]) {
      const stops: [number, string][] = []
      return {
        coordinates,
        stops,
        addColorStop(offset: number, color: string) {
          stops.push([offset, color])
        },
      }
    }
    const context = {
      fillStyle: '',
      globalCompositeOperation: 'source-over',
      save() {},
      restore() {},
      setTransform() {},
      beginPath() {},
      rect() {},
      fill() {
        if (this.globalCompositeOperation === 'destination-out') {
          marks.push('window')
        }
      },
      stroke() {},
      measureText: (text: string) => ({ width: text.length * 6 }),
      clearRect() { marks.length = 0 },
      fillRect() { marks.push(this.fillStyle) },
      fillText(text: string) { marks.push(text) },
      createLinearGradient: gradient,
      createRadialGradient: gradient,
      drawImage(source: { marks: unknown[] }) {
        if (fail) {
          throw new Error('draw failed')
        }
        marks.push(...source.marks)
      },
    }
    const node = {
      marks,
      width: 100,
      height: 60,
      getContext: () => context as unknown as CanvasRenderingContext2D,
      toDataURL: () => JSON.stringify(marks),
    }
    frames.push(node)
    return node
  }
  vi.stubEnv('IS_MINIPROGRAM', 'true')
  vi.stubGlobal('wx', { createOffscreenCanvas: canvas })
  use([CanvasRenderer, TitleComponent])
  installEChartsCanvasPlatform({ init, setPlatformAPI })
  function createMember(id: string) {
    const screen = canvas()
    const adapter = createCanvasAdapter({ id, width: 100, height: 60, node: screen })
    const chart = init(adapter as unknown as HTMLCanvasElement, undefined, { renderer: 'canvas', width: 100, height: 60, devicePixelRatio: 1 })
    return { screen, chart }
  }
  const { chart, screen } = createMember('daily')
  const other = createMember('weekly')
  const tooltip = createEChartsTooltip(graphic.Rect)
  const popup = createEChartsOverlay(graphic.Rect)
  try {
    chart.setOption({ animation: false, title: { text: 'heading' }, backgroundColor: '#ddd' })
    chart.getZr().add(new graphic.Text({ style: { text: 'body', fill: '#222' } }))
    setCanvasGroup(chart, 'daily')
    const capture = (pixelRatio: number) => exportCanvasGroup(chart, {
      pixelRatio,
      excludeComponents: ['title'],
      backgroundColor: '#fff',
      connectedBackgroundColor: new graphic.LinearGradient(0, 0, 1, 1, [{ offset: 0, color: 'red' }, { offset: 1, color: 'blue' }]),
    }, 100000, 4096)
    chart.getZr().flush()
    const content = screen.marks.slice()
    tooltip.show(chart, { x: 20, y: 20 }, 30, 20)
    chart.getZr().flush()
    expect(screen.marks).toEqual([...content, 'window'])
    frames.length = 0
    expect(JSON.parse(exportCanvasGroup(chart, {}, 100000, 4096))).toEqual(content)
    expect(screen.marks).toEqual([...content, 'window'])
    for (const ratio of [1, 2]) {
      expect(JSON.parse(capture(ratio))).toEqual([
        { coordinates: [0, 0, 100 * ratio, 60 * ratio], stops: [[0, 'red'], [1, 'blue']] },
        '#fff',
        'body',
      ])
      expect(screen.marks).toEqual([...content, 'window'])
    }
    fail = true
    expect(() => capture(1)).toThrow('draw failed')
    expect(screen.marks).toEqual([...content, 'window'])
    expect(() => capture(2)).toThrow('draw failed')
    expect(screen.marks).toEqual([...content, 'window'])
    fail = false
    const filtered = exportCanvasGroup(chart, { excludeComponents: ['title'] }, 100000, 4096)
    expect(JSON.parse(filtered)).toEqual(['#ddd', 'body'])
    const gradient = Object.freeze(new graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: 'red' }]))
    for (const ratio of [1, 2]) {
      const image = exportCanvasGroup(chart, { backgroundColor: gradient, pixelRatio: ratio }, 100000, 4096)
      expect(JSON.parse(image)).toEqual([{ coordinates: [0, 0, 100 * ratio, 0], stops: [[0, 'red']] }, ...content.slice(1)])
    }
    const result = exportCanvasGroup(chart, {
      connectedBackgroundColor: new graphic.RadialGradient(0.5, 0.5, 0.5, [{ offset: 0, color: 'green' }]),
    }, 100000, 4096)
    expect(JSON.parse(result)).toEqual([{ coordinates: [50, 30, 0, 50, 30, 30], stops: [[0, 'green']] }, ...content])
    expect(screen.marks).toEqual([...content, 'window'])
    expect(content).toEqual(expect.arrayContaining(['#ddd', 'heading', 'body']))
    expect([screen.width, screen.height]).toEqual([100, 60])
    expect(frames.every(frame => frame.width === 1 && frame.height === 1)).toBe(true)

    const zr = other.chart.getZr()
    zr.add(new graphic.Text({ style: { text: 'bottom', fill: '#222' } }))
    zr.add(new graphic.Text({ zlevel: 1, style: { text: 'top', fill: '#333' } }))
    popup.show(other.chart, { left: 4, top: 5, width: 60, height: 40 })
    setCanvasGroup(other.chart, 'daily')
    expect(JSON.parse(exportCanvasGroup(chart, {}, 100000, 4096))).toEqual([...content, 'bottom', 'top'])
    expect(screen.marks).toEqual([...content, 'window'])
    expect(other.screen.marks).toEqual(['bottom', 'top', 'window'])
  }
  finally {
    tooltip.dispose()
    popup.dispose()
    setCanvasGroup(other.chart)
    other.chart.dispose()
    setCanvasGroup(chart)
    chart.dispose()
  }
})

it('reports a throwing src setter once after returning the native image', async () => {
  vi.useFakeTimers()
  const error = new Error('invalid URL')
  const native = {
    get src() {
      return ''
    },
    set src(_: string) {
      throw error
    },
  }
  vi.stubGlobal('wx', { createImage: () => native })
  const loaded = vi.fn()
  const failed = vi.fn()
  const image = install().loadImage!('invalid.png', loaded, failed)
  expect(image).toBe(native)
  expect(failed).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(failed.mock.contexts).toEqual([native])
  expect(failed).toHaveBeenCalledWith(error)
  expect(loaded).not.toHaveBeenCalled()
  expect([image.onload, image.onerror]).toEqual([null, null])
  expect(vi.getTimerCount()).toBe(0)
})

it('expires stalled host requests without an offscreen canvas and ignores late events', () => {
  vi.useFakeTimers()
  vi.stubGlobal('wx', { createImage: () => ({ src: '' }) })
  const platform = install()
  const loaded = vi.fn()
  const failed = vi.fn()
  const image = platform.loadImage!('local.png', loaded, failed)
  expect(image.src).toBe('local.png')
  expect(platform.measureText!('AB', '20px sans-serif').width).toBeCloseTo(22)
  const lateLoad = image.onload!
  const lateError = image.onerror!
  vi.advanceTimersByTime(30000)
  expect(failed).toHaveBeenCalledWith(expect.objectContaining({ name: 'TimeoutError' }))
  expect([image.onload, image.onerror]).toEqual([null, null])
  lateLoad.call(image, new Event('load'))
  lateError.call(image, 'network error')
  expect(failed.mock.contexts).toEqual([image])
  expect(loaded).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

function imageChart(id: string) {
  const drawImage = vi.fn()
  const context = { save() {}, restore() {}, setTransform() {}, clearRect() {}, drawImage }
  const adapter = createCanvasAdapter({ id, width: 80, height: 40, context2D: context as unknown as CanvasRenderingContext2D })
  const chart = init(adapter as unknown as HTMLCanvasElement, undefined, { renderer: 'canvas', width: 80, height: 40, devicePixelRatio: 1 })
  const zr = chart.getZr()
  return {
    chart,
    drawImage,
    add(src: string) {
      const onload = vi.fn()
      zr.add(new graphic.Image({ style: { image: src, width: 8, height: 8 }, onload }))
      zr.flush()
      return onload
    },
    flush: () => zr.flush(),
    dispose() {
      if (!chart.isDisposed()) {
        releaseCanvasImages(chart)
        chart.dispose()
      }
    },
  }
}

class HostImage {
  width = 0
  height = 0
  src = ''
  onload: (() => void) | null = null
  onerror: ((error?: unknown) => void) | null = null

  complete() {
    this.width = 8
    this.height = 8
    this.onload!()
  }
}

function installImageHost() {
  vi.stubEnv('IS_MINIPROGRAM', 'true')
  const images: HostImage[] = []
  vi.stubGlobal('wx', {
    createImage() {
      const image = new HostImage()
      images.push(image)
      return image
    },
  })
  use([CanvasRenderer])
  installEChartsCanvasPlatform({ init, setPlatformAPI })
  return images
}

it('waits for the exporting chart to paint its images, not other charts or failed requests', async () => {
  const images = installImageHost()
  const target = imageChart('export')
  const other = imageChart('outside')
  try {
    other.add('outside.png')
    target.add('broken-export.png')
    target.chart.getZr().add(new graphic.Image({ style: { image: 'export.png', width: 8, height: 8 } }))
    const capture = vi.fn()
    const ready = waitForCanvasImages(target.chart).then(capture)
    images[1]!.onerror!()
    await Promise.resolve()
    expect(capture).not.toHaveBeenCalled()
    const marker = images[2]!
    marker.complete()
    await ready
    expect(target.drawImage).toHaveBeenCalledWith(marker, 0, 0, 8, 8)
    expect(images[0]!.onload).toBeTypeOf('function')
  }
  finally {
    target.dispose()
    other.dispose()
  }
})

it('isolates strict failures from concurrent best-effort exports and unrelated charts', async () => {
  const images = installImageHost()
  const target = imageChart('strict')
  const other = imageChart('strict-other')
  try {
    target.add('strict-broken.png')
    target.add('strict-shared.png')
    other.add('strict-shared.png')
    const strict = expect(waitForCanvasImages(target.chart, undefined, true)).rejects.toThrow('Image load failed')
    const captured = vi.fn()
    const bestEffort = waitForCanvasImages(target.chart).then(captured)
    const otherReady = waitForCanvasImages(other.chart, undefined, true)
    images[0]!.onerror!()
    await strict
    expect(captured).not.toHaveBeenCalled()
    images[1]!.complete()
    await Promise.all([bestEffort, otherReady])
    expect(target.drawImage).toHaveBeenCalledWith(images[1], 0, 0, 8, 8)
    expect(other.drawImage).toHaveBeenCalledWith(images[1], 0, 0, 8, 8)
  }
  finally {
    target.dispose()
    other.dispose()
  }
})

it('preserves the host error for strict exports and rejects images without dimensions', async () => {
  const images = installImageHost()
  const target = imageChart('strict-invalid')
  try {
    const error = new Error('invalid image')
    target.add('strict-invalid.png')
    const failed = expect(waitForCanvasImages(target.chart, undefined, true)).rejects.toBe(error)
    images[0]!.onerror!(error)
    await failed

    target.add('strict-empty.png')
    const empty = expect(waitForCanvasImages(target.chart, undefined, true)).rejects.toThrow('Image load failed')
    images[1]!.onload!()
    await empty
    expect(target.drawImage).not.toHaveBeenCalled()
  }
  finally {
    target.dispose()
  }
})

it('cancels only the disposed export while another chart waits on the same image', async () => {
  const images = installImageHost()
  const first = imageChart('closing')
  const second = imageChart('open')
  try {
    first.add('export-shared.png')
    second.add('export-shared.png')
    const cancelled = expect(waitForCanvasImages(first.chart)).rejects.toThrow('disposed')
    const strict = expect(waitForCanvasImages(first.chart, undefined, true)).rejects.toThrow('disposed')
    const ready = waitForCanvasImages(second.chart)
    first.dispose()
    await Promise.all([cancelled, strict])
    images[0]!.complete()
    await ready
    expect(second.drawImage).toHaveBeenCalledWith(images[0], 0, 0, 8, 8)
    expect(first.drawImage).not.toHaveBeenCalled()
  }
  finally {
    first.dispose()
    second.dispose()
  }
})

it('shares the export deadline across redraws without cancelling the host request', async () => {
  vi.useFakeTimers()
  const images = installImageHost()
  const target = imageChart('deadline')
  try {
    target.add('first-pass.png').mockImplementationOnce(() => {
      target.add('second-pass.png')
    })
    const expired = expect(waitForCanvasImages(target.chart, 100)).rejects.toMatchObject({ name: 'TimeoutError' })
    const longer = waitForCanvasImages(target.chart, 200, true)
    vi.advanceTimersByTime(60)
    images[0]!.complete()
    await vi.advanceTimersByTimeAsync(40)
    await expired
    const ready = waitForCanvasImages(target.chart)
    images[1]!.complete()
    await Promise.all([ready, longer])
    expect(target.drawImage).toHaveBeenCalledWith(images[1], 0, 0, 8, 8)
  }
  finally {
    target.dispose()
  }
})

it('rejects an export when the underlying host image times out first', async () => {
  vi.useFakeTimers()
  installImageHost()
  const target = imageChart('host-timeout')
  try {
    target.add('stalled-export.png')
    vi.advanceTimersByTime(1000)
    const expired = expect(waitForCanvasImages(target.chart)).rejects.toMatchObject({ name: 'TimeoutError' })
    const strict = expect(waitForCanvasImages(target.chart, undefined, true)).rejects.toMatchObject({ name: 'TimeoutError' })
    vi.advanceTimersByTime(29000)
    await Promise.all([expired, strict])
  }
  finally {
    target.dispose()
  }
})

it('retries a failed URL on demand through the real ZRender cache without reviving old callbacks', () => {
  const images = installImageHost()
  const chart = imageChart('retry')
  try {
    const failed = chart.add('retry.png')
    const first = images[0]!
    const late = first.onload!
    first.onerror!()
    expect(failed).not.toHaveBeenCalled()
    expect(images).toHaveLength(1)
    const loaded = chart.add('retry.png')
    const next = images[1]!
    expect(next.src).toBe('retry.png')
    late()
    expect(loaded).not.toHaveBeenCalled()
    next.complete()
    chart.flush()
    expect(loaded).toHaveBeenCalledTimes(1)
    expect(failed).not.toHaveBeenCalled()
    expect(chart.drawImage).toHaveBeenCalledWith(next, 0, 0, 8, 8)
    chart.add('retry.png')
    expect(images).toHaveLength(2)
  }
  finally {
    chart.dispose()
  }
})

it('detaches only the disposed chart from shared loads and releases orphaned requests for reuse', () => {
  const images = installImageHost()
  const first = imageChart('first')
  const second = imageChart('second')
  try {
    const removed = first.add('shared.png')
    const live = second.add('shared.png')
    const abandoned = first.add('orphan.png')
    const shared = images[0]!
    const orphan = images[1]!
    const late = orphan.onload!
    first.dispose()
    expect([orphan.onload, orphan.onerror]).toEqual([null, null])
    shared.complete()
    second.flush()
    expect(removed).not.toHaveBeenCalled()
    expect(live).toHaveBeenCalledTimes(1)
    expect(second.drawImage).toHaveBeenCalledWith(shared, 0, 0, 8, 8)
    const resumed = second.add('orphan.png')
    const replacement = images[2]!
    late()
    expect(abandoned).not.toHaveBeenCalled()
    expect(resumed).not.toHaveBeenCalled()
    replacement.complete()
    second.flush()
    expect(second.drawImage).toHaveBeenCalledWith(replacement, 0, 0, 8, 8)
    expect(resumed).toHaveBeenCalledTimes(1)
  }
  finally {
    first.dispose()
    second.dispose()
  }
})
