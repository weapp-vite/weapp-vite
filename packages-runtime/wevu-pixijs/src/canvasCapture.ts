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

/** 支持导出临时文件的小游戏画布；自定义渲染器也可提供这个接口。 */
export interface CanvasCaptureTarget<Result = CanvasFilePath> extends CaptureSize {
  toTempFilePath?: (options: CanvasFileOptions<Result>) => void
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
    const { x, y, width, height, destWidth, destHeight } = captureRegion(canvas, options)
    let target = canvas
    if (x !== 0 || y !== 0 || width !== canvas.width || height !== canvas.height || destWidth !== width || destHeight !== height) {
      if (offscreen) {
        target = new OffscreenCanvas(destWidth, destHeight)
      }
      else {
        target = canvas.ownerDocument.createElement('canvas')
        target.width = destWidth
        target.height = destHeight
      }
      const context = target.getContext('2d')
      if (!context) {
        throw new Error('Cannot create a 2D context for canvas capture')
      }
      context.drawImage(canvas, x, y, width, height, 0, 0, destWidth, destHeight)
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

/** 将浏览器画布编码成图片 Blob。不会生成 URL、下载或修改源画布。 */
export function captureCanvas(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options: CanvasBlobCaptureOptions): Promise<CanvasBlob>
/** 导出画布当前像素至小游戏宿主临时文件；不会重绘、预览或保存到相册。 */
export function captureCanvas(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options?: CanvasCaptureOptions): Promise<string>
export function captureCanvas(canvas: CanvasCaptureTarget<NativeCanvasFileResult>, options: CanvasCaptureOptions | CanvasBlobCaptureOptions = {}): Promise<string | Blob> {
  if (options.as === 'blob') {
    return captureBlob(canvas as BrowserCanvas, options)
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
