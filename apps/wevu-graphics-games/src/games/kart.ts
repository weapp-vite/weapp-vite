import type { Mesh3D } from '@wevu/pixijs/3d'
import type { MiniGameContext, MiniGameGamepad } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createFixedStep, getViewportContent } from '@wevu/pixijs/game'
import { createWorld } from './world'

const finish = 96
const simulationRate = 60
const speed = 12
const laneWidth = 2.25
const tiltEnter = 0.26
const tiltNeutral = 0.14
const stickThreshold = 0.35
const barriers = [[18, 0], [39, -1], [59, 1], [80, 0], [80, -1]] as const
const center = (distance: number) => 3.8 * Math.sin(distance * 0.078) + 1.55 * Math.sin(distance * 0.163)

function gamepadDirection(pad: MiniGameGamepad, standardButtons: boolean): number | undefined {
  if (standardButtons) {
    if (pad.buttons[12]?.pressed) {
      return 0
    }
    const left = pad.buttons[14]?.pressed
    const right = pad.buttons[15]?.pressed
    if (left || right) {
      return left && right ? undefined : left ? -1 : 1
    }
  }
  const stick = pad.axes[0] ?? 0
  return stick < -stickThreshold ? -1 : stick > stickThreshold ? 1 : undefined
}

function roadGeometry() {
  const vertices: number[] = []
  function strip(near: number, far: number, left: number, right: number, y: number, color: number) {
    const a = center(near)
    const b = center(far)
    const r = (color >> 16) / 255
    const g = ((color >> 8) & 255) / 255
    const blue = (color & 255) / 255
    vertices.push(a + left, y, -near, r, g, blue, a + right, y, -near, r, g, blue, b + right, y, -far, r, g, blue, a + left, y, -near, r, g, blue, b + right, y, -far, r, g, blue, b + left, y, -far, r, g, blue)
  }
  for (let near = -12; near < finish + 20; near += 2) {
    const far = near + 2
    const curb = near % 4 === 0 ? 0xFFDCA5 : 0xD96D51
    strip(near, far, -3.45, 3.45, 0, 0x26354A)
    strip(near, far, -3.73, -3.45, 0, curb)
    strip(near, far, 3.45, 3.73, 0, curb)
    if (near % 4 === 0) {
      strip(near, far, -1.19, -1.06, 0.01, 0x95AFBA)
      strip(near, far, 1.06, 1.19, 0.01, 0x95AFBA)
    }
  }
  strip(-1.6, -1.1, -3.45, 3.45, 0.015, 0x77D2C5)
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 10; col++) {
      strip(finish - 0.7 + row * 0.7, finish + row * 0.7, -3.45 + col * 0.69, -3.45 + (col + 1) * 0.69, 0.02, (row + col) % 2 === 0 ? 0xFFEDC0 : 0x132031)
    }
  }
  return new Float32Array(vertices)
}

