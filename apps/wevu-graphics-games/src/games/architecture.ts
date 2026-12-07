import type { Mesh3D } from '@wevu/pixijs/3d'
import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createDragGesture, createPinchGesture } from '@wevu/pixijs/game'
import { createWorld } from './world'

// 微信在分包加载成功后提供该入口的 CommonJS 导出。
declare const require: (path: './roof/game.js') => { texture: string }

type Point = Mesh3D['position']
const bronze = 0xE8AB58
const cinnabar = 0xBC4937
const sockets = [[-1.34, -1], [-1.34, 1], [1.34, -1], [1.34, 1]] as const

function hip(width: number, depth: number, rise: number, color: number) {
  const profile = [
    [-width, 0, depth],
    [width, 0, depth],
    [width, 0, -depth],
    [-width, 0, -depth],
    [-width * 0.49, rise, depth * 0.16],
    [width * 0.49, rise, depth * 0.16],
    [width * 0.49, rise, -depth * 0.16],
    [-width * 0.49, rise, -depth * 0.16],
  ]
  const vertices = new Float32Array(5 * 6 * 6)
  const uvs = new Float32Array(5 * 6 * 2)
  let uv = 0
  let i = 0
  for (let face = 0; face < 5; face++) {
    const next = (face + 1) % 4
    const ridge = face === 4
    const corners = ridge ? [4, 5, 6, 7] : [face, next, next + 4, face + 4]
    const shade = [0.95, 0.78, 0.86, 0.68, 1][face] / 255
    for (const corner of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z] = profile[corners[corner]]
      vertices[i++] = x
      vertices[i++] = y
      vertices[i++] = z
      vertices[i++] = (color >> 16) * shade
      vertices[i++] = ((color >> 8) & 255) * shade
      vertices[i++] = (color & 255) * shade
      // 纵向瓦垄从屋脊落到檐边；瓦当沿檐口排列。
      uvs[uv++] = Number(corner === 1 || corner === 2)
      uvs[uv++] = ridge ? 0 : Number(corner < 2)
    }
  }
  return { vertices, uvs }
}

