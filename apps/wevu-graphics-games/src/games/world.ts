import type { Camera3D } from '@wevu/graphics/3d'
import type { CanvasTarget, Viewport } from '../types'
import { createRenderer3D } from '@wevu/graphics/3d'

type Point = [number, number, number]
const faceShade = [0.81, 0.72, 0.89, 0.68, 1, 0.57]

export function createWorld(canvas: CanvasTarget, target: Point, offset: Point) {
  const renderer = createRenderer3D(canvas)
  const position: Point = [0, 0, 0]
  const camera: Camera3D = { position, target }
  const screen = { x: 0, y: 0 }
  let scale = 1

  function aim(x: number, y: number, z: number) {
    target[0] = x
    target[1] = y
    target[2] = z
    position[0] = x + offset[0] * scale
    position[1] = y + offset[1] * scale
    position[2] = z + offset[2] * scale
  }
  aim(...target)

  return {
    renderer,
    camera,
    aim,
    resize(viewport: Viewport) {
      scale = Math.max(1, viewport.height / (2 * viewport.width))
      aim(...target)
      renderer.resize(viewport.width, viewport.height, viewport.pixelRatio)
    },
    box(color: number, size: Point, at: Point, yaw = 0) {
      const mesh = renderer.createBox({ color, size, position: at, faceShade })
      mesh.rotation[1] = yaw
      return mesh
    },
    distanceTo(at: Readonly<Point>, x: number, y: number) {
      const projected = renderer.project(at, camera, screen)
      return projected ? Math.hypot(x - projected.x, y - projected.y) : Infinity
    },
  }
}
