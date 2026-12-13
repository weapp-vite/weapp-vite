import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { animateProgress, createKeyframeTrack } from '@wevu/pixijs/game'
import { createWorld } from './world'

const stations = [[-4, 2], [0, 2], [0, -2]] as const
const colors = [0x3FD4D1, 0xEF936C] as const
const quarterTurn = Math.PI / 2
const fallStart = 0.17
const bridgeFall = createKeyframeTrack([
  { at: fallStart, value: 0, ease: part => part * part },
  { at: 1, value: 8 * (1 - fallStart) ** 2 },
])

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
  const scene = [...scenery, ...spans, jacket, hood]
  const wonScene = [...scene, beacon]
  const controls = [dial, beacon]
  const playingScene = [...scene, ...controls]
  const lostScene = [...scene, warning]

  let phase: GameSnapshot['phase'] = 'playing'
  let score = 0
  let checkpoint = 0
  let cancelWalk: (() => void) | undefined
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
    cancelWalk?.()
    cancelWalk = undefined
    fallingWarning = false
    score = checkpoint
    angles[0] = spans[0].rotation[1] = checkpoint === 0 ? quarterTurn : 0
    angles[1] = spans[1].rotation[1] = 0
    const [x, z] = stations[checkpoint]
    walker(x, z, 0)
    cues()
    dirty = true
  }

  function startWalk() {
    const connected = angles[score] === score * quarterTurn
    const [x, z] = stations[score]
    const [nextX, nextZ] = stations[score + 1]
    if (!connected) {
      warning.position[0] = x
      warning.position[2] = z
    }
    cancelWalk = animateProgress(context, 0.75, (t) => {
      if (t === 0) {
        return
      }
      const travel = connected ? t : Math.min(t, 0.30)
      const drop = connected ? 0 : bridgeFall(t)
      walker(x + (nextX - x) * travel, z + (nextZ - z) * travel, -drop)
      dirty = true
    }, {
      maxStep: 0.05,
      cues: connected ? undefined : fallCues,
      onComplete() {
        cancelWalk = undefined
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
      },
    })
  }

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
    input(kind, x, y) {
      if (kind !== 'start') {
        return
      }
      if (phase !== 'playing') {
        restart()
        return
      }
      if (cancelWalk) {
        return
      }
      let target = world.renderer.pickBox(x, y, controls, world.camera)
      if (!target) {
        // 小机关仍保留逻辑像素的触控容错，不要求一定点到网格。
        const turn = world.distanceTo(dial.position, x, y)
        const walk = world.distanceTo(beacon.position, x, y)
        target = turn <= 48 && turn < walk ? dial : walk <= 50 ? beacon : undefined
      }
      if (target === dial) {
        angles[score] = quarterTurn - angles[score]
        dirty = true
      }
      else if (target === beacon) {
        startWalk()
      }
    },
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
    dispose: world.renderer.dispose,
  }
}
