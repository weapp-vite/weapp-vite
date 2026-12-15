import type { Camera3D, Mesh3D, ScreenPoint3D } from './types'

const DEFAULT_POSITION = [0, 0, 5] as const
const DEFAULT_TARGET = [0, 0, 0] as const
export const NEAR = 0.1
export const FAR = 1000
export const FOCAL_LENGTH = 1 / Math.tan(Math.PI / 6)
const DEPTH_SCALE = (FAR + NEAR) / (NEAR - FAR)
const DEPTH_OFFSET = (2 * FAR * NEAR) / (NEAR - FAR)

export function writeViewProjection(out: Float32Array | Float64Array, aspect: number, camera?: Camera3D, depthAxis?: Float64Array): number {
  const eye = camera?.position ?? DEFAULT_POSITION
  const target = camera?.target ?? DEFAULT_TARGET
  const eyeX = eye[0]
  const eyeY = eye[1]
  const eyeZ = eye[2]
  let zx = eyeX - target[0]
  let zy = eyeY - target[1]
  let zz = eyeZ - target[2]
  const length = Math.hypot(zx, zy, zz)
  if (!(length > 0 && Number.isFinite(length))) {
    throw new RangeError('Camera position and target must be finite and distinct')
  }
  if (depthAxis) {
    // 排序只比较相对深度；保留未归一化的双精度方向，避免矩阵舍入打破等深。
    depthAxis[0] = -zx
    depthAxis[1] = -zy
    depthAxis[2] = -zz
  }
  const horizontal = Math.hypot(zx, zz)
  // Use world up × camera Z for camera X; use world X at the poles.
  const xx = horizontal > 0 ? zz / horizontal : 1
  const xz = horizontal > 0 ? -zx / horizontal : 0
  zx /= length
  zy /= length
  zz /= length
  const yx = zy * xz
  const yy = zz * xx - zx * xz
  const yz = -zy * xx
  const tx = -(xx * eyeX + xz * eyeZ)
  const ty = -(yx * eyeX + yy * eyeY + yz * eyeZ)
  const tz = -(zx * eyeX + zy * eyeY + zz * eyeZ)
  const fx = FOCAL_LENGTH / aspect
  const fy = FOCAL_LENGTH

  // P × V, column-major (WebGL's uniform layout).
  out[0] = fx * xx
  out[1] = fy * yx
  out[2] = DEPTH_SCALE * zx
  out[3] = -zx
  out[4] = 0
  out[5] = fy * yy
  out[6] = DEPTH_SCALE * zy
  out[7] = -zy
  out[8] = fx * xz
  out[9] = fy * yz
  out[10] = DEPTH_SCALE * zz
  out[11] = -zz
  out[12] = fx * tx
  out[13] = fy * ty
  out[14] = DEPTH_SCALE * tz + DEPTH_OFFSET
  out[15] = -tz
  return length
}

export interface ScreenRay {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  near: number
  far: number
}

export function writeScreenRay(
  scratch: ScreenRay | undefined,
  viewProjection: Float64Array,
  width: number,
  height: number,
  x: number,
  y: number,
  camera?: Camera3D,
): ScreenRay {
  // 屏幕位移直接按画布高度还原到相机坐标；两轴使用相同的焦距。
  writeViewProjection(viewProjection, 1, camera)
  const eye = camera?.position ?? DEFAULT_POSITION
  const focalScale = 1 / FOCAL_LENGTH ** 2
  const horizontal = (x * (2 * focalScale) - width * focalScale) / height
  const vertical = (height * focalScale - y * (2 * focalScale)) / height
  const out = scratch ?? { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, near: NEAR, far: FAR }
  out.x = eye[0]
  out.y = eye[1]
  out.z = eye[2]
  out.dx = viewProjection[3] + viewProjection[0] * horizontal + viewProjection[1] * vertical
  out.dy = viewProjection[7] + viewProjection[5] * vertical
  out.dz = viewProjection[11] + viewProjection[8] * horizontal + viewProjection[9] * vertical
  out.near = NEAR
  out.far = FAR
  return out
}

function projectCameraOffset(
  viewProjection: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  depth: number,
  out?: ScreenPoint3D,
): ScreenPoint3D {
  const clipX = viewProjection[0] * x + viewProjection[8] * z
  const clipY = viewProjection[1] * x + viewProjection[5] * y + viewProjection[9] * z
  const screen = out ?? { x: 0, y: 0 }
  screen.x = (1 + clipX / depth) * width / 2
  screen.y = (1 - clipY / depth) * height / 2
  return screen
}

