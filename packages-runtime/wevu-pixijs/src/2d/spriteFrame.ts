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
  /** 源矩形中的像素以顺时针旋转 90° 的方式存放，宽高仍为图集内占用尺寸。 */
  readonly rotated?: boolean
  readonly trim?: SpriteFrameTrim2D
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
