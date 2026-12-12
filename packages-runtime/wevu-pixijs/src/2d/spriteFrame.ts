/** 裁剪块在未裁边画面中的偏移及原始尺寸，单位为源图像素。 */
export interface SpriteFrameTrim2D {
  readonly offsetX: number
  readonly offsetY: number
  readonly originalWidth: number
  readonly originalHeight: number
}

/** 图集内的源矩形。提供 trim 时，显示和拾取仍按未裁边尺寸计算。 */
export interface SpriteFrame2D {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** 每个逻辑像素对应的源图像素数；不改变源矩形或裁边单位。默认 1。 */
  readonly resolution?: number
  /** 源矩形中的像素以顺时针旋转 90° 的方式存放，宽高仍为图集内占用尺寸。 */
  readonly rotated?: boolean
  readonly trim?: SpriteFrameTrim2D
  /** 相对未裁边尺寸的素材锚点；不受打包旋转影响。 */
  readonly anchor?: Readonly<{ x: number, y: number }>
}

export function isSpriteAnchor(value: unknown): value is NonNullable<SpriteFrame2D['anchor']> {
  if (value === null || typeof value !== 'object') {
    return false
  }
  const { x, y } = value as Record<string, unknown>
  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)
}

export function spriteFrameAnchor(frame: SpriteFrame2D | undefined): SpriteFrame2D['anchor'] {
  const anchor = frame?.anchor
  return isSpriteAnchor(anchor) ? anchor : undefined
}

export function isSpriteResolution(value: unknown): value is number {
  // 图集的源尺寸允许安全整数；换算后的逻辑尺寸不能溢出。
  return typeof value === 'number' && value >= Number.MAX_SAFE_INTEGER / Number.MAX_VALUE && Number.isFinite(value)
}

export function spriteFrameWidth(frame: SpriteFrame2D): number {
  return frame.rotated === true ? frame.height : frame.width
}

export function spriteFrameHeight(frame: SpriteFrame2D): number {
  return frame.rotated === true ? frame.width : frame.height
}

export function fitsSpriteTrim(width: number, height: number, trim: SpriteFrameTrim2D): boolean {
  const { offsetX, offsetY, originalWidth, originalHeight } = trim
  return offsetX >= 0 && offsetY >= 0 && Number.isFinite(originalWidth) && Number.isFinite(originalHeight)
    && width <= originalWidth - offsetX && height <= originalHeight - offsetY
}
