import type { ScreenRay } from './matrices'
import type { WorldPlane3D } from './types'

/** 射线按相机深度推进，与盒体拾取使用同一套近远裁剪边界。 */
export function intersectScreenPlane(ray: ScreenRay, plane: WorldPlane3D, out?: [number, number, number]): [number, number, number] | null {
  const { x, y, z, dx, dy, dz, near, far } = ray
  const [normalX, normalY, normalZ] = plane.normal
  const scale = Math.max(Math.abs(normalX), Math.abs(normalY), Math.abs(normalZ))
  if (!(scale > 0 && Number.isFinite(scale))) {
    return null
  }
  // 法线只表示方向；压低量级，避免正比例缩放改变求交结果。
  const nx = normalX / scale
  const ny = normalY / scale
  const nz = normalZ / scale
  const alongX = dx * nx
  const alongY = dy * ny
  const alongZ = dz * nz
  const delta = alongX + alongY + alongZ
  // 平行时各项可能抵消到浮点舍入误差，不能把误差当作可见交点。
  if (Math.abs(delta) <= 4 * Number.EPSILON * Math.max(Math.abs(alongX), Math.abs(alongY), Math.abs(alongZ))) {
    return null
  }
  const [px, py, pz] = plane.point
  const depth = ((px - x) * nx + (py - y) * ny + (pz - z) * nz) / delta
  if (!(depth >= near && depth < far)) {
    return null
  }
  const hitX = x + dx * depth
  const hitY = y + dy * depth
  const hitZ = z + dz * depth
  if (!Number.isFinite(hitX) || !Number.isFinite(hitY) || !Number.isFinite(hitZ)) {
    return null
  }
  if (!out) {
    return [hitX, hitY, hitZ]
  }
  out[0] = hitX
  out[1] = hitY
  out[2] = hitZ
  return out
}
