import type { Camera3D } from '@wevu/graphics/3d'
import type { CanvasTarget, Viewport } from '../types'
import { createBoxGeometry, createRenderer3D } from '@wevu/graphics/3d'

type Point = [number, number, number]
const faceShade = [0.81, 0.72, 0.89, 0.68, 1, 0.57]

export function createWorld(canvas: CanvasTarget, target: Point, offset: Point) {
  const renderer = createRenderer3D(canvas)
  const position: Point = [0, 0, 0]
  const camera: Camera3D = { position, target }
  const vertices = createBoxGeometry()
  const distance = Math.hypot(...offset)
  const horizontal = Math.hypot(offset[0], offset[2])
  const rightX = offset[2] / horizontal
  const rightZ = -offset[0] / horizontal
  const upX = offset[1] * rightZ / distance
  const upY = horizontal / distance
  const upZ = -offset[1] * rightX / distance
  let scale = 1
  let width = 0
  let height = 0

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
      width = viewport.width
      height = viewport.height
      scale = Math.max(1, height / (2 * width))
      aim(...target)
      renderer.resize(width, height, viewport.pixelRatio)
    },
    box(color: number, size: Point, at: Point, yaw = 0) {
      const r = (color >> 16) / 255
      const g = ((color >> 8) & 255) / 255
      const b = (color & 255) / 255
      for (let i = 0; i < vertices.length; i += 6) {
        const shade = faceShade[Math.floor(i / 36)]
        vertices[i + 3] = r * shade
        vertices[i + 4] = g * shade
        vertices[i + 5] = b * shade
      }
      const mesh = renderer.createMesh(vertices)
      mesh.scale = size
      mesh.position = at
      mesh.rotation[1] = yaw
      return mesh
    },
    distanceTo(at: Readonly<Point>, x: number, y: number) {
      const dx = at[0] - target[0]
      const dy = at[1] - target[1]
      const dz = at[2] - target[2]
      const depth = distance * scale - (dx * offset[0] + dy * offset[1] + dz * offset[2]) / distance
      // Match the renderer's fixed 60° vertical field of view for touch picking.
      const focal = height * Math.sqrt(3) / (2 * depth)
      const screenX = width / 2 + (rightX * dx + rightZ * dz) * focal
      const screenY = height / 2 - (upX * dx + upY * dy + upZ * dz) * focal
      return Math.hypot(x - screenX, y - screenY)
    },
  }
}
