import type { CanvasRotation } from './rotation'
import { canvasRotation, rotateContext } from './rotation'

export interface LegacyCanvasContext {
  [key: string]: unknown
  draw?: (reserve?: boolean, callback?: () => void) => void
  drawImage?: (...args: unknown[]) => void
  setFillStyle?: (value: unknown) => void
  setStrokeStyle?: (value: unknown) => void
  setFontSize?: (value: number) => void
  setLineWidth?: (value: number) => void
  setLineCap?: (value: string) => void
  setLineJoin?: (value: string) => void
  setMiterLimit?: (value: number) => void
  setGlobalAlpha?: (value: number) => void
  setShadow?: (x: number, y: number, blur: number, color: string) => void
  setTextAlign?: (value: string) => void
  setTextBaseline?: (value: string) => void
  setLineDash?: (segments: number[], offset?: number) => void
  createLinearGradient?: (x: number, y: number, x2: number, y2: number) => LegacyGradient
  createRadialGradient?: (x: number, y: number, radius: number, x2: number, y2: number, radius2: number) => LegacyGradient
  createCircularGradient?: (x: number, y: number, radius: number) => LegacyGradient
  measureText?: (text: string) => { width: number }
}

export interface LegacyGradient {
  addColorStop: (offset: number, color: string) => void
}

export interface CanvasNodeLike {
  toDataURL?: (type: string, quality: number) => string
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D
  requestAnimationFrame?: (callback: FrameRequestCallback) => number
  cancelAnimationFrame?: (id: number) => void
  createImage?: () => { src: string, onload?: () => void, onerror?: () => void }
}

export interface EChartsCanvasLike {
  getBoundingClientRect: () => { left: number, top: number, right: number, bottom: number, width: number, height: number }
  toDataURL: (type?: string, quality?: number) => string
  readonly tagName: 'canvas'
  readonly style: Record<string, string>
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D | LegacyCanvasContext
  setAttribute: (name: string, value: string | number) => void
  getAttribute: (name: string) => string | number | undefined
  addEventListener: (name: string, listener: EventListener) => void
  removeEventListener: (name: string, listener: EventListener) => void
  dispatchEvent: (event: Event) => boolean
  requestAnimationFrame: (callback: FrameRequestCallback) => number
  cancelAnimationFrame: (id: number) => void
  createImage?: () => { src: string, onload?: () => void, onerror?: () => void }
}

// 微信独立分包拥有自己的模块副本，但不同页面的原生画布可能同时存活。
const canvasSequence = Symbol.for('@wevu/echarts/canvas-sequence')
const canvasSource = Symbol.for('@wevu/echarts/canvas-source')

export function createEChartsCanvasId(): string {
  const host = globalThis as typeof globalThis & { [canvasSequence]?: number }
  const id = (host[canvasSequence] ?? 0) + 1
  host[canvasSequence] = id
  return `wevu-echarts-${id}`
}

const styleSetters: Record<string, keyof LegacyCanvasContext> = {
  fillStyle: 'setFillStyle',
  strokeStyle: 'setStrokeStyle',
  lineWidth: 'setLineWidth',
  lineCap: 'setLineCap',
  lineJoin: 'setLineJoin',
  miterLimit: 'setMiterLimit',
  globalAlpha: 'setGlobalAlpha',
  textAlign: 'setTextAlign',
  textBaseline: 'setTextBaseline',
}

function fontPixels(font: string) {
  const match = /(?:^|\s)(\d+(?:\.\d+)?|\.\d+)(px|pt)\b/i.exec(font)
  if (match) {
    const size = Number(match[1])
    if (size > 0 && Number.isFinite(size)) {
      return match[2]!.toLowerCase() === 'pt' ? size * 4 / 3 : size
    }
  }
}

/** 无离屏画布时按码点估算，避免把中文算成半角或把代理对算成两个字。 */
function estimateText(text: string, font: string) {
  let units = 0
  for (const char of text) {
    units += char.charCodeAt(0) < 0x2E80 ? 0.55 : 1
  }
  return { width: units * (fontPixels(font) ?? 12) }
}

type TextContext = Pick<LegacyCanvasContext, 'measureText' | 'setFontSize'> & { font?: unknown }

