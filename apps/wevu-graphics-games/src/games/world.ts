import type { Camera3D, Renderer3DOptions } from '@wevu/pixijs/3d'
import type { CanvasTarget, Viewport } from '../types'
import { createRenderer3D } from '@wevu/pixijs/3d'

type Point = [number, number, number]
const faceShade = [0.81, 0.72, 0.89, 0.68, 1, 0.57]

export function createWorld(canvas: CanvasTarget, target: Point, offset: Point, options?: Renderer3DOptions) {
  const renderer = createRenderer3D(canvas, options)
  const position: Point = [0, 0, 0]
  const camera: Camera3D = { position, target }
  const screen = { x: 0, y: 0 }
  let scale = 1
  let zoom = 1
  let yaw = 0
  let offsetX = offset[0]
  let offsetZ = offset[2]

  function aim(x: number, y: number, z: number) {
    target[0] = x
    target[1] = y
    target[2] = z
    const distance = scale / zoom
    position[0] = x + offsetX * distance
    position[1] = y + offset[1] * distance
    position[2] = z + offsetZ * distance
  }
  aim(...target)

  return {
    renderer,
    camera,
    aim,
    get zoom() {
      return zoom
    },
    set zoom(next: number) {
      zoom = next
      aim(...target)
    },
    get yaw() {
      return yaw
    },
    set yaw(next: number) {
      yaw = next
      const cos = Math.cos(next)
      const sin = Math.sin(next)
      offsetX = offset[0] * cos + offset[2] * sin
      offsetZ = offset[2] * cos - offset[0] * sin
      aim(...target)
    },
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
