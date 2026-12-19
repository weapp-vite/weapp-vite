import type { EChartsType } from 'echarts'
import type { ComponentView } from 'echarts/core'
import type { EChartsEngine, ZRenderInstance } from '../types'
import type { CanvasNodeLike, LegacyCanvasContext } from './canvas'
import type { CanvasRotation } from './rotation'
import { fitCanvas } from './budget'
import { canvasDataURL, createCompositeCanvas, measureCanvasText } from './canvas'
import { withExportMasksHidden } from './export-mask'
import { canvasRotation } from './rotation'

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
  if (import.meta.env.IS_WEB && typeof document !== 'undefined') {
    return document.createElement('canvas') as unknown as CanvasNodeLike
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
    const rotation = (dom as HTMLCanvasElement & { [canvasRotation]?: CanvasRotation })[canvasRotation]
    if (rotation?.angle && source !== dom) {
      // 高倍率由 ZRender 重绘逻辑图元，只有直接读取屏幕时才已经旋转。
      const w = rotation.swap ? height : width
      const h = rotation.swap ? width : height
      const m = rotation.matrix(w, h)
      context.save()
      try {
        context.setTransform(m.a, m.b, -m.b, m.a, x + m.x, y + m.y)
        context.drawImage(source, 0, 0, w, h)
      }
      finally {
        context.restore()
      }
    }
    else {
      context.drawImage(source, x, y, width, height)
    }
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

/** 单图带倍率、背景或排除项时复用组合导出的绘制路径。 */
export function exportRotatedChart(chart: EChartsType, options: GroupExportOptions, ratio: number) {
  const rect = chart.getDom().getBoundingClientRect()
  const target = createCompositeCanvas(createCanvas())
  try {
    target.width = Math.max(1, Math.floor(rect.width * ratio))
    target.height = Math.max(1, Math.floor(rect.height * ratio))
    drawMember(target.getContext('2d'), chart, options, ratio, 0, 0, target.width, target.height)
    return canvasDataURL(target, options.type === 'jpeg' ? 'image/jpeg' : 'image/png')
  }
  finally {
    target.width = 1
    target.height = 1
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
      member.getZr().flush()
      withExportMasksHidden(member, () => {
        drawMember(context, member, options, ratio, (rect.left - left) * ratio, (rect.top - top) * ratio, rect.width * ratio, rect.height * ratio)
      })
    }
    return canvasDataURL(target, options.type === 'jpeg' ? 'image/jpeg' : 'image/png')
  }
  finally {
    target.width = 1
    target.height = 1
  }
}

type ImageListener = (event?: unknown) => void
type ImageLoader = (src: string, onload: ImageListener, onerror: ImageListener) => CanvasImage
type CanvasImage = HTMLImageElement & {
  __zrImageSrc?: string
  __cachedImgObj?: ImageEntry | null
}
interface ImageEntry {
  image: CanvasImage
  pending: { hostEl: { __zr?: ZRenderInstance | null } }[]
}

const loadingImages = new Map<CanvasImage, ImageListener>()
const imageTimeout = 30000

const imageWaits = new Set<{
  chart: EChartsType
  images: Set<CanvasImage>
  strict: boolean
  finish: (error?: Error) => void
}>()

function imageTimeoutError(ms: number) {
  const error = new Error(`Image load timed out after ${ms} ms.`)
  error.name = 'TimeoutError'
  return error
}

/** 只等待本图的 ZRender 订阅；重绘产生的新请求也共用本次导出的时限。 */
export async function waitForCanvasImages(chart: EChartsType, timeout = imageTimeout, strict = false) {
  const budget = timeout > 0 && timeout <= 2147483647 ? timeout : imageTimeout
  const deadline = Date.now() + budget
  while (!chart.isDisposed()) {
    const zr = chart.getZr()
    zr.flush()
    if (chart.isDisposed()) {
      break
    }
    let pending: Set<CanvasImage> | undefined
    for (const image of loadingImages.keys()) {
      if (image.__cachedImgObj?.pending.some(item => item.hostEl.__zr === zr)) {
        pending ??= new Set()
        pending.add(image)
      }
    }
    if (!pending) {
      return
    }
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      throw imageTimeoutError(budget)
    }
    const images = pending
    await new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>
      const wait = {
        chart,
        images,
        strict,
        finish(error?: Error) {
          clearTimeout(timer)
          imageWaits.delete(this)
          if (error) {
            reject(error)
          }
          else {
            resolve()
          }
        },
      }
      timer = setTimeout(() => wait.finish(imageTimeoutError(budget)), remaining)
      imageWaits.add(wait)
    })
  }
  throw new Error('The chart was disposed during export.')
}

