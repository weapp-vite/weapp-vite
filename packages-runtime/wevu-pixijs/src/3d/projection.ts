import type { ScreenRay } from './matrices'
import type { Camera3D, Mesh3D, ScreenPoint3D, WorldPlane3D } from './types'
import { BOX_FACES } from './geometry'
import { FAR, FOCAL_LENGTH, NEAR, writeModel, writeScreenRay, writeViewProjection } from './matrices'
import { intersectScreenPlane } from './planeProjection'

type Point = Readonly<ScreenPoint3D>
type ProjectedPoint = ScreenPoint3D & { scale: number }

/** 面序与 Box3DOptions.faceShade 一致。四角为临时只读坐标，仅在回调内有效。 */
export type ProjectedBoxFace3D = (index: number, a: Point, b: Point, c: Point, d: Point) => void

export interface Projection3D {
  /** 投影到逻辑像素，scale 是该深度下与视平面平行的一个世界单位所占像素数。 */
  project: (point: Readonly<Mesh3D['position']>, out?: ProjectedPoint) => ProjectedPoint | null
  /** 将屏幕坐标反投影到世界平面，裁剪范围和 WebGL 拾取相同。 */
  unprojectToPlane: (x: number, y: number, plane: WorldPlane3D, out?: Mesh3D['position']) => Mesh3D['position'] | null
  /** 投影单位盒体的正向面。要求正缩放，任一角超出近远裁剪面时跳过整个盒体；不处理物体间遮挡。 */
  projectBox: (transform: Pick<Mesh3D, 'position' | 'rotation' | 'scale'>, face: ProjectedBoxFace3D) => void
}

/** 固定逻辑视口和相机快照的投影器，可在没有 WebGL 的宿主上配合 2D 场景使用。 */
export function createProjection3D(width: number, height: number, camera?: Camera3D): Projection3D {
  if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) {
    throw new RangeError('Projection dimensions must be positive and finite')
  }
  const view: Camera3D = {}
  if (camera?.position) {
    view.position = [...camera.position]
  }
  if (camera?.target) {
    view.target = [...camera.target]
  }
  const matrix = new Float64Array(16)
  writeViewProjection(matrix, width / height, view)
  const model = new Float32Array(16)
  const rayMatrix = new Float64Array(16)
  let ray: ScreenRay | undefined
  let pool: ProjectedPoint[] | undefined

  function project(x: number, y: number, z: number, out: ProjectedPoint) {
    const depth = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15]
    if (!(depth >= NEAR && depth < FAR)) {
      return null
    }
    out.x = (1 + (matrix[0] * x + matrix[8] * z + matrix[12]) / depth) * width / 2
    out.y = (1 - (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / depth) * height / 2
    out.scale = FOCAL_LENGTH * height / (2 * depth)
    return out
  }

  return {
    project(point, out = { x: 0, y: 0, scale: 0 }) {
      return project(point[0], point[1], point[2], out)
    },
    unprojectToPlane(x, y, plane, out) {
      ray = writeScreenRay(ray, rayMatrix, width, height, x, y, view)
      return intersectScreenPlane(ray, plane, out)
    },
    projectBox(transform, face) {
      const [sx, sy, sz] = transform.scale
      if (!(sx > 0 && sy > 0 && sz > 0)) {
        return
      }
      writeModel(model, transform)
      const corners = pool ??= Array.from({ length: 8 }, () => ({ x: 0, y: 0, scale: 0 }))
      for (let i = 0; i < 8; i++) {
        const x = i & 1 ? 0.5 : -0.5
        const y = i & 2 ? 0.5 : -0.5
        const z = i & 4 ? 0.5 : -0.5
        if (!project(
          model[0] * x + model[4] * y + model[8] * z + model[12],
          model[1] * x + model[5] * y + model[9] * z + model[13],
          model[2] * x + model[6] * y + model[10] * z + model[14],
          corners[i],
        )) {
          return
        }
      }
      // 用户回调内可能递归投影另一个盒体，不让内层覆盖外层尚未派发的面。
      pool = undefined
      try {
        for (let i = 0; i < BOX_FACES.length; i++) {
          const indices = BOX_FACES[i]
          const a = corners[indices[0]]
          const b = corners[indices[1]]
          const c = corners[indices[2]]
          if ((b.x - a.x) * (c.y - a.y) < (b.y - a.y) * (c.x - a.x)) {
            face(i, a, b, c, corners[indices[3]])
          }
        }
      }
      finally {
        pool = corners
      }
    },
  }
}
