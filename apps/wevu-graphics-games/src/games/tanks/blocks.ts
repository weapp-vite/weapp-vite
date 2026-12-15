import type { Mesh3D } from '@wevu/pixijs/3d'
import type { MiniGameContext } from '@wevu/pixijs/game'
import { createRenderer3D } from '@wevu/pixijs/3d'

// 和 /3d 相同的 60° 视场角；屏幕中心向上移，为摇杆留出空间。
const height = 672
const center = 286
const sin = Math.sqrt(3) / 2
const focal = height * sin
const camera = { position: [0, 18 * sin, 9] as const }
const shades = [0.74, 0.56, 0.62, 0.86, 1, 0.48]

export function project(x: number, z: number, y = 0, out = { x: 0, y: 0, scale: 0 }) {
  out.scale = focal / (18 - 0.5 * z - sin * y)
  out.x = 180 + out.scale * x
  out.y = center + out.scale * (sin * z - 0.5 * y)
  return out
}

export function ground(x: number, y: number) {
  const z = (y - center) * 18 / (focal * sin + (y - center) / 2)
  return { x: (x - 180) * (18 - 0.5 * z) / focal, z }
}

export type Block = (color: number, x: number, y: number, z: number, width: number, height: number, depth: number, yaw?: number) => void

interface Blocks {
  box: Block
  resize?: (ratio: number) => void
  composite?: () => void
  dispose?: () => void
}

/** 同一组模型在单画布宿主上用画家算法，从远到近绘制朝向相机的面。 */
export function projectedBlocks(ctx: CanvasRenderingContext2D) {
  const colors = new Map<number, string[]>()
  const px = new Float64Array(8)
  const py = new Float64Array(8)
  const point = { x: 0, y: 0, scale: 0 }
  const faces = [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2]]
  const box: Block = (color, x, y, z, w, h, d, yaw = 0) => {
    let paints = colors.get(color)
    if (!paints) {
      paints = shades.map(k => `rgb(${Math.round((color >> 16) * k)},${Math.round(((color >> 8) & 255) * k)},${Math.round((color & 255) * k)})`)
      colors.set(color, paints)
    }
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    for (let i = 0; i < 8; i++) {
      const u = (i & 1 ? w : -w) / 2
      const v = (i & 4 ? d : -d) / 2
      project(x + u * c + v * s, z + v * c - u * s, i & 2 ? y + h : y, point)
      px[i] = point.x
      py[i] = point.y
    }
    for (let i = 0; i < faces.length; i++) {
      const [a, b, c, d] = faces[i]
      if ((px[b] - px[a]) * (py[c] - py[a]) >= (py[b] - py[a]) * (px[c] - px[a])) {
        continue
      }
      ctx.fillStyle = paints[i]
      ctx.beginPath()
      ctx.moveTo(px[a], py[a])
      ctx.lineTo(px[b], py[b])
      ctx.lineTo(px[c], py[c])
      ctx.lineTo(px[d], py[d])
      ctx.fill()
    }
  }
  return { box }
}

export function createWebBlocks(ctx: CanvasRenderingContext2D, context: MiniGameContext): Blocks {
  // 只有 Web 入口使用跨画布合成；微信的离屏 WebGL 可用不等于屏幕 2D 能稳定读取它。
  const surface = context.createOffscreenCanvas({ type: 'webgl' })
  const gl = surface?.getContext('webgl') as WebGLRenderingContext | null
  if (!surface || !gl?.getContextAttributes()?.depth) {
    return projectedBlocks(ctx)
  }
  const renderer = createRenderer3D(surface, { contextRecovery: { onRestored: context.invalidate } })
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
      // 每帧选择一次绘制路径，离屏上下文恢复前仍能看到实时战场。
      if (gl.isContextLost()) {
        fallback ??= projectedBlocks(ctx)
        return fallback.box
      }
      return box
    },
    resize(ratio: number) {
      renderer.resize(360, height, ratio)
    },
    composite() {
      if (!meshes.length) {
        return
      }
      renderer.render(meshes, camera)
      ctx.drawImage(surface as CanvasImageSource, 0, center - height / 2, 360, height)
      meshes.length = 0
      for (const batch of palette.values()) {
        batch.used = 0
      }
    },
    dispose: renderer.dispose,
  }
}