// ZRender 6.1 的私有 LRU 没有按 URL 删除的入口。失败后若保留空图，后续同址请求
// 只会追加 pending，不再调用 loadImage。仅让本条目在下一次读取时重新创建原生图片。
function allowImageReload(entry: ImageEntry, src: string, load: ImageLoader, onload: ImageListener, onerror: ImageListener) {
  Object.defineProperty(entry, 'image', {
    configurable: true,
    get() {
      const image = load(src, onload, onerror)
      image.__zrImageSrc = src
      image.__cachedImgObj = entry
      Object.defineProperty(entry, 'image', { configurable: true, writable: true, value: image })
      return image
    },
  })
}

/** 在 dispose 断开图元和渲染器之前移除订阅，不影响其他图表共享的图片。 */
export function releaseCanvasImages(chart: EChartsType) {
  for (const wait of imageWaits) {
    if (wait.chart === chart) {
      wait.finish(new Error('The chart was disposed during export.'))
    }
  }
  if (!loadingImages.size || chart.isDisposed()) {
    return
  }
  const zr = chart.getZr()
  for (const [image, cancel] of loadingImages) {
    const pending = image.__cachedImgObj?.pending
    if (!pending) {
      continue
    }
    let kept = 0
    for (const item of pending) {
      const owner = item.hostEl.__zr
      if (owner !== zr && owner !== null) {
        pending[kept++] = item
      }
    }
    pending.length = kept
    if (!kept) {
      cancel()
    }
  }
}

export function installEChartsCanvasPlatform(api: EChartsEngine): void {
  if (installedApis.has(api.setPlatformAPI) || !import.meta.env.IS_MINIPROGRAM) {
    return
  }

  // 只缓存平台自己的离屏画布，不持有页面卸载后失效的 Canvas 节点。
  let scratch: CanvasNodeLike | undefined
  let context: CanvasRenderingContext2D | undefined
  const loadImage: ImageLoader = (src, onload, onerror) => {
    const native = hostApi()?.createImage?.() ?? (scratch ??= createCanvas()).createImage?.()
    if (!native) {
      throw new Error('The host does not provide an image constructor.')
    }
    // ZRender 的类型固定为 DOM Image，微信绘制时必须保留原生图片对象。
    const image = native as unknown as CanvasImage
    let assigning = true
    let settled = false
    let timer: ReturnType<typeof setTimeout>

    function notify(loaded: boolean, event: unknown) {
      loadingImages.delete(image)
      const entry = image.__cachedImgObj
      if (entry && (!loaded || !image.width || !image.height)) {
        // ZRender 成败共用同一个回调；不能把无尺寸的图片交给图元的 onload 做布局。
        loaded = false
        entry.pending.length = 0
        allowImageReload(entry, src, loadImage, onload, onerror)
      }
      try {
        const listener = loaded ? onload : onerror
        listener.call(image, event)
      }
      finally {
        // 图元回调抛错时，LRU 也不能继续持有图表。
        if (entry) {
          entry.pending.length = 0
        }
        for (const wait of imageWaits) {
          if (!wait.images.delete(image)) {
            continue
          }
          if (!loaded && (wait.strict || (event instanceof Error && event.name === 'TimeoutError'))) {
            wait.finish(event instanceof Error ? event : new Error('Image load failed.'))
          }
          else if (!wait.images.size) {
            wait.finish()
          }
        }
      }
    }

    function finish(loaded: boolean, event: unknown) {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      image.onload = null
      image.onerror = null
      // 同步命中缓存或赋值抛错时，等 ZRender 在返回值上挂好 pending 再通知。
      if (assigning) {
        void Promise.resolve().then(() => notify(loaded, event))
      }
      else {
        notify(loaded, event)
      }
    }

    const fail: ImageListener = error => finish(false, error)
    timer = setTimeout(() => fail(imageTimeoutError(imageTimeout)), imageTimeout)
    loadingImages.set(image, fail)
    image.onload = event => finish(true, event)
    image.onerror = fail
    try {
      image.src = src
    }
    catch (error) {
      fail(error)
    }
    assigning = false
    return image
  }

  api.setPlatformAPI({
    createCanvas: () => createCompositeCanvas(createCanvas()) as HTMLCanvasElement,
    loadImage,
    measureText(text, font = '12px sans-serif') {
      try {
        context ??= (scratch ??= createCanvas()).getContext('2d')
      }
      catch {
        // 不支持离屏画布时仍可按字体估算。
      }
      return measureCanvasText(context, text, font)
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