export function createGame(canvas: CanvasTarget, { getGamepads }: MiniGameContext): Game {
  let dirty = true
  const world = createWorld(canvas, [0, 0, -10], [0, 7, 24.5], {
    contextRecovery: { onRestored() { dirty = true } },
  })
  const { box, renderer } = world
  const scenery = [
    box(0x315E58, [44, 0.2, 144], [0, -0.16, -52]),
    renderer.createMesh(roadGeometry()),
    box(0xFAB866, [7.9, 0.36, 0.55], [center(finish), 2.6, -finish]),
  ]
  for (const side of [-1, 1]) {
    scenery.push(box(0xF4A25D, [0.34, 2.65, 0.46], [center(finish) + side * 3.75, 1.32, -finish]))
    for (let mark = 7; mark <= finish; mark += 11) {
      const x = center(mark) + side * (4.6 + (mark % 3) * 0.7)
      scenery.push(box(0x4C877A, [1.05, 1.25, 1.1], [x, 0.56, -mark], side * 0.25))
    }
  }
  for (const [distance, lane] of barriers) {
    const x = center(distance) + lane * laneWidth
    scenery.push(
      box(0xE57942, [1.52, 0.87, 1.15], [x, 0.435, -distance]),
      box(0xFFD477, [1.37, 0.17, 1.19], [x, 0.56, -distance]),
    )
  }
  const kartMeshes = [
    box(0x38D8CA, [1.15, 0.31, 1.75], [0, 0.37, 0]),
    box(0x294A63, [0.68, 0.3, 0.93], [0, 0.65, 0.09]),
    box(0xFFE4A6, [0.48, 0.22, 0.37], [0, 0.8, 0.21]),
    box(0x9CF6DF, [1.02, 0.15, 0.28], [0, 0.47, -0.8]),
  ]
  for (const x of [-0.57, 0.57]) {
    for (const z of [-0.55, 0.55]) {
      kartMeshes.push(box(0x16263B, [0.33, 0.42, 0.47], [x, 0.23, z]))
    }
  }
  const kart = kartMeshes.map(mesh => ({ mesh, x: mesh.position[0], z: mesh.position[2] }))
  const controlMeshes = []
  const controlPads: { pad: Mesh3D, lane: number }[] = []
  for (const lane of [-1, 0, 1]) {
    const heading = -lane * Math.PI / 2
    const middle = lane * laneWidth
    const pad = box(0x385879, [1.58, 0.1, 1.25], [middle, 0.07, 0])
    controlMeshes.push(pad)
    controlPads.push({ pad, lane })
    for (const side of [-1, 1]) {
      const x = side * 0.19
      const z = -0.05
      controlMeshes.push(box(0xFFE6B4, [0.6, 0.06, 0.14], [middle + x * Math.cos(heading) + z * Math.sin(heading), 0.18, -x * Math.sin(heading) + z * Math.cos(heading)], heading - side * Math.PI / 4))
    }
  }
  const padAnchor = ({ pad }: (typeof controlPads)[number]) => pad.position
  const padPicking = { camera: world.camera }
  const controls = controlMeshes.map(mesh => ({ mesh, x: mesh.position[0], z: mesh.position[2] }))
  const selected = box(0x458C75, [1.58, 0.11, 1.25], [0, 0.085, 0])
  const warning = [-Math.PI / 4, Math.PI / 4].map(angle => box(0xFF734F, [1.45, 0.16, 0.23], [0, 0.26, 0], angle))
  const scene = [...scenery, ...kart.map(({ mesh }) => mesh)]
  const raceScene = [...scene, ...controls.map(({ mesh }) => mesh), selected]
  const crashScene = [...scene, ...warning]

  let phase: GameSnapshot['phase'] = 'ready'
  let ticks = 0
  let distance = 0
  let lateral = 0
  let previousDistance = 0
  let previousLateral = 0
  let drawnDistance = 0
  let drawnLateral = 0
  let lane = 0
  const controlArea = { x: 0, y: 0, width: 0, height: 0 }
  let touchControl: 'none' | 'steering' | 'restart' = 'none'
  const steeringKeys = new Set<string>()
  let restartKeyHeld = false
  let tiltLane = 0
  let gamepadIndex: MiniGameGamepad['index'] | undefined
  let gamepadId: string | undefined
  let gamepadLane: number | undefined
  let gamepadConfirm = false
  let gamepadSteering = false
  let rebaseGamepad = false

  const hasManualControl = () => touchControl !== 'none' || steeringKeys.size > 0 || restartKeyHeld

  const simulation = createFixedStep((seconds) => {
    if (phase !== 'playing') {
      return
    }
    previousDistance = distance
    previousLateral = lateral
    distance = Math.min(finish, ++ticks * speed / simulationRate)
    const drift = lane * laneWidth - lateral
    lateral += Math.sign(drift) * Math.min(Math.abs(drift), seconds * 8.5)
    for (const [at, side] of barriers) {
      if (Math.abs(distance - at) < 1.22 && Math.abs(lateral - side * laneWidth) < 1.26) {
        phase = 'lost'
        dirty = true
        return
      }
    }
    if (distance === finish) {
      phase = 'won'
      dirty = true
    }
  }, { step: 1 / simulationRate })

  function restart() {
    phase = 'ready'
    ticks = distance = lateral = lane = tiltLane = 0
    previousDistance = previousLateral = 0
    simulation.reset()
    gamepadSteering = false
    dirty = true
  }

  function steerTo(nextLane: number) {
    lane = nextLane
    phase = 'playing'
    dirty = true
  }

  function pollGamepad() {
    const pad = getGamepads().find(candidate => candidate?.connected)
    if (!pad) {
      gamepadIndex = gamepadLane = undefined
      gamepadId = undefined
      gamepadConfirm = false
      gamepadSteering = false
      return
    }
    const standardButtons = pad.mapping === undefined || pad.mapping === 'standard'
    const nextLane = gamepadDirection(pad, standardButtons)
    const confirm = standardButtons && pad.buttons[0]?.pressed === true
    const samePad = gamepadIndex === pad.index && gamepadId === pad.id
    const canAct = samePad && !rebaseGamepad && !hasManualControl()
    const steer = nextLane !== undefined && nextLane !== gamepadLane
    const confirmPressed = confirm && !gamepadConfirm
    gamepadIndex = pad.index
    gamepadId = pad.id
    gamepadLane = nextLane
    gamepadConfirm = confirm
    rebaseGamepad = false
    if (!canAct || nextLane === undefined) {
      gamepadSteering = false
    }
    if (!canAct) {
      return
    }
    if (phase === 'lost' || phase === 'won') {
      if (confirmPressed) {
        restart()
      }
      return
    }
    if (steer) {
      gamepadSteering = true
      steerTo(nextLane)
    }
    else if (phase === 'ready' && confirmPressed) {
      steerTo(0)
    }
  }

  return {
    resize(viewport) {
      getViewportContent(viewport, controlArea)
      world.resize(viewport)
      dirty = true
    },
    enter() {
      // 首次连接或回到前台时，把已按下的键作为基准，不自动开赛。
      gamepadIndex = gamepadLane = undefined
      gamepadSteering = false
    },
    input(kind, x, y, _id, touch) {
      if (kind === 'end' || kind === 'cancel') {
        if (touchControl !== 'none') {
          dirty ||= touchControl === 'steering'
          touchControl = 'none'
          if (!hasManualControl()) {
            rebaseGamepad = true
          }
        }
        return
      }
      if (kind === 'move'
        ? touchControl !== 'steering'
        : !(x >= controlArea.x && x < controlArea.x + controlArea.width
          && y >= controlArea.y + 56 && y < controlArea.y + controlArea.height)) {
        return
      }
      if (phase === 'lost' || phase === 'won') {
        if (kind === 'start') {
          touchControl = 'restart'
          restart()
        }
        return
      }
      touchControl = 'steering'
      gamepadSteering = false
      const control = renderer.pickProjected(x, touch?.startY ?? y, controlPads, padAnchor, padPicking)
      steerTo(control?.lane ?? lane)
    },
    keyInput(kind, { code, key, repeat }) {
      const id = code || key
      if (kind !== 'down') {
        const steeringReleased = steeringKeys.delete(id)
        const restartReleased = id === 'Enter' && restartKeyHeld
        if (restartReleased) {
          restartKeyHeld = false
        }
        if (steeringReleased && steeringKeys.size === 0) {
          dirty = true
        }
        if ((steeringReleased || restartReleased) && !hasManualControl()) {
          rebaseGamepad = true
        }
        return
      }
      if (repeat) {
        return
      }
      if (phase === 'lost' || phase === 'won') {
        if (id === 'Enter') {
          restartKeyHeld = true
          restart()
        }
        return
      }
      const nextLane = id === 'ArrowLeft' || id === 'KeyA'
        ? -1
        : id === 'ArrowUp' || id === 'KeyW'
          ? 0
          : id === 'ArrowRight' || id === 'KeyD' ? 1 : undefined
      if (nextLane !== undefined) {
        steeringKeys.add(id)
        gamepadSteering = false
        steerTo(nextLane)
      }
    },
    accelerometer: {
      interval: 'game',
      onSample({ x, y, z }) {
        if (phase !== 'playing') {
          return
        }
        // 倾斜看横向分量的比例，不依赖宿主用 g 还是 m/s²。
        const lateralTilt = x === 0 ? 0 : x / Math.hypot(x, y, z)
        const nextLane = lateralTilt < -tiltEnter ? -1 : lateralTilt > tiltEnter ? 1 : Math.abs(lateralTilt) < tiltNeutral ? 0 : tiltLane
        if (nextLane !== tiltLane) {
          tiltLane = nextLane
          if (!hasManualControl() && !gamepadSteering) {
            steerTo(nextLane)
          }
        }
      },
    },
    frame(seconds) {
      pollGamepad()
      const alpha = phase === 'playing' ? simulation.advance(seconds) : 0
      // 物理和计分仍读取固定步状态；镜头、触控区和车身共享同一份绘制位置。
      const moving = phase === 'playing'
      const visualDistance = moving ? previousDistance + (distance - previousDistance) * alpha : distance
      const visualLateral = moving ? previousLateral + (lateral - previousLateral) * alpha : lateral
      const poseChanged = visualDistance !== drawnDistance || visualLateral !== drawnLateral
      if (!dirty && !poseChanged && seconds !== 0 && !renderer.needsContextRecovery) {
        return
      }
      if (dirty || poseChanged) {
        drawnDistance = visualDistance
        drawnLateral = visualLateral
        const x = center(visualDistance)
        const heading = phase === 'lost' ? 0.58 : -Math.atan2(center(visualDistance + 0.4) - x, 0.4) - (lane * laneWidth - visualLateral) * 0.11
        const sin = Math.sin(heading)
        const cos = Math.cos(heading)
        for (const part of kart) {
          part.mesh.position[0] = x + visualLateral + part.x * cos + part.z * sin
          part.mesh.position[2] = -visualDistance - part.x * sin + part.z * cos
          part.mesh.rotation[1] = heading
        }
        for (const control of controls) {
          control.mesh.position[0] = x + control.x
          control.mesh.position[2] = 5.3 - visualDistance + control.z
        }
        selected.position[0] = x + lane * laneWidth
        selected.position[1] = touchControl === 'steering' || steeringKeys.size > 0 ? 0.2 : 0.085
        selected.position[2] = 5.3 - visualDistance
        for (const mark of warning) {
          mark.position[0] = x
          mark.position[2] = 5.3 - visualDistance
        }
        world.aim(x, 0, -10 - visualDistance)
      }
      renderer.render(phase === 'lost' ? crashScene : phase === 'won' ? scene : raceScene, world.camera)
      dirty = false
    },
    snapshot: () => ({ phase, score: Math.floor(distance * 100 / finish) }),
    dispose: renderer.dispose,
  }
}