/** 平台测量使用专用画布；旧版绘制上下文已设置好字号，测量时不再写入字体。 */
export function measureCanvasText(context: TextContext | null | undefined, text: string, font: string, applyFont = true) {
  if (context && typeof context.measureText === 'function') {
    try {
      if (applyFont && context.font !== font) {
        if (!('font' in context) && context.setFontSize) {
          context.setFontSize(fontPixels(font) ?? 12)
        }
        else {
          context.font = font
        }
      }
      const metrics = context.measureText(text)
      if (Number.isFinite(metrics?.width) && metrics.width >= 0) {
        return metrics
      }
    }
    catch {
      // 部分宿主虽暴露 measureText，但在离屏画布上不可用。
    }
  }
  return estimateText(text, font)
}

/** 缺少渐变接口时选起始色，避免把无效的渐变对象传给原生样式接口。 */
class SolidGradient {
  color = 'transparent'
  private offset = Infinity

  addColorStop(offset: number, color: string) {
    if (offset < this.offset) {
      this.offset = offset
      this.color = color
    }
  }

  toString() {
    return this.color
  }
}

/** 仅在缺失渐变接口的原生画布上转换降级颜色，保留宿主的样式读写。 */
function adaptGradientStyle(context: CanvasRenderingContext2D, key: 'fillStyle' | 'strokeStyle') {
  let owner = context
  let descriptor = Object.getOwnPropertyDescriptor(owner, key)
  while (!descriptor && Object.getPrototypeOf(owner)) {
    owner = Object.getPrototypeOf(owner)
    descriptor = Object.getOwnPropertyDescriptor(owner, key)
  }
  if (owner === context && !descriptor?.configurable) {
    // 不可重定义的原生属性由宿主执行字符串转换。
    return
  }
  let style = context[key]
  Object.defineProperty(context, key, {
    configurable: true,
    enumerable: descriptor?.enumerable ?? true,
    get: descriptor?.get ?? (() => style),
    set(value) {
      const paint = value instanceof SolidGradient ? value.color : value
      if (descriptor?.set) {
        descriptor.set.call(context, paint)
      }
      else {
        style = paint
      }
    },
  })
}

type Radius = number | DOMPointInit

/** 仅追加子路径；保持负宽高的绕行方向，避免环形裁剪变成实心。 */
function roundRect(this: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radii: Radius | Iterable<Radius> = 0) {
  const values = typeof radii === 'object' && Symbol.iterator in radii ? radii : [radii]
  const corners = Array.from(values, (value) => {
    const rx = typeof value === 'number' ? value : value.x ?? 0
    const ry = typeof value === 'number' ? value : value.y ?? 0
    if (rx < 0 || ry < 0) {
      throw new RangeError('Corner radii must not be negative.')
    }
    return { rx, ry }
  })
  if (!corners.length || corners.length > 4) {
    throw new RangeError('Expected one to four corner radii.')
  }
  if (!Number.isFinite(x + y + width + height) || corners.some(({ rx, ry }) => !Number.isFinite(rx + ry))) {
    return
  }
  const a = corners[0]!
  const [, b = a, c = a, d = b] = corners
  const horizontal = Math.max(a.rx + b.rx, c.rx + d.rx)
  const vertical = Math.max(a.ry + d.ry, b.ry + c.ry)
  const scale = Math.min(1, horizontal ? Math.abs(width) / horizontal : 1, vertical ? Math.abs(height) / vertical : 1)
  const sx = Math.sign(width) * scale
  const sy = Math.sign(height) * scale
  const corner = (cx: number, cy: number, dx: number, dy: number, ex: number, ey: number) => {
    this.lineTo(cx + dx, cy + dy)
    const r = Math.abs(dx || dy)
    if (!r || !(ex || ey)) {
      this.lineTo(cx + ex, cy + ey)
    }
    else if (r === Math.abs(ex || ey) && typeof this.arcTo === 'function') {
      this.arcTo(cx, cy, cx + ex, cy + ey, r)
    }
    else if (typeof this.bezierCurveTo === 'function') {
      // 四分之一椭圆的三次贝塞尔控制点距角点的比例。
      const k = 1 - 4 * (Math.SQRT2 - 1) / 3
      this.bezierCurveTo(cx + k * dx, cy + k * dy, cx + k * ex, cy + k * ey, cx + ex, cy + ey)
    }
    else {
      this.quadraticCurveTo(cx, cy, cx + ex, cy + ey)
    }
  }
  this.moveTo(x + a.rx * sx, y)
  corner(x + width, y, -b.rx * sx, 0, 0, b.ry * sy)
  corner(x + width, y + height, 0, -c.ry * sy, -c.rx * sx, 0)
  corner(x, y + height, d.rx * sx, 0, 0, -d.ry * sy)
  corner(x, y, 0, a.ry * sy, a.rx * sx, 0)
  this.closePath()
  this.moveTo(x, y)
}

