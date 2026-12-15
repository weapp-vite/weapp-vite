import type { BoxHit3D, CanvasRenderer3D, Plane3D } from '@wevu/pixijs/3d'
import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createRenderer2D, createSpriteAnimation, sliceSpriteSheet } from '@wevu/pixijs/2d'
import { animateProgress, createAnimationSlot, createCubicBezierEasing, createKeyframeTrack, createTapGesture, createVectorKeyframeTrack } from '@wevu/pixijs/game'
import { createWorld } from './world'

const stations = [[-4, 2], [0, 2], [0, -2]] as const
const bridgePaths = stations.slice(0, -1).map((from, index) => createVectorKeyframeTrack([
  { at: 0, value: from },
  { at: 1, value: stations[index + 1]! },
]))
const colors = [0x3FD4D1, 0xEF936C] as const
const quarterTurn = Math.PI / 2
const fallStart = 0.17
const bridgeFall = createKeyframeTrack([
  { at: fallStart, value: 0, ease: createCubicBezierEasing(1 / 3, 0, 2 / 3, 1 / 3) },
  { at: 1, value: 8 * (1 - fallStart) ** 2 },
])

function createProgressPlaque(renderer: CanvasRenderer3D, context: MiniGameContext) {
  const tileWidth = 64
  const frameCount = stations.length
  const source = context.createOffscreenCanvas({ type: '2d', width: tileWidth * frameCount, height: 24 })
  if (!source) {
    return
  }
  let allocated: Plane3D | undefined
  try {
    const { stage, render } = createRenderer2D(source)
    const unlit = '#4d6581'
    const lit = '#c8f76b'
    // 三个结果先绘入同一张图，过桥时只换裁剪区，不重新上传 Canvas。
    for (let completed = 0; completed < frameCount; completed++) {
      const x = completed * tileWidth
      stage.rect({ x, width: tileWidth, height: 24, color: '#22334d' })
      stage.rect({ x: x + 5, y: 5, width: 24, height: 14, color: completed > 0 ? lit : unlit })
      stage.rect({ x: x + 35, y: 5, width: 24, height: 14, color: completed > 1 ? lit : unlit })
    }
    render()
    const mesh = allocated = renderer.createPlane({ width: 1.45, height: 0.54, position: [0, 2.22, -2.25], texture: source })
    const clip = createSpriteAnimation(mesh, sliceSpriteSheet(source, frameCount))
    return {
      mesh,
      update(completed: number) {
        clip.seekProgress(completed / (frameCount - 1))
      },
    }
  }
  catch {
    allocated?.dispose()
    // 此计分牌可选：不能把 2D 画布作为纹理的宿主仍可完成两座浮桥。
  }
}

