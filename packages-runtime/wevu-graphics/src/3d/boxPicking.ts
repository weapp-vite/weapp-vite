import type { Mesh3D } from './types'
import { writeModel } from './matrices'

export interface BoxRay {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  near: number
  far: number
}

/** 将射线投到盒子的三个局部轴，在相机可见范围内求交。 */
export function intersectBox(ray: BoxRay, mesh: Mesh3D, model: Float32Array, closest: number): number {
  writeModel(model, mesh)
  const x = ray.x - mesh.position[0]
  const y = ray.y - mesh.position[1]
  const z = ray.z - mesh.position[2]
  let enter = -Infinity
  let exit = Infinity

  for (let col = 0; col < 12; col += 4) {
    const a = model[col]
    const b = model[col + 1]
    const c = model[col + 2]
    const half = (a * a + b * b + c * c) / 2
    if (!(half > 0)) {
      return closest
    }
    const origin = x * a + y * b + z * c
    const velocity = ray.dx * a + ray.dy * b + ray.dz * c
    if (velocity === 0) {
      if (Math.abs(origin) > half) {
        return closest
      }
      continue
    }
    const first = (-half - origin) / velocity
    const second = (half - origin) / velocity
    enter = Math.max(enter, Math.min(first, second))
    exit = Math.min(exit, Math.max(first, second))
    if (enter > exit) {
      return closest
    }
  }

  const depth = enter >= ray.near ? enter : exit
  return depth >= ray.near && depth < closest ? depth : closest
}
