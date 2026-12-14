import type { CanvasTarget } from './canvas'

interface CaptureSize {
  readonly width: number
  readonly height: number
}

interface CanvasCaptureGeometryOptions {
  /** 画布的逻辑尺寸；省略时 frame 直接使用画布像素。 */
  readonly viewport?: CaptureSize
  /** 裁剪区域；省略时从整个画布裁剪。 */
  readonly frame?: CaptureSize & { readonly x: number, readonly y: number }
  /** 输出像素尺寸；默认居中裁剪以保留宽高比，stretch 可直接拉伸。 */
  readonly output?: CaptureSize & { readonly fit?: 'cover' | 'stretch' }
  readonly format?: 'png' | 'jpg'
  /** JPEG 编码质量；有效范围和默认值由宿主决定。 */
  readonly quality?: number
}

/** 默认导出小游戏的宿主临时文件路径。 */
export interface CanvasCaptureOptions extends CanvasCaptureGeometryOptions {
  readonly as?: never
}

/** 由 H5 或 App WebView 的浏览器画布编码图片，不生成宿主文件路径。 */
export interface CanvasBlobCaptureOptions extends CanvasCaptureGeometryOptions {
  readonly as: 'blob'
}

/** 可嵌入的小图预览。使用宿主默认编码，不生成临时路径。 */
export interface CanvasDataUrlCaptureOptions extends Omit<CanvasCaptureGeometryOptions, 'format' | 'quality'> {
  readonly as: 'data-url'
  /** 无浏览器文档时创建指定尺寸的新 2D 画布；它必须支持 toDataURL。 */
  readonly createOffscreenCanvas?: (options: CaptureSize & { readonly type: '2d' }) => CanvasTarget | undefined
  readonly format?: never
  readonly quality?: never
}

type CanvasBlob = typeof globalThis extends { Blob: { prototype: infer WebBlob } } ? WebBlob : never

interface CanvasFilePath {
  tempFilePath: string
}

interface NativeCanvasFileResult {
  readonly tempFilePath?: string
  readonly toTempFilePath?: string
  readonly errMsg?: string
}

/** 传给原生 Canvas.toTempFilePath 的画布像素与回调。 */
export interface CanvasFileOptions<Result = CanvasFilePath> {
  x: number
  y: number
  width: number
  height: number
  destWidth: number
  destHeight: number
  fileType?: CanvasCaptureOptions['format']
  quality?: number
  success: (result: Result) => void
  fail: (error: unknown) => void
}

/** 导出时按请求使用宿主编码能力；自定义画布可提供对应方法。 */
export interface CanvasCaptureTarget<Result = CanvasFilePath> extends CaptureSize {
  toTempFilePath?: (options: CanvasFileOptions<Result>) => void
  toDataURL?: (type: string, quality: number) => string
}

function positiveSize(width: number, height: number) {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
}

function captureRegion(canvas: CaptureSize, options: CanvasCaptureGeometryOptions) {
  const { width: pixelWidth, height: pixelHeight } = canvas
  const { viewport = canvas, frame, output } = options
  const { width, height } = frame ?? viewport
  const x = frame?.x ?? 0
  const y = frame?.y ?? 0
  if (!positiveSize(pixelWidth, pixelHeight) || !positiveSize(viewport.width, viewport.height)
    || !positiveSize(width, height) || !(x >= 0 && y >= 0 && x + width <= viewport.width && y + height <= viewport.height)) {
    throw new RangeError('Canvas capture frame must be inside a non-empty viewport')
  }
  if (output && !(Number.isSafeInteger(output.width) && Number.isSafeInteger(output.height) && output.width > 0 && output.height > 0)) {
    throw new RangeError('Canvas capture output must use positive integer pixel dimensions')
  }

  const scaleX = pixelWidth / viewport.width
  const scaleY = pixelHeight / viewport.height
  let left = x * scaleX
  let top = y * scaleY
  let right = (x + width) * scaleX
  let bottom = (y + height) * scaleY
  if (output && output.fit !== 'stretch') {
    const sourceWidth = right - left
    const sourceHeight = bottom - top
    const ratio = output.width / output.height
    const trimX = (sourceWidth - Math.min(sourceWidth, sourceHeight * ratio)) / 2
    const trimY = (sourceHeight - Math.min(sourceHeight, sourceWidth / ratio)) / 2
    left += trimX
    right -= trimX
    top += trimY
    bottom -= trimY
  }
  const px = Math.floor(left)
  const py = Math.floor(top)
  const cropWidth = Math.min(pixelWidth, Math.ceil(right)) - px
  const cropHeight = Math.min(pixelHeight, Math.ceil(bottom)) - py
  if (!(cropWidth > 0 && cropHeight > 0)) {
    throw new RangeError('Canvas capture frame does not cover any pixels')
  }

  return {
    x: px,
    y: py,
    width: cropWidth,
    height: cropHeight,
    destWidth: output?.width ?? cropWidth,
    destHeight: output?.height ?? cropHeight,
  }
}

type CaptureRegion = ReturnType<typeof captureRegion>

function needsCaptureCopy(canvas: CaptureSize, { x, y, width, height, destWidth, destHeight }: CaptureRegion) {
  return x !== 0 || y !== 0 || width !== canvas.width || height !== canvas.height || destWidth !== width || destHeight !== height
}

function documentCanvas(source: CaptureSize, width: number, height: number) {
  const document = (source as Partial<HTMLCanvasElement>).ownerDocument
  if (typeof document?.createElement !== 'function') {
    return undefined
  }
  const target = document.createElement('canvas')
  target.width = width
  target.height = height
  return target
}