export function createGame(canvas: CanvasTarget, { loadBundle, loadImage, clearImageCache, invalidate, vibrate }: MiniGameContext): Game {
  const world = createWorld(canvas, [0, 0.55, 0.9], [5.7, 8, 14.2])
  const { box, renderer } = world
  const roofs: Mesh3D[] = []
  function roof(width: number, depth: number, rise: number, color: number, y: number) {
    const { vertices, uvs } = hip(width, depth, rise, color)
    const mesh = renderer.createMesh(vertices, { uvs })
    roofs.push(mesh)
    mesh.position[1] = y
    return mesh
  }
  const base = [
    box(0x254843, [40, 0.22, 45], [0, -1.09, 0]),
    box(0x76968B, [4.6, 0.34, 3.5], [0, -0.65, 0]),
    box(0xC5C5A3, [4.1, 0.48, 2.94], [0, -0.28, 0]),
    box(0xA4B69A, [1.4, 0.2, 0.5], [0, -0.39, 1.67]),
    box(0x8DA58B, [1.55, 0.18, 0.44], [0, -0.59, 1.96]),
  ]
  const columns: Mesh3D[] = []
  for (const [x, z] of sockets) {
    columns.push(
      box(cinnabar, [0.27, 1.42, 0.27], [x, 0.67, z]),
      box(0xE1B981, [0.43, 0.16, 0.43], [x, 0.04, z]),
      box(0xA34338, [0.49, 0.19, 0.38], [x, 1.29, z]),
    )
  }
  const eaves = [
    box(cinnabar, [3.02, 0.23, 2.24], [0, 1.45, 0]),
    box(0x244C44, [4.3, 0.15, 3.04], [0, 1.69, 0]),
    roof(2.13, 1.51, 0.52, 0x4F9C7B, 1.77),
    box(0xDEC385, [2.1, 0.12, 0.47], [0, 2.28, 0]),
  ]
  const crown = [
    box(cinnabar, [1.61, 0.3, 0.49], [0, 2.47, 0]),
    box(0x254B44, [2.65, 0.1, 1.79], [0, 2.64, 0]),
    roof(1.31, 0.89, 0.52, 0x6CAD82, 2.69),
    box(bronze, [1.3, 0.08, 0.38], [0, 3.2, 0]),
    box(0xFFDC8A, [0.18, 0.31, 0.18], [0, 3.35, 0], Math.PI / 4),
  ]
  function part(meshes: Mesh3D[], floor: number, x: number, z: number, color: number) {
    const at: Point = [x, -0.29, z]
    base.push(box(color, [1.63, 0.26, 1.38], [x, -0.74, z], Math.atan2(5.7, 14.2)))
    return {
      at,
      floor,
      pieces: meshes.map((mesh) => {
        const { position, scale } = mesh
        mesh.position = [0, 0, 0]
        mesh.scale = [1, 1, 1]
        return { mesh, position, scale }
      }),
    }
  }
  const parts = [
    part(columns, -0.04, 1.55, 4.7, 0x8D5140),
    part(eaves, 1.34, 3.36, 3.97, 0x397664),
    part(crown, 2.32, -0.26, 5.43, 0xA47D40),
  ]
  const partAnchor = (part: (typeof parts)[number]) => part.at
  const partPicking = { camera: world.camera, radius: 57 }
  const joints = [
    sockets.map(([x, z]) => box(bronze, [0.29, 0.055, 0.29], [x, -0.01, z], Math.PI / 4)),
    sockets.map(([x, z]) => box(bronze, [0.21, 0.08, 0.21], [x, 1.417, z], Math.PI / 4)),
    [box(bronze, [0.31, 0.1, 0.31], [0, 2.36, 0], Math.PI / 4)],
  ]
  const pegs = [-0.42, 0, 0.42].map(n => box(bronze, [0.18, 0.27, 0.19], [1.92 + n, -0.67, 6.18 - n * 0.4], Math.PI / 4))
  const warning = [-Math.PI / 4, Math.PI / 4].map(angle =>
    box(0xFA7156, [0.87, 0.14, 0.16], [1.92, -0.64, 6.18], angle))
  const scene = [...base, ...columns, ...eaves, ...crown]
  const worldCount = scene.length
  let phase: GameSnapshot['phase'] = 'playing'
  let assemblyPointer: number | undefined
  let hovered = false
  let highlightedPad: Mesh3D | undefined
  let score = 0
  let misses = 0
  let disposed = false
  let lowMemory = false

  function findPart(x: number, y: number) {
    const part = renderer.pickProjected(x, y, parts, partAnchor, partPicking)
    return part ? parts.indexOf(part) : -1
  }

  function setHover(next: boolean) {
    if (hovered !== next) {
      hovered = next
      invalidate()
    }
  }

  function restart() {
    score = misses = 0
    world.zoom = 1
    world.yaw = 0
    phase = 'playing'
    invalidate()
  }

  function setZoom(value: number) {
    const zoom = Math.min(1.35, Math.max(0.9, value))
    if (zoom !== world.zoom) {
      world.zoom = zoom
      invalidate()
    }
  }

  function orbit(radians: number) {
    if (radians !== 0) {
      world.yaw = (world.yaw + radians) % (2 * Math.PI)
      invalidate()
    }
  }

  let pinchZoom = 1
  const inspect = createPinchGesture({
    singleInput: createDragGesture({
      onDrag(dx) {
        orbit(-dx * 0.012)
      },
      onTap: restart,
    }),
    onPinchStart() {
      pinchZoom = world.zoom
    },
    onTransform(scale, _centerX, _centerY, rotationDelta) {
      setZoom(pinchZoom * scale)
      orbit(-rotationDelta)
    },
  })

  async function applyRoofTexture() {
    const { tile } = await loadBundle({
      async tile() {
        if (disposed || lowMemory) {
          return undefined
        }
        const path = require('./roof/game.js').texture
        return { path, image: await loadImage(path) }
      },
    }, { subpackage: 'roof' })
    if (!tile) {
      return
    }
    const { path, image } = tile
    if (lowMemory) {
      clearImageCache(path)
    }
    else if (!disposed) {
      for (const roof of roofs) {
        roof.texture = image
      }
      invalidate()
    }
  }
  void applyRoofTexture().catch(() => {
    // 分包、图片或纹理上传不可用时仍可用纯色屋顶玩完整局。
  })

  return {
    frameMode: 'on-demand',
    multiTouch: true,
    resize(viewport) {
      hovered = false
      world.resize(viewport)
    },
    enter() {
      setHover(false)
    },
    mouseInput: {
      move({ x, y }) {
        setHover(phase === 'playing' && assemblyPointer === undefined && findPart(x, y) === score)
      },
    },
    memoryWarning() {
      if (lowMemory) {
        return
      }
      lowMemory = true
      if (roofs.some(roof => roof.texture !== undefined)) {
        for (const roof of roofs) {
          roof.texture = undefined
        }
        invalidate()
      }
      clearImageCache()
    },
    wheelInput({ deltaY }) {
      if (phase === 'won' && deltaY) {
        setZoom(world.zoom - deltaY / 800)
      }
    },
    touchInput(frame) {
      if ((frame.kind === 'end' || frame.kind === 'cancel') && frame.changedTouches.some(point => point.pointerId === assemblyPointer)) {
        assemblyPointer = undefined
      }
      if (phase === 'won') {
        inspect(frame)
        return
      }
      const first = frame.changedTouches[0]
      if (frame.kind !== 'start' || assemblyPointer !== undefined || !first) {
        return
      }
      const { x, y } = first
      assemblyPointer = first.pointerId
      setHover(false)
      if (phase === 'lost') {
        restart()
        return
      }
      const pick = findPart(x, y)
      if (pick < score) {
        return
      }
      if (pick === score) {
        if (++score === parts.length) {
          phase = 'won'
        }
        void vibrate(phase === 'won' ? 'medium' : 'light')
      }
      else if (++misses === pegs.length) {
        phase = 'lost'
      }
      invalidate()
    },
    frame() {
      for (let i = 0; i < parts.length; i++) {
        const { at, floor, pieces } = parts[i]
        const installed = i < score
        const factor = installed ? 1 : 0.31
        for (const { mesh, position, scale } of pieces) {
          mesh.position[0] = installed ? position[0] : at[0] + position[0] * factor
          mesh.position[1] = installed ? position[1] : -0.61 + (position[1] - floor) * factor
          mesh.position[2] = installed ? position[2] : at[2] + position[2] * factor
          mesh.scale[0] = scale[0] * factor
          mesh.scale[1] = scale[1] * factor
          mesh.scale[2] = scale[2] * factor
        }
      }
      scene.length = worldCount
      if (phase === 'playing') {
        scene.push(...joints[score])
        if (hovered) {
          highlightedPad ??= box(0xFAD381, [1.63, 0.02, 1.38], [0, -0.6, 0], Math.atan2(5.7, 14.2))
          const { at } = parts[score]
          highlightedPad.position[0] = at[0]
          highlightedPad.position[2] = at[2]
          scene.push(highlightedPad)
        }
      }
      if (phase === 'lost') {
        scene.push(...warning)
      }
      for (let i = misses; i < pegs.length; i++) {
        scene.push(pegs[i])
      }
      renderer.render(scene, world.camera)
    },
    snapshot: () => ({ phase, score }),
    dispose() {
      disposed = true
      renderer.dispose()
    },
  }
}
