import type { EChartsType } from 'echarts'
import type { EChartsEngine } from '../types'
import type { CanvasNodeLike, LegacyCanvasContext } from './canvas'
import { fitCanvas } from './budget'
import { canvasDataURL, createCompositeCanvas } from './canvas'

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

// 与当前引擎模块共享生命周期；离组和销毁时移除，不收集普通单图。
const groupedCharts = new Set<EChartsType>()

export function setCanvasGroup(chart: EChartsType, group?: string) {
  chart.group = group ?? ''
  if (group) {
    groupedCharts.add(chart)
  }
  else {
    groupedCharts.delete(chart)
  }
}

/** 按逻辑布局合成同组图表，避免在微信离屏画布上额外创建常驻 ZRender 实例。 */
export function exportCanvasGroup(
  chart: EChartsType,
  options: NonNullable<Parameters<EChartsType['getConnectedDataURL']>[0]>,
  maxPixels: number,
  maxSide: number,
) {
  const members = []
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const member of groupedCharts) {
    if (member.group !== chart.group || member.isDisposed()) {
      continue
    }
    const rect = member.getDom().getBoundingClientRect()
    members.push({ member, rect })
    left = Math.min(left, rect.left)
    top = Math.min(top, rect.top)
    right = Math.max(right, rect.right)
    bottom = Math.max(bottom, rect.bottom)
  }
  const width = right - left
  const height = bottom - top
  const { ratio } = fitCanvas({ width, height, ratio: options.pixelRatio ?? chart.getDevicePixelRatio(), maxPixels, maxSide, legacy: false })
  const target = createCompositeCanvas(createCanvas())
  try {
    target.width = Math.floor(width * ratio)
    target.height = Math.floor(height * ratio)
    const context = target.getContext('2d')
    if (typeof options.connectedBackgroundColor === 'string') {
      context.fillStyle = options.connectedBackgroundColor
      context.fillRect(0, 0, target.width, target.height)
    }
    for (const { member, rect } of members) {
      member.getZr().flush()
      const source = ratio <= member.getDevicePixelRatio() && options.backgroundColor == null
        ? member.getDom() as HTMLCanvasElement
        : member.renderToCanvas({ pixelRatio: ratio, backgroundColor: options.backgroundColor ?? 'transparent' })
      context.drawImage(source, (rect.left - left) * ratio, (rect.top - top) * ratio, rect.width * ratio, rect.height * ratio)
    }
    return canvasDataURL(target, options.type === 'jpeg' ? 'image/jpeg' : 'image/png')
  }
  finally {
    target.width = 1
    target.height = 1
  }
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
