import type { Container2D, Rect2D } from '@wevu/pixijs/2d'
import type { Battle, Tank } from './battle'
import type { Block } from './blocks'
import { project } from './blocks'

const rock = 0xBA5340
const clay = 0xE47846
const sun = 0xFFAB61
const ink = 0x302939
const ivory = 0xFFF1C2
const sides = [-1, 1]

function canyon(box: Block) {
  for (let i = -4; i <= 4; i++) {
    const height = 0.5 + (i * i % 5) * 0.24
    box(rock, i * 1.6, 0, -10.4, 1.58, height, 1.6)
    box(clay, i * 1.6, height, -10.4, 1.55, 0.17, 1.5)
  }
  for (const side of sides) {
    for (let i = 0; i < 9; i++) {
      const z = -8.5 + i * 1.65
      const x = side * (5.47 + 0.24 * Math.sin(i * 7 + side))
      const h = 0.48 + 0.22 * ((i + side + 2) % 4)
      box(rock, x, 0, z, 1.8, h, 1.64)
      box(i % 3 ? clay : sun, x, h, z, 1.74, 0.16, 1.59)
      if ((i + side) % 3 === 0) {
        box(sun, x, h + 0.16, z, 1.32, 0.52, 1.1, 0.15)
      }
    }
    for (const z of [-7 + side, -2.4 - side, 2 + side]) {
      const x = side * 4.61
      box(0x267263, x, 0, z, 0.27, 1.32, 0.26)
      box(0x54AE72, x, 1.32, z, 0.26, 0.4, 0.25)
      box(0x3E9C69, x - side * 0.23, 0.8, z, 0.38, 0.18, 0.2)
      box(0x65C476, x - side * 0.35, 0.88, z, 0.18, 0.38, 0.19)
      box(0xFF5260, x, 1.72, z, 0.14, 0.13, 0.12)
    }
  }
}

function vehicle(box: Block, unit: Tank, ally: boolean) {
  const { x, z, aim, heading } = unit
  const flash = unit.hit > 0 && Math.floor(unit.hit * 12) % 2 === 1
  const paint = flash ? ivory : ally ? 0x21E6C8 : 0xFF454F
  const bevel = ally ? 0x087B91 : 0xA92A51
  const s = Math.sin(heading)
  const c = Math.cos(heading)
  for (const side of sides) {
    const tx = x + side * 0.49 * c
    const tz = z - side * 0.49 * s
    box(ink, tx, 0.03, tz, 0.33, 0.35, 1.32, heading)
    for (let i = -2; i <= 2; i++) {
      box(0x5B5361, tx + i * 0.255 * s, 0.38, tz + i * 0.255 * c, 0.31, 0.045, 0.14, heading)
    }
  }
  box(bevel, x, 0.14, z, 0.86, 0.31, 1.3, heading)
  box(paint, x, 0.45, z, 0.98, 0.16, 1.13, heading)
  box(ink, x, 0.61, z, 0.72, 0.1, 0.73, aim)
  const reach = 1.08 - Math.max(0, unit.recoil) * 1.65
  const ux = -Math.sin(aim)
  const uz = -Math.cos(aim)
  box(ink, x + ux * reach / 2, 0.76, z + uz * reach / 2, 0.23, 0.2, reach, aim)
  box(ally ? 0xFFCB46 : ivory, x + ux * reach, 0.725, z + uz * reach, 0.29, 0.27, 0.25, aim)
  box(paint, x, 0.71, z, 0.71, 0.32, 0.68, aim)
  box(bevel, x, 1.03, z, 0.4, 0.055, 0.42, aim + Math.PI / 4)
  box(ivory, x, 1.085, z, 0.14, 0.035, 0.29, aim)
  if (unit.recoil > 0.065) {
    const size = 0.12 + 2 * unit.recoil
    box(0xFFF79D, x + ux * 1.28, 0.72, z + uz * 1.28, size, size, size, aim + 0.65)
  }
}

