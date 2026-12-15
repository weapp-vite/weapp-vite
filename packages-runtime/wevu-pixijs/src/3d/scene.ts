import type { CanvasTarget } from '../canvas'
import type { Mesh3D, Scene3D, Scene3DOptions } from './types'
import { createRenderer3D } from './renderer'

/** 在画布上创建持有网格的同步 3D 场景。 */
export function createScene3D(canvas: CanvasTarget, options?: Scene3DOptions): Scene3D {
  const renderer = createRenderer3D(canvas, options)
  const camera = options?.camera
  const meshes: Mesh3D[] = []

  function track<T extends Mesh3D>(mesh: T): T {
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
  }

  return {
    box: options => track(renderer.createBox(options)),
    plane: options => track(renderer.createPlane(options)),
    updateTexture: renderer.updateTexture,
    resize: renderer.resize,
    render() {
      renderer.render(meshes, camera)
    },
    project(point, out) {
      return renderer.project(point, camera, out)
    },
    unprojectToPlane(x, y, plane, out) {
      return renderer.unprojectToPlane(x, y, plane, camera, out)
    },
    pick(x, y, out) {
      return meshes.length ? renderer.pickBox(x, y, meshes, camera, out) : undefined
    },
    dispose() {
      meshes.length = 0
      renderer.dispose()
    },
  }
}
