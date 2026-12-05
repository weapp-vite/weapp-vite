interface CaptureSize {
  readonly width: number
  readonly height: number
}

export interface CanvasCaptureOptions {
  /** 画布的逻辑尺寸；省略时 frame 直接使用画布像素。 */
  readonly viewport?: CaptureSize
  /** 裁剪区域；省略时从整个画布裁剪。 */
  readonly frame?: CaptureSize & { readonly x: number, readonly y: number }
  /** 输出像素尺寸；默认居中裁剪以保留宽高比，stretch 可直接拉伸。 */
  readonly output?: CaptureSize & { readonly fit?: 'cover' | 'stretch' }
  readonly format?: 'png' | 'jpg'
  /** JPEG 画质，范围沿用微信宿主。 */
  readonly quality?: number
}

/** 传给微信 Canvas.toTempFilePath 的画布像素与回调。 */
export interface CanvasFileOptions {
  x: number
  y: number
  width: number
  height: number
  destWidth: number
  destHeight: number
  fileType?: CanvasCaptureOptions['format']
  quality?: number
  success: (result: { tempFilePath: string }) => void
  fail: (error: unknown) => void
}

/** 可直接传微信画布，也可以由自定义渲染器提供同形状的导出能力。 */
export interface CanvasCaptureTarget extends CaptureSize {
  toTempFilePath?: (options: CanvasFileOptions) => void
}

function positiveSize(width: number, height: number) {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
}

/** 导出画布当前像素至微信临时文件；不会重绘、预览或保存到相册。 */
export function captureCanvas(canvas: CanvasCaptureTarget, options: CanvasCaptureOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!canvas.toTempFilePath) {
      throw new Error('Canvas does not provide toTempFilePath')
    }
    const { width: pixelWidth, height: pixelHeight } = canvas
    const { viewport = canvas, frame, output, format, quality } = options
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

    canvas.toTempFilePath({
      x: px,
      y: py,
      width: cropWidth,
      height: cropHeight,
      destWidth: output?.width ?? cropWidth,
      destHeight: output?.height ?? cropHeight,
      fileType: format,
      quality,
      success({ tempFilePath }) {
        if (tempFilePath) {
          resolve(tempFilePath)
        }
        else {
          reject(new Error('Canvas export did not return a temporary file path'))
        }
      },
      fail: reject,
    })
  })
}
