import type { EChartsType } from 'echarts'
import type { EChartsEngine } from '../types'
import { TitleComponent } from 'echarts/components'
import { graphic, init, setPlatformAPI, use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { afterEach, expect, it, vi } from 'vitest'
import { createCanvasAdapter } from './canvas'
import { exportCanvasGroup, installEChartsCanvasPlatform, setCanvasGroup } from './echarts'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function install() {
  vi.stubEnv('IS_MINIPROGRAM', 'true')
  const setPlatformAPI = vi.fn<EChartsEngine['setPlatformAPI']>()
  installEChartsCanvasPlatform({ setPlatformAPI, init: vi.fn<EChartsEngine['init']>() })
  return setPlatformAPI.mock.calls[0]![0]
}

it('loads images through the WeChat offscreen canvas and resets fonts between measurements', () => {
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
      save() {},
      restore() {},
      setTransform() {},
      beginPath() {},
      rect() {},
      fill() {},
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
  const screen = canvas()
  const adapter = createCanvasAdapter({ id: 'daily', width: 100, height: 60, node: screen })
  const chart = init(adapter as unknown as HTMLCanvasElement, undefined, { renderer: 'canvas', width: 100, height: 60, devicePixelRatio: 1 })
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
    frames.length = 0
    for (const ratio of [1, 2]) {
      expect(JSON.parse(capture(ratio))).toEqual([
        { coordinates: [0, 0, 100 * ratio, 60 * ratio], stops: [[0, 'red'], [1, 'blue']] },
        '#fff',
        'body',
      ])
      expect(screen.marks).toEqual(expect.arrayContaining(['#ddd', 'heading', 'body']))
    }
    fail = true
    expect(() => capture(1)).toThrow('draw failed')
    expect(() => capture(2)).toThrow('draw failed')
    fail = false
    const filtered = exportCanvasGroup(chart, { excludeComponents: ['title'] }, 100000, 4096)
    expect(JSON.parse(filtered)).toEqual(['#ddd', 'body'])
    const gradient = Object.freeze(new graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: 'red' }]))
    for (const ratio of [1, 2]) {
      const image = exportCanvasGroup(chart, { backgroundColor: gradient, pixelRatio: ratio }, 100000, 4096)
      expect(JSON.parse(image)).toEqual([{ coordinates: [0, 0, 100 * ratio, 0], stops: [[0, 'red']] }, ...screen.marks.slice(1)])
    }
    const result = exportCanvasGroup(chart, {
      connectedBackgroundColor: new graphic.RadialGradient(0.5, 0.5, 0.5, [{ offset: 0, color: 'green' }]),
    }, 100000, 4096)
    expect(JSON.parse(result)).toEqual([{ coordinates: [50, 30, 0, 50, 30, 30], stops: [[0, 'green']] }, ...screen.marks])
    expect(screen.marks).toEqual(expect.arrayContaining(['#ddd', 'heading', 'body']))
    expect([screen.width, screen.height]).toEqual([100, 60])
    expect(frames.every(frame => frame.width === 1 && frame.height === 1)).toBe(true)
  }
  finally {
    setCanvasGroup(chart)
    chart.dispose()
  }
})

it('uses the host image constructor without requiring an offscreen canvas', () => {
  vi.stubGlobal('wx', { createImage: () => ({ src: '' }) })
  const platform = install()
  expect(platform.loadImage!('local.png', vi.fn(), vi.fn()).src).toBe('local.png')
  expect(platform.measureText!('AB', '20px sans-serif').width).toBeCloseTo(22)
})