export function projectPoint(
  viewProjection: Float32Array,
  width: number,
  height: number,
  point: NonNullable<Camera3D['position']>,
  camera?: Camera3D,
  out?: ScreenPoint3D,
): ScreenPoint3D | null {
  const length = writeViewProjection(viewProjection, width / height, camera)
  const eye = camera?.position ?? DEFAULT_POSITION
  const target = camera?.target ?? DEFAULT_TARGET
  const x = point[0] - eye[0]
  const y = point[1] - eye[1]
  const z = point[2] - eye[2]
  // 用未舍入的相机法向量判断深度，避免相机平面上的点因矩阵精度误差而被投影。
  const depth = ((target[0] - eye[0]) * x + (target[1] - eye[1]) * y + (target[2] - eye[2]) * z) / length
  if (!(depth > 0)) {
    return null
  }
  return projectCameraOffset(viewProjection, width, height, x, y, z, depth, out)
}

export interface ProjectionPickingScratch {
  matrix: Float32Array
  screen: ScreenPoint3D
}

export function pickProjectedPoint<T>(
  { matrix, screen }: ProjectionPickingScratch,
  width: number,
  height: number,
  x: number,
  y: number,
  candidates: readonly T[],
  pointOf: (candidate: T) => Camera3D['position'],
  radius: number,
  camera?: Camera3D,
  radiusOf?: (candidate: T) => number | undefined,
): T | undefined {
  const length = writeViewProjection(matrix, width / height, camera)
  const [ex, ey, ez] = camera?.position ?? DEFAULT_POSITION
  const [tx, ty, tz] = camera?.target ?? DEFAULT_TARGET
  const forwardX = tx - ex
  const forwardY = ty - ey
  const forwardZ = tz - ez
  let closest = radius
  let nearest: T | undefined
  for (let i = 0, count = candidates.length; i < count; i++) {
    const candidate = candidates[i]!
    const point = pointOf(candidate)
    if (point === undefined) {
      continue
    }
    const dx = point[0] - ex
    const dy = point[1] - ey
    const dz = point[2] - ez
    const depth = (forwardX * dx + forwardY * dy + forwardZ * dz) / length
    if (depth > 0) {
      projectCameraOffset(matrix, width, height, dx, dy, dz, depth, screen)
      const distance = Math.hypot(x - screen.x, y - screen.y)
      if (distance < closest && (!radiusOf || distance < (radiusOf(candidate) ?? radius))) {
        nearest = candidate
        closest = distance
        if (distance === 0) {
          break
        }
      }
    }
  }
  return nearest
}

export function writeModel(out: Float32Array, mesh: Pick<Mesh3D, 'position' | 'rotation' | 'scale'>): void {
  const { rotation, scale, position } = mesh
  const rx = rotation[0]
  const ry = rotation[1]
  const rz = rotation[2]
  const sx = scale[0]
  const sy = scale[1]
  const sz = scale[2]
  const cx = Math.cos(rx)
  const cy = Math.cos(ry)
  const cz = Math.cos(rz)
  const sinX = Math.sin(rx)
  const sinY = Math.sin(ry)
  const sinZ = Math.sin(rz)

  // T × Rz × Ry × Rx × S.
  out[0] = cz * cy * sx
  out[1] = sinZ * cy * sx
  out[2] = -sinY * sx
  out[3] = 0
  out[4] = (cz * sinY * sinX - sinZ * cx) * sy
  out[5] = (sinZ * sinY * sinX + cz * cx) * sy
  out[6] = cy * sinX * sy
  out[7] = 0
  out[8] = (cz * sinY * cx + sinZ * sinX) * sz
  out[9] = (sinZ * sinY * cx - cz * sinX) * sz
  out[10] = cy * cx * sz
  out[11] = 0
  out[12] = position[0]
  out[13] = position[1]
  out[14] = position[2]
  out[15] = 1
}

export function multiplyLeft(out: Float32Array, left: Float32Array): void {
  for (let i = 0; i < 16; i += 4) {
    const x = out[i]
    const y = out[i + 1]
    const z = out[i + 2]
    const w = out[i + 3]
    for (let row = 0; row < 4; row++) {
      out[i + row] = left[row] * x + left[row + 4] * y + left[row + 8] * z + left[row + 12] * w
    }
  }
}