export function createGame(canvas: CanvasTarget, context: MiniGameContext): Game {
  const world = createWorld(canvas, [-1.25, -0.35, 0.65], [6.25, 7.4, 16], { contextRecovery: true })
  const { box } = world
  const scenery = [box(0x243954, [58, 0.3, 60], [0, -5.9, 0])]
  for (const [x, z] of stations) {
    scenery.push(
      box(0x7E8199, [1.05, 2.8, 1.05], [x, -1.65, z]),
      box(0xB5BAC8, [1.24, 0.37, 1.24], [x, -0.53, z]),
      box(0xF3DCD0, [1.44, 0.36, 1.44], [x, -0.18, z]),
    )
  }
  for (const sign of [-1, 1]) {
    scenery.push(
      box(colors[0], [0.2, 0.035, 0.67], [-2 + sign * 1.38, 0.02, 2]),
      box(colors[1], [0.67, 0.035, 0.2], [0, 0.02, sign * 1.38]),
      box(0x73DBC6, [0.18, 1.23, 0.29], [sign * 0.49, 0.62, -2.22]),
    )
  }
  scenery.push(
    box(0x79E5CA, [1.15, 0.21, 0.31], [0, 1.25, -2.22]),
    box(0xFFDFA0, [0.44, 0.09, 0.44], [0, 0.05, -2]),
    box(0x416784, [4.1, 0.15, 0.7], [-4.3, -2.9, -3.2]),
    box(0x416784, [3.5, 0.13, 0.45], [3.7, -3.5, 1.2]),
  )
  const spans = [
    box(colors[0], [2.58, 0.23, 0.75], [-2, -0.115, 2], quarterTurn),
    box(colors[1], [2.58, 0.23, 0.75], [0, -0.115, 0]),
  ]
  const dial = box(0xFFE19E, [0.4, 0.11, 0.4], [-2, 0.075, 2], Math.PI / 4)
  const beacon = box(0xFFE19E, [0.28, 0.28, 0.28], [0, 0.95, 2], Math.PI / 4)
  beacon.rotation[2] = Math.PI / 4
  const warning = box(0xFF625C, [0.4, 0.4, 0.4], [0, 1, 0], Math.PI / 4)
  warning.rotation[2] = Math.PI / 4
  const jacket = box(0x6B4FA7, [0.36, 0.44, 0.34], [-4, 0.22, 2])
  const hood = box(0xFFF3DC, [0.26, 0.25, 0.27], [-4, 0.53, 2], Math.PI / 4)
  const hit: BoxHit3D = { point: [0, 0, 0], depth: 0 }
  const travel: [number, number] = [0, 0]
  const pressedMarker = box(0xC7EFF9, [0.16, 0.16, 0.16], [0, 0, 0], Math.PI / 4)
  pressedMarker.visible = false
  const scene = [...scenery, ...spans, jacket, hood]
  const wonScene = [...scene, beacon]
  const controls = [dial, beacon]
  const touchTargets = [beacon, dial]
  const controlAnchor = (target: typeof dial) => target.position
  const touchPicking = { camera: world.camera, radiusOf: (target: typeof dial) => target === dial ? 48 : 50 }
  const playingScene = [...scene, ...controls, pressedMarker]
  const lostScene = [...scene, warning]
  const renderLists = [playingScene, lostScene, wonScene]
  let plaque = createProgressPlaque(world.renderer, context)
  if (plaque) {
    for (const list of renderLists) {
      list.push(plaque.mesh)
    }
  }

  function updatePlaque(completed: number) {
    if (!plaque) {
      return
    }
    try {
      plaque.update(completed)
    }
    catch {
      const { mesh } = plaque
      plaque = undefined
      // 渲染器会校验所有网格的归属；先从各场景移除，再释放可选计分牌。
      for (const list of renderLists) {
        list.splice(list.indexOf(mesh), 1)
      }
      mesh.dispose()
    }
  }

  let phase: GameSnapshot['phase'] = 'playing'
  let score = 0
  let checkpoint = 0
  const walk = createAnimationSlot()
  let fallingWarning = false
  const fallCues = [{
    at: fallStart,
    run() { fallingWarning = true },
  }]
  let dirty = true
  const angles = [quarterTurn, 0]

  function walker(x: number, z: number, y: number) {
    jacket.position[0] = hood.position[0] = x
    jacket.position[2] = hood.position[2] = z
    jacket.position[1] = y + 0.22
    hood.position[1] = y + 0.53
  }
  function cues() {
    const [, z] = stations[score + 1]
    const bridge = spans[score]
    dial.position[0] = bridge.position[0]
    dial.position[2] = bridge.position[2]
    beacon.position[1] = score === 0 ? 0.95 : 1.52
    beacon.position[2] = z
  }
  function restart() {
    phase = 'playing'
    walk.stop()
    fallingWarning = false
    score = checkpoint
    updatePlaque(score)
    angles[0] = spans[0].rotation[1] = checkpoint === 0 ? quarterTurn : 0
    angles[1] = spans[1].rotation[1] = 0
    const [x, z] = stations[checkpoint]
    walker(x, z, 0)
    cues()
    dirty = true
  }

  function startWalk(contact: readonly [number, number, number]) {
    const connected = angles[score] === score * quarterTurn
    const samplePath = bridgePaths[score]!
    if (!connected) {
      warning.position[0] = contact[0]
      warning.position[1] = contact[1] + 0.36
      warning.position[2] = contact[2]
    }
    let sampledTravel = 0
    walk.play(finish => animateProgress(context, 0.75, (t) => {
      if (t === 0) {
        return
      }
      const travelPhase = connected ? t : Math.min(t, 0.30)
      if (travelPhase !== sampledTravel) {
        samplePath(travelPhase, travel)
        sampledTravel = travelPhase
      }
      walker(travel[0], travel[1], connected ? 0 : -bridgeFall(t))
      dirty = true
    }, {
      maxStep: 0.05,
      cues: connected ? undefined : fallCues,
      onError: finish,
      onComplete() {
        if (!finish()) {
          return
        }
        if (!connected) {
          phase = 'lost'
        }
        else if (++score === spans.length) {
          beacon.position[1] = 1.83
          phase = 'won'
        }
        else {
          cues()
        }
        updatePlaque(score)
      },
    }))
  }

  let exactBeacon = false
  const input = createTapGesture({
    pick(x, y) {
      if (phase !== 'playing') {
        return 'restart' as const
      }
      if (walk.playing) {
        return
      }
      const exact = world.renderer.pickBox(x, y, controls, world.camera, hit)
      exactBeacon = exact === beacon
      if (exact) {
        return exact
      }
      // 精确命中优先；小机关可以有独立触控区，不必放大网格。
      return world.renderer.pickProjected(x, y, touchTargets, controlAnchor, touchPicking)
    },
    onPressChange(target, pressed) {
      if (target === 'restart') {
        return
      }
      pressedMarker.visible = pressed
      if (pressed) {
        pressedMarker.position[0] = target.position[0]
        pressedMarker.position[1] = target.position[1] + 0.32
        pressedMarker.position[2] = target.position[2]
      }
      dirty = true
    },
    onTap(target) {
      if (target === 'restart') {
        restart()
      }
      else if (target === dial) {
        angles[score] = quarterTurn - angles[score]
        dirty = true
      }
      else if (target === beacon) {
        startWalk(exactBeacon ? hit.point : beacon.position)
      }
    },
  })

  return {
    enter(entry) {
      const bridge = entry?.query?.bridge
      if (bridge === '1' || bridge === '2') {
        checkpoint = bridge === '2' ? 1 : 0
        restart()
      }
    },
    share() {
      const bridge = Math.min(spans.length, score + 1)
      return { title: `浮阶谜径 · 来试第 ${bridge} 座桥`, query: { bridge } }
    },
    resize(viewport) {
      world.resize(viewport)
      dirty = true
    },
    input,
    frame(seconds) {
      const dt = Math.min(0.05, Math.max(0, seconds))
      for (let i = 0; i < spans.length; i++) {
        const rotation = spans[i].rotation
        const error = angles[i] - rotation[1]
        if (dt > 0 && error !== 0) {
          rotation[1] = Math.abs(error) <= 14 * dt ? angles[i] : rotation[1] + Math.sign(error) * 14 * dt
          dirty = true
        }
      }
      if (dirty || seconds === 0 || world.renderer.needsContextRecovery) {
        world.renderer.render(phase === 'won' ? wonScene : fallingWarning ? lostScene : playingScene, world.camera)
        dirty = false
      }
    },
    snapshot: () => ({ phase, score }),
    dispose() {
      walk.stop()
      world.renderer.dispose()
    },
  }
}