function copyCapture(source: CaptureSize, target: CanvasTarget, { x, y, width, height, destWidth, destHeight }: CaptureRegion) {
  const context = target.getContext('2d') as CanvasRenderingContext2D | null
  if (typeof context?.drawImage !== 'function') {
    throw new TypeError('Cannot create a 2D context for canvas capture')
  }
  context.drawImage(source as CanvasImageSource, x, y, width, height, 0, 0, destWidth, destHeight)
}

type BrowserCanvas = HTMLCanvasElement | OffscreenCanvas

function isOffscreenCanvas(canvas: BrowserCanvas): canvas is OffscreenCanvas {
  return 'convertToBlob' in canvas && typeof canvas.convertToBlob === 'function'
}

function captureBlob(canvas: BrowserCanvas, options: CanvasBlobCaptureOptions): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const offscreen = isOffscreenCanvas(canvas)
    if (!offscreen && typeof canvas.toBlob !== 'function') {
      throw new Error('Canvas does not provide toBlob or convertToBlob')
    }
    const region = captureRegion(canvas, options)
    let target = canvas
    if (needsCaptureCopy(canvas, region)) {
      const { destWidth, destHeight } = region
      const staging = offscreen ? new OffscreenCanvas(destWidth, destHeight) : documentCanvas(canvas, destWidth, destHeight)
      if (!staging) {
        throw new TypeError('Cropped Blob capture requires a browser canvas')
      }
      target = staging
      copyCapture(canvas, target, region)
    }
    const type = options.format === 'jpg' ? 'image/jpeg' : 'image/png'
    if (isOffscreenCanvas(target)) {
      resolve(target.convertToBlob({ type, quality: options.quality }))
      return
    }
    target.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      }
      else {
        reject(new Error('Canvas export did not encode an image'))
      }
    }, type, options.quality)
  })
}

async function captureDataUrl(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options: CanvasDataUrlCaptureOptions): Promise<string> {
  if (options.format !== undefined || options.quality !== undefined) {
    throw new TypeError('Canvas data URL capture uses default encoding; use blob or a temporary file to customize the format or quality')
  }
  if (!positiveSize(canvas.width, canvas.height)) {
    throw new RangeError('Canvas data URL capture requires a non-empty canvas')
  }
  let target = canvas
  let encode = canvas.toDataURL
  const region = options.frame !== undefined || options.output !== undefined || options.viewport !== undefined
    || (options.createOffscreenCanvas !== undefined && typeof encode !== 'function')
    ? captureRegion(canvas, options)
    : undefined
  if (region && (needsCaptureCopy(canvas, region) || typeof encode !== 'function')) {
    const { destWidth, destHeight } = region
    // H5 的小游戏工厂可能创建没有 toDataURL 的原生 OffscreenCanvas。
    const staging = documentCanvas(canvas, destWidth, destHeight)
      ?? options.createOffscreenCanvas?.({ type: '2d', width: destWidth, height: destHeight })
    if (!staging) {
      throw new TypeError('Canvas data URL capture requires a browser canvas or an offscreen canvas factory with toDataURL')
    }
    if (staging === canvas || staging.width !== destWidth || staging.height !== destHeight) {
      throw new Error('Canvas capture requires a separate offscreen canvas with the requested output dimensions')
    }
    target = staging
    encode = target.toDataURL
    if (typeof encode === 'function') {
      copyCapture(canvas, staging, region)
    }
  }
  if (typeof encode !== 'function') {
    throw new TypeError('Canvas does not provide toDataURL')
  }
  // 微信类型声明把有默认值的参数标为必填，京东只公开无参写法。
  const image = (encode as () => string).call(target)
  const prefix = 'data:image/'
  const comma = typeof image === 'string' ? image.indexOf(',') : -1
  if (comma <= prefix.length || !image.startsWith(prefix) || comma === image.length - 1) {
    throw new Error('Canvas export did not encode an image data URL')
  }
  return image
}

/** 将浏览器画布编码成图片 Blob。不会生成 URL、下载或修改源画布。 */
export function captureCanvas(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options: CanvasBlobCaptureOptions): Promise<CanvasBlob>
/** 编码可嵌入的图片 data URL；可指定裁剪和尺寸，不请求临时文件。 */
export function captureCanvas(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options: CanvasDataUrlCaptureOptions): Promise<string>
/** 导出画布当前像素至小游戏宿主临时文件；不会重绘、预览或保存到相册。 */
export function captureCanvas(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options?: CanvasCaptureOptions): Promise<string>
export function captureCanvas(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options: CanvasCaptureOptions | CanvasBlobCaptureOptions | CanvasDataUrlCaptureOptions = {}): Promise<string | Blob> {
  if (options.as === 'blob') {
    return captureBlob(canvas as BrowserCanvas, options)
  }
  if (options.as === 'data-url') {
    return captureDataUrl(canvas, options)
  }
  if (options.as !== undefined) {
    return Promise.reject(new TypeError('Unknown canvas capture mode; use blob, data-url, or omit as for a temporary file'))
  }
  return new Promise((resolve, reject) => {
    if (!canvas.toTempFilePath) {
      throw new Error('Canvas does not provide toTempFilePath')
    }
    canvas.toTempFilePath(Object.assign(captureRegion(canvas, options), {
      fileType: options.format,
      quality: options.quality,
      success(result: NativeCanvasFileResult) {
        // 抖音文档的参数表用 toTempFilePath，示例与微信一样使用 tempFilePath。
        const path = result?.tempFilePath
        const file = typeof path === 'string' && path ? path : result?.toTempFilePath
        if (typeof file === 'string' && file) {
          resolve(file)
        }
        else {
          reject(new Error('Canvas export did not return a temporary file path'))
        }
      },
      fail: reject,
    }))
  })
}
