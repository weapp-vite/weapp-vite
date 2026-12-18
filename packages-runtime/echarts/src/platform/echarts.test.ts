import type { EChartsEngine } from '../types'
import { afterEach, expect, it, vi } from 'vitest'
import { createCanvasAdapter } from './canvas'
import { installEChartsCanvasPlatform } from './echarts'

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

it('uses the host image constructor without requiring an offscreen canvas', () => {
  vi.stubGlobal('wx', { createImage: () => ({ src: '' }) })
  const platform = install()
  expect(platform.loadImage!('local.png', vi.fn(), vi.fn()).src).toBe('local.png')
  expect(platform.measureText!('AB', '20px sans-serif').width).toBeCloseTo(22)
})
