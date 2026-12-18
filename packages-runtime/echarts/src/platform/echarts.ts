import type { EChartsEngine } from '../types'
import type { CanvasNodeLike, LegacyCanvasContext } from './canvas'
import { createCompositeCanvas } from './canvas'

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

function createCanvas(): CanvasNodeLike {
  const api = hostApi()
  const canvas = api?.createOffscreenCanvas?.({ type: '2d', width: 300, height: 150 }) ?? api?.createCanvas?.()
  if (canvas) {
    return canvas
  }
  throw new Error('The host does not provide an offscreen canvas.')
}

export function installEChartsCanvasPlatform(api: EChartsEngine): void {
  if (installedApis.has(api.setPlatformAPI) || !import.meta.env.IS_MINIPROGRAM) {
    return
  }

  // 只缓存平台自己的离屏画布，不持有页面卸载后失效的 Canvas 节点。
  let scratch: CanvasNodeLike | undefined
  let context: CanvasRenderingContext2D | undefined
  api.setPlatformAPI({
    createCanvas: () => createCompositeCanvas(createCanvas()) as HTMLCanvasElement,
    loadImage(src, onload, onerror) {
      const image = hostApi()?.createImage?.() ?? (scratch ??= createCanvas()).createImage?.()
      if (!image) {
        throw new Error('The host does not provide an image constructor.')
      }
      image.onload = onload
      image.onerror = onerror
      image.src = src
      // zrender 的类型固定为 DOM Image，微信绘制时必须保留原生图片对象。
      return image as unknown as HTMLImageElement
    },
    measureText(text, font = '12px sans-serif') {
      try {
        context ??= (scratch ??= createCanvas()).getContext('2d')
        if (context.font !== font) {
          context.font = font
        }
        return context.measureText(text)
      }
      catch {
        const size = Number(/([\d.]+)px/.exec(font)?.[1] ?? 12)
        return { width: text.length * size * 0.55 }
      }
    },
  })
  installedApis.add(api.setPlatformAPI)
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
