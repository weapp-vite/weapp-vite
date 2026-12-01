import type { CanvasNodeLike, LegacyCanvasContext } from './canvas'
import * as echarts from 'echarts/core'

interface MiniProgramCanvasApi {
  createImage?: () => { src: string, onload?: () => void, onerror?: () => void }
  createOffscreenCanvas?: (options?: { type?: '2d', width?: number, height?: number }) => CanvasNodeLike
  createCanvas?: () => CanvasNodeLike
}

type HostGlobals = typeof globalThis & {
  wx?: MiniProgramCanvasApi
  my?: MiniProgramCanvasApi
  tt?: MiniProgramCanvasApi
  swan?: MiniProgramCanvasApi
  jd?: MiniProgramCanvasApi
  xhs?: MiniProgramCanvasApi
}

const installedApis = new WeakSet<object>()

function hostApi(): MiniProgramCanvasApi | undefined {
  const globals = globalThis as HostGlobals
  return globals.wx ?? globals.my ?? globals.tt ?? globals.swan ?? globals.jd ?? globals.xhs
}

function createCanvas(): CanvasNodeLike | HTMLCanvasElement {
  const api = hostApi()
  const canvas = api?.createOffscreenCanvas?.({ type: '2d', width: 300, height: 150 }) ?? api?.createCanvas?.()
  if (canvas) {
    return canvas
  }
  throw new Error('The host does not provide an offscreen canvas.')
}

function createImage() {
  const image = hostApi()?.createImage?.()
  if (image) {
    return image
  }
  throw new Error('The host does not provide an image constructor.')
}

function measureText(text: string, font?: string) {
  try {
    const context = createCanvas().getContext('2d')
    if (!context) {
      throw new Error('Canvas 2D context is unavailable.')
    }
    if (font && 'font' in context) {
      context.font = font
    }
    return context.measureText(text)
  }
  catch {
    const size = Number(/([\d.]+)px/.exec(font ?? '')?.[1] ?? 12)
    return { width: text.length * size * 0.55 }
  }
}

export function installEChartsCanvasPlatform(api: typeof echarts = echarts): void {
  if (installedApis.has(api) || !import.meta.env.IS_MINIPROGRAM) {
    return
  }
  api.setPlatformAPI({
    createCanvas: createCanvas as () => HTMLCanvasElement,
    loadImage: createImage as never,
    measureText,
  })
  installedApis.add(api)
}

export function resolveHostCanvasApi() {
  return hostApi()
}

export function resolveLegacyContext(value: unknown): LegacyCanvasContext | undefined {
  if (value && typeof value === 'object' && 'draw' in value) {
    return value as LegacyCanvasContext
  }
  return undefined
}
