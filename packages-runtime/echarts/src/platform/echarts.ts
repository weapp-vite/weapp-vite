import type { EChartsType } from 'echarts'
import type { ComponentView } from 'echarts/core'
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
const groupedCharts = new Map<EChartsType, (() => boolean) | undefined>()

export function setCanvasGroup(chart: EChartsType, group?: string, isVisible?: () => boolean) {
  chart.group = group ?? ''
  if (group) {
    groupedCharts.set(chart, isVisible)
  }
  else {
    groupedCharts.delete(chart)
  }
}

type GroupExportOptions = NonNullable<Parameters<EChartsType['getConnectedDataURL']>[0]>

function fillBackground(context: CanvasRenderingContext2D, color: GroupExportOptions['backgroundColor'], width: number, height: number, left = 0, top = 0) {
  if (!color) {
    return false
  }
  if (typeof color === 'string') {
    context.fillStyle = color
  }
  else if ('colorStops' in color) {
    // 全局渐变按物理坐标绘制，相对渐变以当前背景的绘制区域为边界。
    const w = color.global ? 1 : width
    const h = color.global ? 1 : height
    const radial = color.type === 'radial'
    const x = left + (color.x ?? (radial ? 0.5 : 0)) * w
    const y = top + (color.y ?? (radial ? 0.5 : 0)) * h
    const gradient = radial
      ? context.createRadialGradient(x, y, 0, x, y, (color.r ?? 0.5) * Math.min(w, h))
      : context.createLinearGradient(x, y, left + (color.x2 ?? 1) * w, top + (color.y2 ?? 0) * h)
    for (const { offset, color: stop } of color.colorStops) {
      gradient.addColorStop(offset, stop)
    }
    context.fillStyle = gradient
  }
  else {
    return false
  }
  context.fillRect(left, top, width, height)
  return true
}

function drawMember(
  context: CanvasRenderingContext2D,
  member: EChartsType,
  options: GroupExportOptions,
  ratio: number,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const zr = member.getZr()
  zr.flush()
  const dom = member.getDom() as HTMLCanvasElement
  const { backgroundColor, excludeComponents } = options
  const excluded = excludeComponents?.length
    ? zr.storage.getRoots().filter((root) => {
        const info = (root as ComponentView['group']).__ecComponentInfo
        return !root.ignore && info && excludeComponents.includes(info.mainType)
      })
    : undefined
  const nativeScale = ratio <= member.getDevicePixelRatio()
  if (nativeScale && backgroundColor == null && !excluded?.length) {
    context.drawImage(dom, x, y, width, height)
    return
  }
  // 低倍率时 ZRender 复用屏幕图层，已绘制的底色会盖住导出底色。
  const original = zr.getBackgroundColor()
  const repaint = nativeScale && (excluded?.length || (original && original !== 'transparent'))
  const useScreen = nativeScale && (backgroundColor == null || fillBackground(context, backgroundColor, width, height, x, y))
  let source = dom
  try {
    excluded?.forEach((root) => {
      root.ignore = true
    })
    if (repaint) {
      // 重新指定背景也会让脏矩形模式重绘被排除组件原来覆盖的区域。
      zr.painter.setBackgroundColor(backgroundColor == null ? original : 'transparent')
      zr.painter.refresh({ paintAll: true })
    }
    if (!useScreen) {
      // 纯 ZRender 场景没有 ECharts 模型；渐变缓存也不能写回调用方的配置。
      const color = backgroundColor ?? (original as GroupExportOptions['backgroundColor']) ?? 'transparent'
      source = member.renderToCanvas({ pixelRatio: ratio, backgroundColor: typeof color === 'string' ? color : { ...color } })
    }
    context.drawImage(source, x, y, width, height)
  }
  finally {
    excluded?.forEach((root) => {
      root.ignore = false
    })
    if (source !== dom) {
      source.width = 1
      source.height = 1
    }
    if (repaint) {
      zr.painter.setBackgroundColor(original)
      zr.painter.refresh({ paintAll: true })
    }
    else if (excluded?.length) {
      // 高倍率只重建显示列表，不重绘屏幕；恢复命中检测所用的列表。
      zr.storage.updateDisplayList()
    }
  }
}

/** 按逻辑布局合成同组图表，避免在微信离屏画布上额外创建常驻 ZRender 实例。 */
export function exportCanvasGroup(
  chart: EChartsType,
  options: GroupExportOptions,
  maxPixels: number,
  maxSide: number,
) {
  const members = []
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const [member, isVisible] of groupedCharts) {
    if (member.isDisposed()) {
      groupedCharts.delete(member)
      continue
    }
    if (member.group !== chart.group || isVisible?.() === false) {
      continue
    }
    const rect = member.getDom().getBoundingClientRect()
    if (!(rect.width > 0 && rect.height > 0)) {
      continue
    }
    members.push({ member, rect })
    left = Math.min(left, rect.left)
    top = Math.min(top, rect.top)
    right = Math.max(right, rect.right)
    bottom = Math.max(bottom, rect.bottom)
  }
  if (!members.length) {
    throw new Error('No visible charts in the canvas group.')
  }
  const width = right - left
  const height = bottom - top
  const { ratio } = fitCanvas({ width, height, ratio: options.pixelRatio ?? chart.getDevicePixelRatio(), maxPixels, maxSide, legacy: false })
  const target = createCompositeCanvas(createCanvas())
  try {
    target.width = Math.floor(width * ratio)
    target.height = Math.floor(height * ratio)
    const context = target.getContext('2d')
    fillBackground(context, options.connectedBackgroundColor, target.width, target.height)
    for (const { member, rect } of members) {
      drawMember(context, member, options, ratio, (rect.left - left) * ratio, (rect.top - top) * ratio, rect.width * ratio, rect.height * ratio)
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
