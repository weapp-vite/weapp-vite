export const FLOATS_PER_VERTEX = 6

const QUAD_CORNERS = [0, 1, 2, 0, 2, 3] as const
// Each face lists four counterclockwise corner indices, then its RGB color.
const BOX_FACES = [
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

export function buildPlaneGeometry(
  color = 0xFFFFFF,
  vertices: Float32Array = new Float32Array(QUAD_CORNERS.length * FLOATS_PER_VERTEX),
): Float32Array {
  const r = ((color >>> 16) & 255) / 255
  const g = ((color >>> 8) & 255) / 255
  const b = (color & 255) / 255
  let i = 0
  for (const corner of QUAD_CORNERS) {
    vertices[i++] = corner === 1 || corner === 2 ? 0.5 : -0.5
    vertices[i++] = corner < 2 ? -0.5 : 0.5
    vertices[i++] = 0
    vertices[i++] = r
    vertices[i++] = g
    vertices[i++] = b
  }
  return vertices
}

export function createPlaneUVs(): Float32Array {
  return new Float32Array([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0])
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