/** 不用函数参数个数猜测重载支持；只在宿主拒绝规则参数时退回默认绕行规则。 */
function adaptFillRule(context: object, method: CallableFunction) {
  const draw = method as (first?: CanvasFillRule | Path2D, rule?: CanvasFillRule) => void
  let supportsRule = true
  return (first?: CanvasFillRule | Path2D, rule?: CanvasFillRule) => {
    if (first === undefined) {
      return draw.call(context)
    }
    if (typeof first !== 'string' && rule === undefined) {
      return draw.call(context, first)
    }
    if (supportsRule) {
      try {
        return rule === undefined ? draw.call(context, first) : draw.call(context, first, rule)
      }
      catch (error) {
        if (!(error instanceof TypeError) && !(error instanceof Error && error.name === 'NotSupportedError')) {
          throw error
        }
        supportsRule = false
      }
    }
    return typeof first === 'string' ? draw.call(context) : draw.call(context, first)
  }
}

/** 仅支持命令式字号的宿主无法回读字体，保存和恢复画笔时同步测量所用的字体。 */
function adaptFont(context: Partial<CanvasRenderingContext2D>, host: TextContext) {
  if ('font' in host || typeof host.setFontSize !== 'function') {
    return
  }
  let font = '10px sans-serif'
  Object.defineProperty(context, 'font', {
    configurable: true,
    get: () => font,
    set(value: string) {
      const size = fontPixels(value)
      if (size) {
        host.setFontSize!(size)
        font = value
      }
    },
  })
  const { save, restore } = context
  if (save && restore) {
    const stack: string[] = []
    context.save = () => {
      save.call(context)
      stack.push(font)
    }
    context.restore = () => {
      restore.call(context)
      font = stack.pop() ?? font
    }
  }
}

function completeDrawing(context: Partial<CanvasRenderingContext2D>, host: Pick<LegacyCanvasContext, 'createCircularGradient'>) {
  if (typeof context.createLinearGradient !== 'function') {
    context.createLinearGradient = () => new SolidGradient()
  }
  if (typeof context.createRadialGradient !== 'function') {
    const circular = host.createCircularGradient
    context.createRadialGradient = typeof circular === 'function'
      ? (_x, _y, _r, x, y, r) => circular.call(host, x, y, r)
      : () => new SolidGradient()
  }
  if (typeof context.roundRect !== 'function') {
    context.roundRect = roundRect
  }
}

const adaptedRules = new WeakSet<CanvasRenderingContext2D>()

/** 只补当前画布实例缺失的能力；完整 2D 上下文不经过代理。 */
function adaptCanvas2D(context: CanvasRenderingContext2D) {
  const host = context as CanvasRenderingContext2D & Pick<LegacyCanvasContext, 'createCircularGradient' | 'setFontSize'>
  if (typeof context.createLinearGradient !== 'function'
    || (typeof context.createRadialGradient !== 'function' && typeof host.createCircularGradient !== 'function')) {
    adaptGradientStyle(context, 'fillStyle')
    adaptGradientStyle(context, 'strokeStyle')
  }
  completeDrawing(context, host)
  adaptFont(context, host)
  if (typeof context.measureText !== 'function') {
    context.measureText = text => estimateText(text, context.font) as TextMetrics
  }
  if (typeof context.isPointInPath !== 'function' && !adaptedRules.has(context)) {
    for (const key of ['fill', 'clip'] as const) {
      if (typeof context[key] === 'function') {
        context[key] = adaptFillRule(context, context[key])
      }
    }
    adaptedRules.add(context)
  }
  return context
}

/** 导出和多图层合成时，原生 drawImage 不接受组件的画布适配器。 */
export function createCompositeCanvas(node: CanvasNodeLike) {
  const context = adaptCanvas2D(node.getContext('2d'))
  const drawImage = context.drawImage
  context.drawImage = (...args: [CanvasImageSource, ...number[]]) => {
    const source = args[0] as CanvasImageSource & { [canvasSource]?: CanvasNodeLike }
    if (source[canvasSource]) {
      args[0] = source[canvasSource] as HTMLCanvasElement
    }
    Reflect.apply(drawImage, context, args)
  }
  return node
}

