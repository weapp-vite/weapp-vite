import type { CanvasTarget } from '../canvas'
import type { BoxRay } from './boxPicking'
import type { Mesh3D, Scene3D, Scene3DOptions } from './types'
import { intersectBox } from './boxPicking'
import { writeBoxRay } from './matrices'
import { createRenderer3D } from './renderer'

/** 在画布上创建持有网格的同步 3D 场景。 */
export function createScene3D(canvas: CanvasTarget, options?: Scene3DOptions): Scene3D {
  const renderer = createRenderer3D(canvas)
  const camera = options?.camera
  const meshes: Mesh3D[] = []
  let width: number | undefined
  let height: number | undefined
  let picking: { ray: BoxRay, matrix: Float32Array } | undefined
  return {
    box(options) {
      const mesh = renderer.createBox(options)
      const dispose = mesh.dispose
      mesh.dispose = () => {
        const index = meshes.indexOf(mesh)
        if (index !== -1) {
          meshes.splice(index, 1)
          dispose()
        }
      }
      meshes.push(mesh)
      return mesh
    },
    resize(nextWidth, nextHeight, pixelRatio) {
      renderer.resize(nextWidth, nextHeight, pixelRatio)
      width = nextWidth
      height = nextHeight
    },
    render() {
      renderer.render(meshes, camera)
    },
    project(point, out) {
      return renderer.project(point, camera, out)
    },
    pick(x, y) {
      const w = width ?? canvas.width
      const h = height ?? canvas.height
      if (!meshes.length || !(x >= 0 && x < w && y >= 0 && y < h)) {
        return undefined
      }
      const { ray, matrix } = picking ??= {
        ray: { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, near: 0, far: 0 },
        matrix: new Float32Array(16),
      }
      writeBoxRay(ray, matrix, w, h, x, y, camera)
      let depth = ray.far
      let result: Mesh3D | undefined
      for (const mesh of meshes) {
        if (mesh.visible) {
          const hit = intersectBox(ray, mesh, matrix, depth)
          if (hit < depth) {
            depth = hit
            result = mesh
          }
        }
      }
      return result
    },
    dispose() {
      meshes.length = 0
      picking = undefined
      renderer.dispose()
    },
  }
}
