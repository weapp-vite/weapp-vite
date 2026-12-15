import type { Container2D, Polygon2D } from '@wevu/pixijs/2d'
import type { Mesh3D, ProjectedBoxFace3D } from '@wevu/pixijs/3d'
import type { MiniGameContext } from '@wevu/pixijs/game'
import { createProjection3D, createRenderer3D } from '@wevu/pixijs/3d'

const height = 672
const offsetY = 286 - height / 2
const camera = { position: [0, 9 * Math.sqrt(3), 9] as const }
const projection = createProjection3D(360, height, camera)
const floor = { point: [0, 0, 0], normal: [0, 1, 0] } as const
const shades = [0.74, 0.56, 0.62, 0.86, 1, 0.48]

export function project(x: number, z: number, y = 0) {
  const p = projection.project([x, y, z])!
  p.y += offsetY
  return p
}

export function ground(x: number, y: number) {
  const [worldX, , worldZ] = projection.unprojectToPlane(x, y - offsetY, floor)!
  return { x: worldX, z: worldZ }
}

export type Block = (color: number, x: number, y: number, z: number, width: number, height: number, depth: number, yaw?: number) => void

interface Blocks {
  box: Block
  resize?: (ratio: number) => void
  render: () => void
  dispose?: () => void
}

/** 复用投影面的场景节点；宿主只需要一块屏幕画布。 */
export function projectedBlocks(parent: Container2D): Blocks {
  const layer = parent.group({ y: offsetY })
  const colors = new Map<number, string[]>()
  const faces: Polygon2D[] = []
  const model: Pick<Mesh3D, 'position' | 'rotation' | 'scale'> = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
  let used = 0
  let paints: string[]
  const face: ProjectedBoxFace3D = (index, a, b, c, d) => {
    const node = faces[used] ??= layer.polygon([], { color: paints[index] })
    used++
    node.visible = true
    node.color = paints[index]
    const p = node.points
    p[0] = a.x
    p[1] = a.y
    p[2] = b.x
    p[3] = b.y
    p[4] = c.x
    p[5] = c.y
    p[6] = d.x
    p[7] = d.y
  }
  return {
    box(color, x, y, z, w, h, d, yaw = 0) {
      let palette = colors.get(color)
      if (!palette) {
        palette = shades.map(k => `rgb(${Math.round((color >> 16) * k)},${Math.round(((color >> 8) & 255) * k)},${Math.round((color & 255) * k)})`)
        colors.set(color, palette)
      }
      paints = palette
      model.position[0] = x
      model.position[1] = y + h / 2
      model.position[2] = z
      model.scale[0] = w
      model.scale[1] = h
      model.scale[2] = d
      model.rotation[1] = yaw
      projection.projectBox(model, face)
    },
    render() {
      for (let i = used; i < faces.length; i++) {
        faces[i].visible = false
      }
      used = 0
    },
  }
}

export function createWebBlocks(parent: Container2D, context: MiniGameContext): Blocks {
  const surface = context.createOffscreenCanvas({ type: 'webgl' })
  const gl = surface?.getContext('webgl') as WebGLRenderingContext | null
  if (!surface || !gl?.getContextAttributes()?.depth) {
    return projectedBlocks(parent)
  }
  const renderer = createRenderer3D(surface, { contextRecovery: { onRestored: context.invalidate } })
  const sprite = parent.sprite(surface, { y: offsetY, width: 360, height })
  const backup = parent.group({ visible: false })
  let fallback: Blocks | undefined
  const meshes: Mesh3D[] = []
  const palette = new Map<number, { used: number, meshes: Mesh3D[] }>()
  const box: Block = (color, x, y, z, w, h, d, yaw = 0) => {
    let batch = palette.get(color)
    if (!batch) {
      batch = { used: 0, meshes: [] }
      palette.set(color, batch)
    }
    const index = batch.used++
    const mesh = batch.meshes[index] ??= renderer.createBox({ color, faceShade: shades })
    mesh.position[0] = x
    mesh.position[1] = y + h / 2
    mesh.position[2] = z
    mesh.scale[0] = w
    mesh.scale[1] = h
    mesh.scale[2] = d
    mesh.rotation[1] = yaw
    meshes.push(mesh)
  }
  return {
    get box() {
      backup.visible = gl.isContextLost()
      sprite.visible = !backup.visible
      if (backup.visible) {
        fallback ??= projectedBlocks(backup)
        return fallback.box
      }
      return box
    },
    resize(ratio) {
      renderer.resize(360, height, ratio)
    },
    render() {
      if (backup.visible) {
        fallback!.render()
        return
      }
      renderer.render(meshes, camera)
      meshes.length = 0
      for (const batch of palette.values()) {
        batch.used = 0
      }
    },
    dispose: renderer.dispose,
  }
}
