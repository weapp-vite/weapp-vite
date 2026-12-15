import type { CanvasTarget } from '@wevu/pixijs'
import type { Camera3D, Mesh3D, ScreenPoint3D, WorldPlane3D } from '@wevu/pixijs/3d'
import { createRenderer3D } from '@wevu/pixijs/3d'
import { createSlashEffect } from './slashEffect'
import { roundedCylinder, sparkGeometry } from './studioGeometry'

export type SpaceEffect = 'slash' | 'fountain' | 'helix'

const turn = Math.PI * 2
const poolSize = 180
const palette = [0xE3A96F, 0xF4B77D, 0xBD8CB5, 0xA491D8, 0xB39CE2, 0xE2A4AC, 0x9EA5DF, 0xD4ACDB]
export const nozzleHeight = 0.92
const fountainFloor: WorldPlane3D = { point: [0, 0, 0], normal: [0, 1, 0] }

/** 线性阻力下的无量纲位移；零阻力与常速退化一致。 */
export function travel(time: number, drag: number) {
  return drag === 0 ? time : (1 - Math.exp(-drag * time)) / drag
}

/** 粒子和轨迹标注使用同一套重力、阻力方程。 */
export function rise(time: number, distance: number, speed: number, gravity: number, drag: number) {
  return speed * distance - gravity * (drag === 0 ? time * time / 2 : (time - distance) / drag)
}

/** 固定的粒子池及原生 WebGL 网格；切换模式不会重新上传。 */
export function createSpaceEffects(canvas: CanvasTarget) {
  const renderer = createRenderer3D(canvas, { transparentSort: 'back-to-front' })
  const position: [number, number, number] = [0, 3.2, 8.8]
  const camera: Camera3D = { position, target: [0, 1.68, 0] }
  const base = renderer.createMesh(roundedCylinder(0.78, 0.23, 0.095, 0xAC91E6))
  const emitter = renderer.createMesh(roundedCylinder(0.35, 0.69, 0.072, 0x65B3ED))
  emitter.position[1] = 0.23
  const geometries = palette.map(sparkGeometry)
  const meshes: Mesh3D[] = [base, emitter]
  const particles = Array.from({ length: poolSize }, (_, index) => {
    const seed = ((index * 137 + 41) % 251) / 251
    const angle = index * 2.399963
    const mesh = renderer.createMesh(geometries[index % geometries.length]!)
    meshes.push(mesh)
    return { mesh, seed, offset: ((index * 71) % poolSize) / poolSize, dx: Math.cos(angle), dz: Math.sin(angle) }
  })
  const point: [number, number, number] = [0, 0, 0]
  let fountainX = 0
  let fountainZ = 0
  let yaw = 0
  let slash: ReturnType<typeof createSlashEffect> | undefined
  let activeMeshes: readonly Mesh3D[] = meshes
  let span = 8.8

  function aim() {
    position[0] = Math.sin(yaw) * span
    position[2] = Math.cos(yaw) * span
  }

  return {
    resize(width: number, height: number, pixelRatio?: number) {
      renderer.resize(width, height, pixelRatio)
      span = 8.8 * Math.max(1, 0.68 * height / width)
      aim()
    },
    orbit(delta: number) {
      yaw += delta
      aim()
    },
    placeFountain(x: number, y: number) {
      const hit = renderer.unprojectToPlane(x, y, fountainFloor, camera, point)
      if (!hit || Math.hypot(hit[0], hit[2]) > 2.5) {
        return false
      }
      fountainX = hit[0]
      fountainZ = hit[2]
      return true
    },
    project(right: number, y: number, out: ScreenPoint3D) {
      point[0] = base.position[0] + Math.cos(yaw) * right
      point[1] = y
      point[2] = base.position[2] - Math.sin(yaw) * right
      return renderer.project(point, camera, out)
    },
    render(active: boolean) {
      renderer.render(active ? activeMeshes : [], camera)
    },
    dispose: renderer.dispose,
    paint(effect: SpaceEffect, phase: number, density: number, gravity: number, drag: number) {
      if (effect === 'slash') {
        slash ??= createSlashEffect(renderer)
        slash.paint(phase)
        activeMeshes = slash.meshes
        return
      }
      activeMeshes = meshes
      const helix = effect === 'helix'
      base.position[0] = emitter.position[0] = helix ? 0 : fountainX
      base.position[2] = emitter.position[2] = helix ? 0 : fountainZ
      const limit = helix ? poolSize : Math.round(poolSize * density)
      for (let i = 0; i < particles.length; i++) {
        const { mesh, seed, offset, dx, dz } = particles[i]!
        mesh.visible = i < limit
        if (!mesh.visible) {
          continue
        }
        const age = (phase * (helix ? 2 : 6) + offset) % 1
        if (helix) {
          const angle = age * turn * 2.55 + (i % 2) * Math.PI
          const radius = age * 0.75 + 0.29
          mesh.position[0] = Math.cos(angle) * radius
          mesh.position[1] = 0.93 + age * 2.9
          mesh.position[2] = Math.sin(angle) * radius
        }
        else {
          const time = age * 1.7
          const distance = travel(time, drag)
          const radius = 0.08 + distance * (0.35 + seed * 2.75)
          mesh.position[0] = fountainX + dx * radius
          mesh.position[1] = nozzleHeight + rise(time, distance, 5.7 + seed * 2.1, gravity, drag)
          mesh.position[2] = fountainZ + dz * radius
          if (mesh.position[1] < 0.04) {
            mesh.visible = false
            continue
          }
        }
        const fade = Math.min(age * 22, (1 - age) * 7, 1)
        mesh.alpha = fade * 0.78
        const size = (0.040 + seed * 0.047) * (1.16 - age * 0.56)
        mesh.scale[0] = mesh.scale[1] = mesh.scale[2] = size
      }
    },
  }
}
