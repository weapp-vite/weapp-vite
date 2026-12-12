import type { Image2D } from './index'
import type { SpriteFrame2D } from './spriteFrame'
import { spriteFrameHeight, spriteFrameWidth } from './spriteFrame'

/** 九宫格的边宽，单位为图集帧转正且未裁边的源图像素；缺省边宽为 0。 */
export interface SpriteSlice2D {
  readonly left?: number
  readonly top?: number
  readonly right?: number
  readonly bottom?: number
}

function edge(index: number, start: number, end: number, extent: number): number {
  return index === 0 ? 0 : index === 1 ? start : index === 2 ? end : extent
}

export function drawSlicedSprite(
  context: CanvasRenderingContext2D,
  image: Image2D,
  frame: SpriteFrame2D | undefined,
  { left: l = 0, top: t = 0, right: r = 0, bottom: b = 0 }: SpriteSlice2D,
  left: number,
  top: number,
  width: number,
  height: number,
  imageWidth: number,
  imageHeight: number,
): void {
  const trim = frame?.trim
  const contentWidth = frame ? spriteFrameWidth(frame) : imageWidth
  const contentHeight = frame ? spriteFrameHeight(frame) : imageHeight
  const sourceWidth = trim?.originalWidth ?? contentWidth
  const sourceHeight = trim?.originalHeight ?? contentHeight
  if (!(Number.isFinite(l) && Number.isFinite(t) && Number.isFinite(r) && Number.isFinite(b)
    && l >= 0 && r >= 0 && t >= 0 && b >= 0 && l + r < sourceWidth && t + b < sourceHeight)) {
    throw new RangeError('Sprite slice borders must be non-negative and leave a stretchable center')
  }

  const sourceCol2 = sourceWidth - r
  const sourceRow2 = sourceHeight - b
  // 四边用同一缩放倍率；某轴空间不足时，该轴的中段消失，边角不会变形。
  const scaleX = width / (l + r)
  const scaleY = height / (t + b)
  const scale = Math.min(1 / (frame?.resolution ?? 1), scaleX, scaleY)
  const col1 = l * scale
  const col2 = scale === scaleX ? col1 : width - r * scale
  const row1 = t * scale
  const row2 = scale === scaleY ? row1 : height - b * scale
  const offsetX = trim?.offsetX ?? 0
  const offsetY = trim?.offsetY ?? 0
  const contentRight = offsetX + contentWidth
  const contentBottom = offsetY + contentHeight
  const atlasX = frame?.x ?? 0
  const atlasY = frame?.y ?? 0
  const rotated = frame?.rotated === true
  const drawable = image as CanvasImageSource
  if (rotated) {
    context.transform(0, -1, 1, 0, left, top + height)
  }
  for (let row = 0; row < 3; row++) {
    const sy0 = edge(row, t, sourceRow2, sourceHeight)
    const sy1 = edge(row + 1, t, sourceRow2, sourceHeight)
    const dy0 = edge(row, row1, row2, height)
    const dy1 = edge(row + 1, row1, row2, height)
    const y = Math.max(sy0, offsetY)
    const h = Math.min(sy1, contentBottom) - y
    if (h <= 0 || dy1 <= dy0) {
      continue
    }
    const ky = (dy1 - dy0) / (sy1 - sy0)
    const dy = dy0 + (y - sy0) * ky
    const dh = h * ky
    for (let col = 0; col < 3; col++) {
      const src0 = edge(col, l, sourceCol2, sourceWidth)
      const src1 = edge(col + 1, l, sourceCol2, sourceWidth)
      const dst0 = edge(col, col1, col2, width)
      const dst1 = edge(col + 1, col1, col2, width)
      const x = Math.max(src0, offsetX)
      const w = Math.min(src1, contentRight) - x
      if (w <= 0 || dst1 <= dst0) {
        continue
      }
      const kx = (dst1 - dst0) / (src1 - src0)
      const dx = dst0 + (x - src0) * kx
      const dw = w * kx
      // 裁边只去掉透明留白，不改变分段的目标缩放；最后再转成图集存放坐标。
      if (rotated) {
        context.drawImage(drawable, atlasX + contentBottom - y - h, atlasY + x - offsetX, h, w, height - dy - dh, dx, dh, dw)
      }
      else {
        context.drawImage(drawable, atlasX + x - offsetX, atlasY + y - offsetY, w, h, left + dx, top + dy, dw, dh)
      }
    }
  }
}
