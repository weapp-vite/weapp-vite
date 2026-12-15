import type { Image2D } from '../2d'
import type { SpriteFrame2D } from '../2d/spriteFrame'
import { fitsSpriteTrim, spriteFrameHeight, spriteFrameWidth } from '../2d/spriteFrame'
import { sourceImageHeight, sourceImageWidth } from '../imageSize'

export const FLOATS_PER_VERTEX = 6

const QUAD_CORNERS = [0, 1, 2, 0, 2, 3] as const
export const PLANE_VERTEX_FLOATS = QUAD_CORNERS.length * FLOATS_PER_VERTEX
export const PLANE_GEOMETRY_FLOATS = PLANE_VERTEX_FLOATS + QUAD_CORNERS.length * 2
export type PlaneImageSize = readonly [number, number]

// Each face lists four counterclockwise corner indices, then its RGB color.
export const BOX_FACES = [
  [4, 5, 7, 6, 0.2, 0.65, 1],
  [1, 0, 2, 3, 0.9, 0.3, 0.45],
  [5, 1, 3, 7, 0.45, 0.9, 0.45],
  [0, 4, 6, 2, 0.8, 0.4, 1],
  [6, 7, 3, 2, 1, 0.76, 0.2],
  [0, 1, 5, 4, 0.22, 0.85, 0.82],
] as const

export function buildBoxGeometry(
  half: number,
  color?: number,
  faceShade?: readonly number[],
  vertices: Float32Array = new Float32Array(BOX_FACES.length * QUAD_CORNERS.length * FLOATS_PER_VERTEX),
): Float32Array {
  const red = color === undefined ? undefined : ((color >>> 16) & 255) / 255
  const green = color === undefined ? undefined : ((color >>> 8) & 255) / 255
  const blue = color === undefined ? undefined : (color & 255) / 255
  let i = 0
  for (let faceIndex = 0; faceIndex < BOX_FACES.length; faceIndex++) {
    const face = BOX_FACES[faceIndex]
    const shade = faceShade?.[faceIndex] ?? 1
    const r = (red ?? face[4]) * shade
    const g = (green ?? face[5]) * shade
    const b = (blue ?? face[6]) * shade
    for (const corner of QUAD_CORNERS) {
      const index = face[corner]
      vertices[i++] = index & 1 ? half : -half
      vertices[i++] = index & 2 ? half : -half
      vertices[i++] = index & 4 ? half : -half
      vertices[i++] = r
      vertices[i++] = g
      vertices[i++] = b
    }
  }
  return vertices
}

function writePlaneUVs(vertices: Float32Array, left: number, right: number, top: number, bottom: number, rotated = false) {
  let i = PLANE_VERTEX_FLOATS
  for (const corner of QUAD_CORNERS) {
    const atRight = corner === 1 || corner === 2
    const atBottom = corner < 2
    vertices[i++] = (rotated ? !atBottom : atRight) ? right : left
    vertices[i++] = (rotated ? atRight : atBottom) ? bottom : top
  }
}

function writePlaneAtlasUVs(
  vertices: Float32Array,
  frame: SpriteFrame2D,
  texture: Image2D | undefined,
  previousLayout: PlaneImageSize | undefined,
): PlaneImageSize {
  if (!texture) {
    throw new TypeError('A plane frame requires a decoded texture')
  }
  const imageWidth = sourceImageWidth(texture)
  const imageHeight = sourceImageHeight(texture)
  const { x, y, width, height, rotated, trim } = frame
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || !Number.isSafeInteger(width) || !Number.isSafeInteger(height)
    || !Number.isFinite(imageWidth) || !Number.isFinite(imageHeight)
    || x < 0 || y < 0 || width <= 0 || height <= 0 || width > imageWidth - x || height > imageHeight - y) {
    throw new RangeError('Plane frame must be an integer pixel rectangle inside its texture')
  }
  if (trim && !fitsSpriteTrim(spriteFrameWidth(frame), spriteFrameHeight(frame), trim)) {
    throw new RangeError('Plane frame trim must fit inside the original frame')
  }
  // UV 落在图集子矩形的边缘像素中心，线性采样不读取相邻帧。
  const left = (x + 0.5) / imageWidth
  const right = (x + width - 0.5) / imageWidth
  const top = (y + 0.5) / imageHeight
  const bottom = (y + height - 0.5) / imageHeight
  writePlaneUVs(vertices, left, right, top, bottom, rotated === true)
  return previousLayout?.[0] === imageWidth && previousLayout[1] === imageHeight ? previousLayout : [imageWidth, imageHeight]
}

export function writePlaneGeometry(
  vertices: Float32Array,
  color = 0xFFFFFF,
  texture?: Image2D,
  frame?: SpriteFrame2D,
  previousLayout?: PlaneImageSize,
): PlaneImageSize | undefined {
  const layout = frame && writePlaneAtlasUVs(vertices, frame, texture, previousLayout)
  if (!layout) {
    writePlaneUVs(vertices, 0, 1, 0, 1)
  }
  const r = ((color >>> 16) & 255) / 255
  const g = ((color >>> 8) & 255) / 255
  const b = (color & 255) / 255
  let left = -0.5
  let right = 0.5
  let top = 0.5
  let bottom = -0.5
  if (frame?.trim) {
    const { offsetX, offsetY, originalWidth, originalHeight } = frame.trim
    left += offsetX / originalWidth
    right = left + spriteFrameWidth(frame) / originalWidth
    top -= offsetY / originalHeight
    bottom = top - spriteFrameHeight(frame) / originalHeight
  }
  let i = 0
  for (const corner of QUAD_CORNERS) {
    vertices[i++] = corner === 1 || corner === 2 ? right : left
    vertices[i++] = corner < 2 ? bottom : top
    vertices[i++] = 0
    vertices[i++] = r
    vertices[i++] = g
    vertices[i++] = b
  }
  return layout
}

export function createBoxUVs(): Float32Array {
  const uvs = new Float32Array(BOX_FACES.length * QUAD_CORNERS.length * 2)
  let i = 0
  for (let face = 0; face < BOX_FACES.length; face++) {
    for (const corner of QUAD_CORNERS) {
      uvs[i++] = Number(corner === 1 || corner === 2)
      uvs[i++] = Number(corner < 2)
    }
  }
  return uvs
}

/** 创建以原点为中心、六面颜色各异的立方体顶点。 */
export function createBoxGeometry(size = 1): Float32Array {
  const half = Math.fround(size / 2)
  if (!(half > 0 && Number.isFinite(half))) {
    throw new RangeError('Box size must produce positive, finite Float32 half extents')
  }

  return buildBoxGeometry(half)
}
