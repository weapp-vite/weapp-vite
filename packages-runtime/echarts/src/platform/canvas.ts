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
  createCircularGradient?: (x: number, y: number, radius: number) => LegacyGradient
  measureText?: (text: string) => { width: number }
}

export interface LegacyGradient {
  addColorStop: (offset: number, color: string) => void
}

export interface CanvasNodeLike {
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D
  requestAnimationFrame?: (callback: FrameRequestCallback) => number
  cancelAnimationFrame?: (id: number) => void
  createImage?: () => { src: string, onload?: () => void, onerror?: () => void }
}

export interface EChartsCanvasLike {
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
    'drawImage',
    'fill',
    'fillRect',
    'fillText',
    'lineTo',
    'moveTo',
    'quadraticCurveTo',
    'rect',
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
      target[method] = (...args: unknown[]) => {
        if (method === 'drawImage' && args[0] && typeof args[0] === 'object' && 'src' in args[0]) {
          args[0] = (args[0] as { src: string }).src
        }
        return (legacyMethod as (...values: unknown[]) => unknown).apply(context, args)
      }
    }
  }

  if (typeof context.createLinearGradient === 'function') {
    target.createLinearGradient = (...args: number[]) => context.createLinearGradient!(args[0] ?? 0, args[1] ?? 0, args[2] ?? 0, args[3] ?? 0)
  }
  if (typeof context.createCircularGradient === 'function') {
    target.createRadialGradient = (...args: number[]) => context.createCircularGradient!(args[args.length - 3] ?? 0, args[args.length - 2] ?? 0, args[args.length - 1] ?? 0)
  }
  if (typeof context.setLineDash === 'function') {
    target.setLineDash = (segments: number[]) => context.setLineDash!(segments)
  }
  target.measureText = (text: string) => context.measureText?.(text) ?? { width: text.length * 7 }
  target.createLinearGradient ??= () => ({ addColorStop() {} })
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
      const setter = styleSetters[name]
      if (setter && typeof context[setter] === 'function') {
        ;(context[setter] as (next: unknown) => void)(value)
        return true
      }
      if (name === 'font' && typeof context.setFontSize === 'function') {
        const size = /([\d.]+)px/.exec(String(value))?.[1]
        if (size) {
          context.setFontSize(Number(size))
        }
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
    return node?.getContext?.('2d') ?? undefined
  }
  catch (error) {
    if (!canFallback) {
      throw error
    }
    return undefined
  }
}

export function createCanvasAdapter(options: {
  id: string
  width: number
  height: number
  node?: CanvasNodeLike
  context2D?: CanvasRenderingContext2D
  legacyContext?: LegacyCanvasContext
  createImage?: () => { src: string, onload?: () => void, onerror?: () => void }
}): EChartsCanvasLike {
  const attrs = new Map<string, string | number>([['id', options.id]])
  const style: Record<string, string> = {}
  const legacyContext = options.legacyContext
  const context = options.context2D ?? options.node?.getContext('2d') ?? (legacyContext ? adaptLegacyContext(legacyContext) : undefined)
  if (!context) {
    throw new Error('ECharts canvas context is not available.')
  }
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
    style,
    width: options.width,
    height: options.height,
    getContext: () => context,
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
    width: {
      get: () => options.node?.width ?? options.width,
      set: (value: number) => {
        options.width = value
        if (options.node) {
          options.node.width = value
        }
      },
    },
    height: {
      get: () => options.node?.height ?? options.height,
      set: (value: number) => {
        options.height = value
        if (options.node) {
          options.node.height = value
        }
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