/** 将微信旧版命令队列适配为 CanvasRenderer 使用的绘制上下文。 */
export function adaptLegacyContext(context: LegacyCanvasContext): CanvasRenderingContext2D {
  const shadow = { x: 0, y: 0, blur: 0, color: '#000000' }
  const target: Record<string, unknown> = {}
  const methods = [
    'arc',
    'arcTo',
    'beginPath',
    'bezierCurveTo',
    'clearRect',
    'clip',
    'closePath',
    'createLinearGradient',
    'createRadialGradient',
    'drawImage',
    'fill',
    'fillRect',
    'fillText',
    'lineTo',
    'moveTo',
    'quadraticCurveTo',
    'rect',
    'roundRect',
    'restore',
    'rotate',
    'save',
    'scale',
    'setTransform',
    'stroke',
    'strokeRect',
    'strokeText',
    'transform',
    'translate',
  ]

  for (const method of methods) {
    const legacyMethod = context[method]
    if (typeof legacyMethod === 'function') {
      if (method === 'fill' || method === 'clip') {
        target[method] = adaptFillRule(context, legacyMethod)
        continue
      }
      target[method] = (...args: unknown[]) => {
        if (method === 'drawImage' && args[0] && typeof args[0] === 'object' && 'src' in args[0]) {
          args[0] = (args[0] as { src: string }).src
        }
        return (legacyMethod as (...values: unknown[]) => unknown).apply(context, args)
      }
    }
  }

  completeDrawing(target, context)
  adaptFont(target, context)
  if (typeof context.setLineDash === 'function') {
    target.setLineDash = (segments: number[]) => context.setLineDash!(segments)
  }
  target.measureText = (text: string) => measureCanvasText(context, text, String(target.font ?? context.font ?? '10px sans-serif'), false)
  target.createPattern = () => null
  target.getImageData = () => ({ data: new Uint8ClampedArray(), width: 0, height: 0 })
  target.putImageData = () => {}
  target.canvas = undefined

  return new Proxy(target, {
    get(object, key) {
      if (key in object) {
        return object[key as string]
      }
      return (context as Record<string, unknown>)[key as string]
    },
    set(object, key, value) {
      const name = String(key)
      if (name.startsWith('shadow')) {
        if (name === 'shadowColor') {
          shadow.color = String(value)
          context.setShadow?.(shadow.x, shadow.y, shadow.blur, shadow.color)
        }
        else {
          const field = name.slice(6).toLowerCase() as 'x' | 'y' | 'blur'
          shadow[field] = Number(value)
          context.setShadow?.(shadow.x, shadow.y, shadow.blur, shadow.color)
        }
        return true
      }
      if ((name === 'fillStyle' || name === 'strokeStyle') && value instanceof SolidGradient) {
        value = value.color
      }
      const setter = styleSetters[name]
      if (setter && typeof context[setter] === 'function') {
        ;(context[setter] as (next: unknown) => void)(value)
        return true
      }
      if ((name === 'font' || name === 'fillStyle' || name === 'strokeStyle') && name in context) {
        context[name] = value
        return true
      }
      object[name] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
}

/** 旧版上下文由宿主缩放；2D 画布优先使用显式像素比，再应用上限。 */
export function resolveCanvasPixelRatio(legacy: boolean, configured: number | undefined, maximum: number | undefined, deviceRatio: () => number) {
  if (legacy) {
    return 1
  }
  const ratio = configured && configured > 0 && Number.isFinite(configured) ? configured : deviceRatio()
  return maximum && maximum > 0 ? Math.min(maximum, ratio) : ratio
}

/** 部分微信宿主能返回节点，但没有可用的 2D 上下文。仅在存在旧版接口时允许降级。 */
export function resolveCanvas2D(node: { getContext?: (type: '2d') => CanvasRenderingContext2D | null } | undefined, canFallback: boolean) {
  try {
    const context = node?.getContext?.('2d')
    // 部分多端宿主能返回节点，却只提供旧版命令队列，不能交给 2D 渲染器。
    if (context && canFallback && (typeof context.setTransform !== 'function' || typeof context.clearRect !== 'function')) {
      return undefined
    }
    return context ?? undefined
  }
  catch (error) {
    if (!canFallback) {
      throw error
    }
    return undefined
  }
}

/** 保留原生节点作为接收者，避免把空画布返回的 data:, 当成图片。 */
export function canvasDataURL(node: CanvasNodeLike | null | undefined, type = 'image/png', quality = 0.92) {
  if (!node?.toDataURL) {
    throw new Error('Synchronous canvas export is unavailable. Use toBase64() or toTempFilePath().')
  }
  const url = node.toDataURL(type, quality)
  if (!url || url === 'data:,') {
    throw new Error('Canvas export returned an empty image.')
  }
  return url
}

/** 部分 Skyline 宿主的 canvas.node 查询不会返回，但支持离屏 2D 和原生 image。 */
export function needsCanvasPreview(renderer?: string, wx?: { canIUse?: (key: string) => boolean, createOffscreenCanvas?: unknown }) {
  return renderer === 'skyline' && typeof wx?.createOffscreenCanvas === 'function' && wx.canIUse?.('canvas.type.2d') === false
}

/** Skyline 离屏预览的单层像素上限，仍受组件和共享画布预算约束。 */
export const defaultPreviewPixelLimit = 150000
const previewPixelStep = defaultPreviewPixelLimit / 4
const previewFrameMs = 100
const previewFrameBytes = 128 * 1024

/**
 * 合并离屏重绘，按编码耗时和跨桥图片大小调整下一帧间隔。
 * 持续过载才降低像素上限；重建渲染器时由调用方传回当前上限。
 */
export function createCanvasPreview(
  node: CanvasNodeLike,
  publish: (url: string) => void,
  report: (error: unknown) => void,
  onPixelLimit?: (pixels: number) => void,
  initialPixelLimit = defaultPreviewPixelLimit,
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let suspended = false
  let dirty = false
  let previous: string | undefined
  let delay = previewFrameMs
  let pixelLimit = initialPixelLimit
  let heavy = 0
  let light = 0
  let lastFrame = 0

  function sample(start: number, end: number) {
    if (!onPixelLimit || suspended || disposed) {
      return
    }
    // 零散更新不构成持续压力，降档后需更长的低负载窗口才能逐级恢复。
    if (start - lastFrame > 1000) {
      heavy = light = 0
    }
    lastFrame = end
    heavy = delay >= previewFrameMs * 2 && pixelLimit > defaultPreviewPixelLimit / 2 ? heavy + 1 : 0
    light = delay === previewFrameMs && pixelLimit < defaultPreviewPixelLimit ? light + 1 : 0
    if (heavy === 3 || light === 12) {
      pixelLimit += heavy ? -previewPixelStep : previewPixelStep
      heavy = light = 0
      onPixelLimit(pixelLimit)
    }
  }

  function suspend() {
    suspended = true
    clearTimeout(timer)
    timer = undefined
    heavy = light = 0
    delay = previewFrameMs
  }

  function dispose() {
    suspend()
    disposed = true
    dirty = false
    previous = undefined
  }

  function flush() {
    timer = undefined
    dirty = false
    try {
      const start = Date.now()
      const url = canvasDataURL(node)
      const end = Date.now()
      // Base64 数据地址仅含 ASCII；相同图片不跨桥，只计编码开销。
      const changed = url !== previous
      const transferMs = changed ? Math.ceil(url.length * previewFrameMs / previewFrameBytes) : 0
      delay = Math.min(500, Math.max(previewFrameMs, (end - start) * 10, transferMs))
      if (changed) {
        previous = url
        publish(url)
      }
      sample(start, end)
    }
    catch (error) {
      dispose()
      report(error)
    }
  }

  function schedule() {
    if (disposed) {
      return
    }
    dirty = true
    if (!suspended && timer === undefined) {
      timer = setTimeout(flush, delay)
    }
  }

  return {
    schedule,
    suspend,
    resume() {
      suspended = false
      if (dirty) {
        schedule()
      }
    },
    dispose,
  }
}

interface ImageFileSystem {
  readFile: (options: {
    filePath: string
    encoding: 'base64'
    success: (result: { data: string }) => void
    fail: (error: unknown) => void
  }) => void
}

/** 从原生图片地址或临时文件读取纯 Base64，不把大图片发送到视图层。 */
export async function imageBase64(source: string, fs?: ImageFileSystem): Promise<string> {
  if (source.startsWith('data:')) {
    const header = /^data:image\/[^;,]+;base64,/i.exec(source)
    if (!header || source.length === header[0].length) {
      throw new Error('Canvas export did not return a Base64 image.')
    }
    return source.slice(header[0].length)
  }
  if (!fs) {
    throw new Error('The host cannot read image files as Base64.')
  }
  return new Promise<string>((resolve, reject) => {
    fs.readFile({
      filePath: source,
      encoding: 'base64',
      success({ data }) {
        if (typeof data !== 'string' || !data.length) {
          reject(new Error('Canvas export returned an empty image file.'))
          return
        }
        resolve(data)
      },
      fail: reject,
    })
  })
}

export function createCanvasAdapter(options: {
  id: string
  rotation?: CanvasRotation
  getLayout?: () => { left: number, top: number, width: number, height: number }
  width: number
  height: number
  node?: CanvasNodeLike
  context2D?: CanvasRenderingContext2D
  legacyContext?: LegacyCanvasContext
  createImage?: () => { src: string, onload?: () => void, onerror?: () => void }
}): EChartsCanvasLike {
  const initialLayout = { left: 0, top: 0, width: options.width, height: options.height }
  const attrs = new Map<string, string | number>([['id', options.id]])
  const style: Record<string, string> = {}
  const legacyContext = options.legacyContext
  const native = options.context2D ?? options.node?.getContext('2d')
  const base = native ? adaptCanvas2D(native) : legacyContext ? adaptLegacyContext(legacyContext) : undefined
  if (!base) {
    throw new Error('ECharts canvas context is not available.')
  }
  const rotation = options.rotation
  const rotated = rotation?.angle ? rotateContext(base, rotation) : undefined
  const context = rotated?.context ?? base
  const widthKey = rotation?.swap ? 'height' : 'width'
  const heightKey = rotation?.swap ? 'width' : 'height'
  // 调度和取消必须来自同一宿主，避免旧画布的回调在释放后执行。
  const frames = options.node?.requestAnimationFrame && options.node.cancelAnimationFrame ? options.node : globalThis
  const nativeFrames = typeof frames.requestAnimationFrame === 'function' && typeof frames.cancelAnimationFrame === 'function'
  const schedule = nativeFrames
    ? frames.requestAnimationFrame!.bind(frames)
    : (callback: FrameRequestCallback) => globalThis.setTimeout(() => callback(Date.now()), 16) as unknown as number
  const cancel = nativeFrames
    ? frames.cancelAnimationFrame!.bind(frames)
    : (id: number) => globalThis.clearTimeout(id)

  const canvas: EChartsCanvasLike = {
    tagName: 'canvas',
    getBoundingClientRect() {
      // 联动图按逻辑坐标拼接，不能把随 DPR 变化的缓冲区宽高当作布局尺寸。
      const { left, top, width, height } = options.getLayout?.() ?? initialLayout
      return { left, top, width, height, right: left + width, bottom: top + height }
    },
    style,
    width: options.width,
    height: options.height,
    getContext: () => context,
    toDataURL: (type, quality) => canvasDataURL(options.node, type, quality),
    setAttribute(name, value) {
      attrs.set(name, value)
    },
    getAttribute(name) {
      return attrs.get(name)
    },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true
    },
    requestAnimationFrame: schedule,
    cancelAnimationFrame: cancel,
    createImage: options.createImage ?? options.node?.createImage?.bind(options.node),
  }
  Object.defineProperties(canvas, {
    [canvasSource]: { value: options.node },
    [canvasRotation]: { value: rotation },
    width: {
      get: () => options.node?.[widthKey] ?? options.width,
      set: (value: number) => {
        options.width = value
        if (options.node) {
          options.node[widthKey] = Math.floor(value)
        }
        rotated?.resize(canvas.width, canvas.height)
      },
    },
    height: {
      get: () => options.node?.[heightKey] ?? options.height,
      set: (value: number) => {
        options.height = value
        if (options.node) {
          options.node[heightKey] = Math.floor(value)
        }
        rotated?.resize(canvas.width, canvas.height)
      },
    },
  })

  if (legacyContext) {
    legacyContext.draw?.(false)
  }

  return canvas
}

export function flushLegacyCanvas(context: LegacyCanvasContext | undefined): void {
  // zrender 已通过 clearRect 清理重绘区域，空帧或局部刷新不能再清空整张画布。
  context?.draw?.(true)
}