function crate(box: Block, x: number, z: number, hp: number) {
  const h = hp === 2 ? 0.88 : 0.49
  box(0x8E4539, x, 0, z, 1.08, h, 1.08)
  box(hp === 2 ? 0xE8994B : 0xC66D3B, x, h, z, 0.97, 0.035, 0.97)
  for (const side of sides) {
    box(0xFFC369, x + side * 0.47, 0, z, 0.095, h + 0.08, 1.1)
    box(0xFFC369, x, h + 0.035, z + side * 0.47, 0.88, 0.045, 0.09)
  }
  box(0xFFCE7B, x, h + 0.035, z, 1.11, 0.055, 0.13, Math.PI / 4)
}

function drawModels(battle: Battle, box: Block, objects: (Tank | Battle['crates'][number])[]) {
  canyon(box)
  for (const unit of objects) {
    if ('heading' in unit) {
      vehicle(box, unit, unit === battle.player)
    }
    else {
      crate(box, unit.x, unit.z, unit.hp)
    }
  }
  for (const shot of battle.shots) {
    const yaw = Math.atan2(shot.dx, shot.dz)
    const length = shot.friendly ? 0.6 : 0.4
    box(shot.friendly ? 0x0B928D : 0xCB2639, shot.x, 0.62, shot.z, 0.28, 0.26, length, yaw)
    box(shot.friendly ? 0xBAFFF6 : 0xFFF397, shot.x, 0.88, shot.z, 0.16, 0.06, length * 0.7, yaw)
  }
  for (const burst of battle.bursts) {
    const t = burst.age / 0.46
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4
      const r = burst.size * t * (1 + i % 3 * 0.37)
      const size = burst.size * 0.32 * (1 - t)
      box(i % 3 === 0 ? ink : i % 2 ? 0xFF6724 : 0xFFF398, burst.x + Math.cos(angle) * r, 0.35 + (3 + i % 4) * t * (1 - t), burst.z + Math.sin(angle) * r, size, size, size, angle + t * 5)
    }
  }
}

export function createArena(layer: Container2D) {
  layer.rect({ width: 360, height: 525, color: '#c56343' })
  const far = project(-4.8, -10)
  const near = project(-4.8, 6.1)
  layer.polygon([far.x, far.y, 360 - far.x, far.y, 360 - near.x, near.y, near.x, near.y], { color: '#f5b96d' })
  for (let i = 0; i < 87; i++) {
    const p = project((i * 7.13 % 8.4) - 4.2, (i * 3.79 % 14.7) - 9.3)
    layer.rect({ x: p.x, y: p.y, width: (2 + i % 8) * p.scale / 30, height: 2, color: i % 3 ? '#eaa45c' : '#ffd48a' })
  }
  // 路肩与断续的白线沿透视方向收束。
  for (const side of sides) {
    for (let i = 0; i < 15; i++) {
      const p = project(side * 4.12, i - 9)
      layer.rect({ x: p.x - 1.5, y: p.y, width: 3, height: p.scale * 0.44, color: '#ffdc93' })
    }
  }
  const shade = layer.group()
  const shadows: Rect2D[] = []
  const objects: (Tank | Battle['crates'][number])[] = []
  return (battle: Battle, box: Block) => {
    objects.length = 0
    objects.push(...battle.crates, ...battle.enemies, battle.player)
    objects.sort((a, b) => a.z - b.z)
    for (const [i, unit] of objects.entries()) {
      const p = project(unit.x, unit.z)
      const shadow = shadows[i] ??= shade.rect({ width: 1, height: 1, color: '#c8804c' })
      shadow.visible = true
      shadow.x = p.x - p.scale * 0.52
      shadow.y = p.y - p.scale * 0.3
      shadow.width = p.scale * 1.28
      shadow.height = p.scale * 1.02
    }
    for (let i = objects.length; i < shadows.length; i++) {
      shadows[i].visible = false
    }
    drawModels(battle, box, objects)
  }
}
