import type { Renderer3D } from '@wevu/pixijs/3d'
import { createKeyframeTrack } from '@wevu/pixijs'

export const slashDuration = 1.45
const strike = 0.18
export const slashStill = 0.31
const center = 1.55
const turn = Math.PI * 2

function step(from: number, to: number, progress: number) {
  return Math.max(0, Math.min(1, (progress - from) / (to - from)))
}

function easeOut(t: number) {
  return 1 - (1 - t) ** 3
}

const bladeSwing = createKeyframeTrack([
  { at: strike, value: 0, ease: easeOut },
  { at: 0.42, value: 1 },
])
const bladeTrail = createKeyframeTrack([
  { at: strike, value: 0 },
  { at: 0.27, value: 1 },
  { at: 0.38, value: 1 },
  { at: 0.81, value: 0 },
])
const waveOpacity = createKeyframeTrack([
  { at: strike, value: 0 },
  { at: 0.26, value: 0.84 },
  { at: 0.3, value: 0.84 },
  { at: 0.87, value: 0 },
])

function vertex(vertices: number[], x: number, y: number, z: number, color: number) {
  vertices.push(x, y, z, (color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255)
}

/** 有厚度的弧形刀光，刃口沿深度轴扭转而不是始终朝向屏幕。 */
function crescent(width: number, edge: number, flank: number) {
  const vertices: number[] = []
  const slices = 42
  function point(slice: number, side: number) {
    const t = slice / slices
    const angle = (-0.83 + 1.35 * t) * Math.PI
    const taper = Math.sin(Math.PI * t) ** 0.8
    const radius = 1.8 + side * width * taper
    vertex(vertices, 1.26 * Math.cos(angle) * radius, 0.78 * Math.sin(angle) * radius, (0.64 * Math.cos(angle + 0.62) + Math.abs(side) * 0.15) * taper, side === 0 ? edge : flank)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < slices; i++) {
      point(i, 0)
      point(i, side)
      point(i + 1, 0)
      point(i, side)
      point(i + 1, side)
      point(i + 1, 0)
    }
  }
  return new Float32Array(vertices)
}

function ring(width: number, color: number, segments = 1) {
  const vertices: number[] = []
  const slices = 72
  function point(slice: number, radius: number) {
    const angle = slice / slices * turn
    vertex(vertices, radius * Math.cos(angle), 0, radius * Math.sin(angle), color)
  }
  for (let i = 0; i < slices; i++) {
    if (segments > 1 && i % (slices / segments) >= 4) {
      continue
    }
    point(i, 1)
    point(i, 1 - width)
    point(i + 1, 1)
    point(i + 1, 1)
    point(i, 1 - width)
    point(i + 1, 1 - width)
  }
  return new Float32Array(vertices)
}

function crystal(edge: number, dark: number) {
  const vertices: number[] = []
  for (let i = 0; i < 4; i++) {
    const x = 0.49 * Math.cos(i * Math.PI / 2)
    const z = 0.49 * Math.sin(i * Math.PI / 2)
    const nextX = -z
    const nextZ = x
    vertex(vertices, 0, 0.83, 0, edge)
    vertex(vertices, x, 0, z, i < 2 ? edge : dark)
    vertex(vertices, nextX, 0, nextZ, dark)
    vertex(vertices, 0, -0.83, 0, dark)
    vertex(vertices, nextX, 0, nextZ, edge)
    vertex(vertices, x, 0, z, dark)
  }
  return new Float32Array(vertices)
}

/** 同一进度控制蓄力、斩击、震波和余烬；重播不累积变换或创建网格。 */
export function createSlashEffect(renderer: Renderer3D) {
  const core = renderer.createMesh(crystal(0xE6F9FF, 0x424EC7))
  const sigil = renderer.createMesh(ring(0.018, 0x6378DA))
  const ticks = renderer.createMesh(ring(0.09, 0x5079C5, 12))
  sigil.scale[0] = sigil.scale[2] = 1.17
  ticks.scale[0] = ticks.scale[2] = 1.56
  ticks.position[1] = 0.01
  const crest = renderer.createMesh(crescent(0.22, 0xF4FBFF, 0x63B9FF))
  const echo = renderer.createMesh(crescent(0.29, 0xD1A4FF, 0x5937B7))
  crest.position[1] = echo.position[1] = center
  const wave = renderer.createMesh(ring(0.037, 0x94D8FF))
  wave.position[1] = 0.06
  const shardColors = [crystal(0xD3F8FF, 0x4786D8), crystal(0xE2B5FF, 0x713DD6), crystal(0xFFECCA, 0xFC845B)]
  const fragments = Array.from({ length: 40 }, (_, i) => {
    const angle = i * 2.399963
    const seed = ((i * 71 + 37) % 101) / 101
    const mesh = renderer.createMesh(shardColors[i % shardColors.length]!)
    return { mesh, seed, dx: Math.cos(angle), dz: Math.sin(angle), dy: 2 * seed - 0.72 }
  })
  const meshes = [sigil, ticks, core, echo, crest, wave, ...fragments.map(fragment => fragment.mesh)]

  function paint(progress: number) {
    const charge = step(0, strike, progress)
    const recoil = easeOut(step(strike, 0.56, progress))
    const hold = charge * (1 - recoil)
    const swing = bladeSwing(progress)
    const trail = bladeTrail(progress)
    const ripple = easeOut(step(strike, 0.85, progress))

    core.position[1] = center - 0.33 * hold
    core.scale[0] = core.scale[2] = 1 + 0.32 * hold
    core.scale[1] = 1 - 0.34 * hold
    core.rotation[1] = 0.56 + 1.35 * hold + swing * turn
    core.rotation[2] = -0.28 + 0.55 * hold - 0.36 * Math.sin(recoil * Math.PI * 2) * (1 - recoil)
    ticks.rotation[1] = -0.68 * hold

    crest.rotation[0] = -0.36 + 0.68 * swing
    crest.rotation[1] = 0.42 - 0.76 * swing
    crest.rotation[2] = -1.65 + 1.8 * swing
    crest.scale[0] = crest.scale[1] = 0.68 + 0.53 * swing
    crest.alpha = trail
    echo.rotation[0] = crest.rotation[0] + 0.31
    echo.rotation[1] = crest.rotation[1] - 0.18
    echo.rotation[2] = crest.rotation[2] - 0.44
    echo.scale[0] = echo.scale[1] = 0.76 + 0.49 * swing
    echo.alpha = trail * 0.62
    wave.scale[0] = wave.scale[2] = 0.32 + 2.55 * ripple
    wave.alpha = waveOpacity(progress)

    for (const { mesh, seed, dx, dz, dy } of fragments) {
      const onset = strike + 0.05 * seed
      const age = step(onset, 0.87 + seed * 0.12, progress)
      mesh.alpha = step(onset, onset + 0.08, progress) * (1 - age ** 1.4)
      if (!mesh.alpha) {
        continue
      }
      const distance = 0.26 + (1.15 + 1.3 * seed) * easeOut(age)
      mesh.position[0] = distance * dx
      mesh.position[1] = Math.max(0.06, center + 0.25 * dy + 1.6 * dy * age - age * age)
      mesh.position[2] = distance * dz
      const size = (0.057 + 0.13 * seed) * (1 - age * 0.7)
      mesh.scale[0] = mesh.scale[2] = size
      mesh.scale[1] = size * (1.5 + seed * 1.1)
      mesh.rotation[0] = seed + 4 * age
      mesh.rotation[1] = seed * turn + 5 * age
      mesh.rotation[2] = -dx + 3 * age
    }
  }

  return { meshes, paint }
}
