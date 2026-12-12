/** 浏览器与微信 Canvas 共有的原生路径绘制接口。路径须由目标 Canvas 的宿主创建。 */
export interface CanvasPath2D extends Pick<Path2D, 'arc' | 'arcTo' | 'bezierCurveTo' | 'closePath' | 'ellipse' | 'lineTo' | 'moveTo' | 'quadraticCurveTo' | 'rect'> {
  // eslint-disable-next-line ts/method-signature-style -- 方法参数需兼容微信和浏览器各自的原生路径类型。
  addPath(path: CanvasPath2D): void
}

declare global {
  // eslint-disable-next-line ts/no-namespace -- 合并官方 SDK 的全局类型，不创建运行时命名空间。
  namespace WechatMinigame {
    // 官方小游戏 SDK 的 Path2D 是空接口；按运行时公开的路径方法补全类型。
    interface Path2D extends CanvasPath2D {}
  }
}

export interface CanvasTarget {
  width: number
  height: number
  getContext: {
    (type: '2d'): unknown
    (type: 'webgl'): unknown
  }
}

/** 图像缩放使用平滑插值或最近像素。 */
export type ImageScaleMode = 'linear' | 'nearest'

/** 按物理像素请求初始画布大小；仅专用工厂需要在创建时选定上下文类型。 */
export interface OffscreenCanvasOptions {
  readonly type?: '2d' | 'webgl'
  readonly width?: number
  readonly height?: number
}

export function validBackingSize(width?: number, height?: number): boolean {
  return (width === undefined || (Number.isSafeInteger(width) && width >= 0))
    && (height === undefined || (Number.isSafeInteger(height) && height >= 0))
}

export function setCanvasBackingSize(canvas: CanvasTarget, width?: number, height?: number): void {
  if (width !== undefined && canvas.width !== width) {
    canvas.width = width
  }
  if (height !== undefined && canvas.height !== height) {
    canvas.height = height
  }
}

export function sizeOffscreenCanvas<T extends CanvasTarget>(canvas: T, width?: number, height?: number): T | undefined {
  setCanvasBackingSize(canvas, width, height)
  if ((width === undefined || canvas.width === width) && (height === undefined || canvas.height === height)) {
    return canvas
  }
}

export function resizeCanvas(canvas: CanvasTarget, width: number, height: number, pixelRatio = 1): void {
  const pixelWidth = width * pixelRatio
  const pixelHeight = height * pixelRatio
  if (!(width > 0 && height > 0 && pixelRatio > 0 && Number.isFinite(pixelWidth) && Number.isFinite(pixelHeight))) {
    throw new RangeError('Canvas dimensions and pixel ratio must be positive and finite')
  }

  setCanvasBackingSize(canvas, Math.max(1, Math.round(pixelWidth)), Math.max(1, Math.round(pixelHeight)))
}
