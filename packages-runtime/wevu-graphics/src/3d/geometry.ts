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

/** 创建以原点为中心、六面颜色各异的立方体顶点。 */
export function createBoxGeometry(size = 1): Float32Array {
  const half = Math.fround(size / 2)
  if (!(half > 0 && Number.isFinite(half))) {
    throw new RangeError('Box size must produce positive, finite Float32 half extents')
  }

  const vertices = new Float32Array(BOX_FACES.length * QUAD_CORNERS.length * FLOATS_PER_VERTEX)
  let i = 0
  for (const face of BOX_FACES) {
    const [, , , , r, g, b] = face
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
