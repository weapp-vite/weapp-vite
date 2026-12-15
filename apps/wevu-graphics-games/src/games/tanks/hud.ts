import type { Container2D, Rect2D } from '@wevu/pixijs/2d'
import type { Battle } from './battle'
import { armor, waves } from './battle'
import { project } from './blocks'

const shell = '#232137'
const recess = '#151527'
const rim = '#56516a'
const white = '#fff6dc'
const mint = '#54f6d5'
const gold = '#ffcd55'
export const portrait = { x: 0, y: 0, width: 360, height: 640, stickX: 72, fireX: 288, controlY: 565, pauseX: 330, pauseY: 30 }
export const landscape = { x: -150, y: 52, width: 660, height: 440, stickX: -75, fireX: 435, controlY: 350, pauseX: 435, pauseY: 124 }
export const confirmY = 375

function disk(layer: Container2D, x: number, y: number, radius: number, color: string) {
  return layer.rect({ x: x - radius, y: y - radius, width: radius * 2, height: radius * 2, cornerRadius: radius, color })
}

function label(layer: Container2D, text: string, x: number, y: number, size: number, color = white) {
  return layer.text(text, { x, y, font: `bold ${size}px sans-serif`, color, align: 'center', baseline: 'middle' })
}

function createControls(layer: Container2D, layout: typeof portrait) {
  const { stickX, fireX, controlY } = layout
  if (layout === landscape) {
    label(layer, '拖动移动', stickX, 438, 17)
    label(layer, '长按连射', fireX, 438, 17)
  }
  else {
    layer.polygon([0, 482, 98, 482, 122, 500, 238, 500, 262, 482, 360, 482, 360, 640, 0, 640], { color: recess })
    layer.polygon([0, 487, 96, 487, 120, 505, 240, 505, 264, 487, 360, 487, 360, 640, 0, 640], { color: shell })
    label(layer, '赤沙突围', 180, 542, 19, gold)
    label(layer, '拖动移动', 180, 570, 13)
    label(layer, '长按连射', 180, 590, 13)
  }
  for (const x of [stickX, fireX]) {
    disk(layer, x, controlY, 57, rim)
    disk(layer, x, controlY + 1, 55, recess)
  }
  disk(layer, stickX, controlY, 47, '#38354f')
  for (let i = 0; i < 4; i++) {
    layer.polygon([-7, -34, 0, -43, 7, -34], { color: '#aba5c6', x: stickX, y: controlY, rotation: i * Math.PI / 2 })
  }
  const stick = layer.group()
  disk(stick, 0, 4, 28, recess)
  disk(stick, 0, 0, 27, '#078e93')
  disk(stick, 0, -4, 25, mint)
  disk(stick, 0, -4, 20, '#24c2b6')
  disk(layer, fireX, controlY + 4, 46, '#b8482e')
  const fire = layer.group({ x: fireX })
  const ring = disk(fire, 0, 0, 45, gold)
  disk(fire, 0, 0, 38, '#ff8335')
  disk(fire, 0, 0, 19, white)
  disk(fire, 0, 0, 15, '#ff8335')
  disk(fire, 0, 0, 5, white)
  for (const sign of [-1, 1]) {
    fire.rect({ x: -2, y: sign * 20 - 6, width: 4, height: 12, color: white })
    fire.rect({ x: sign * 20 - 6, y: -2, width: 12, height: 4, color: white })
  }
  return (dx: number, dz: number, firing: boolean) => {
    const length = Math.hypot(dx, dz) || 1
    stick.x = stickX + dx * 22 / length
    stick.y = controlY + dz * 22 / length
    fire.y = controlY + (firing ? 3 : -4)
    ring.color = firing ? '#ffa83a' : gold
  }
}

export function createHud(layer: Container2D, layout: typeof portrait) {
  const { stickX, fireX, pauseX, pauseY } = layout
  const wide = layout === landscape
  const markers = layer.group()
  const health: { group: Container2D, bar: Rect2D }[] = []
  const player = layer.group()
  player.polygon([-10, 23, 0, 31, 10, 23], { color: recess })
  player.polygon([-7, 24, 0, 29, 7, 24], { color: mint })
  const banner = layer.group()
  banner.rect({ x: 105, y: 178, width: 150, height: 36, color: shell })
  const nextWave = label(banner, '', 180, 196, 17, gold)
  if (wide) {
    label(layer, '赤沙突围', fireX, 194, 22, gold)
  }
  else {
    layer.rect({ width: 360, height: 60, color: shell })
    layer.rect({ y: 58, width: 360, height: 4, color: recess })
    layer.polygon([120, 0, 214, 0, 214, 49, 199, 69, 135, 69, 120, 49], { color: recess })
  }
  label(layer, 'WAVE', wide ? stickX : 167, wide ? 166 : 15, wide ? 16 : 12, '#dbd7ed')
  const wave = label(layer, '', wide ? stickX : 167, wide ? 192 : 42, wide ? 22 : 18, gold)
  const shield = layer.group(wide ? { x: stickX - 62, y: 80 } : {})
  shield.polygon([14, 22, 25, 18, 36, 22, 34, 35, 25, 42, 16, 35], { color: mint })
  shield.polygon([18, 25, 25, 22, 32, 25, 31, 33, 25, 38, 19, 33], { color: shell })
  const cells = Array.from({ length: armor }, (_, i) => shield.polygon([4, 21, 15, 21, 11, 39, 0, 39], { color: mint, x: 40 + i * 14 }))
  label(layer, 'SCORE', wide ? stickX : 257, wide ? 231 : 17, wide ? 16 : 12, '#dbd7ed')
  const score = label(layer, '', wide ? stickX : 257, wide ? 258 : 39, wide ? 24 : 21)
  disk(layer, pauseX, pauseY + 2, 19, recess)
  disk(layer, pauseX, pauseY, 18, rim)
  layer.rect({ x: pauseX - 6, y: pauseY - 7, width: 4, height: 14, color: white })
  layer.rect({ x: pauseX + 2, y: pauseY - 7, width: 4, height: 14, color: white })
  const controls = createControls(layer, layout)
  const progress = wide ? [] : Array.from({ length: waves }, (_, i) => layer.rect({ x: 157 + i * 17, y: 613, width: 13, height: 4, color: rim }))
  const dialog = layer.group()
  dialog.rect({ x: layout.x, y: layout.y, width: layout.width, height: layout.height, color: recess, alpha: 0.46 })
  dialog.polygon([60, 218, 300, 218, 316, 234, 316, 399, 300, 415, 60, 415, 44, 399, 44, 234], { color: shell })
  const stripe = dialog.rect({ x: 108, y: 218, width: 144, height: 5, color: gold })
  const title = label(dialog, '', 180, 268, 30)
  const summary = label(dialog, '', 180, 313, 17)
  dialog.rect({ x: 93, y: confirmY - 22, width: 174, height: 44, color: mint })
  const action = label(dialog, '', 180, confirmY, 18, shell)

  return (battle: Battle, dx: number, dz: number, firing: boolean, paused: boolean) => {
    for (const [i, enemy] of battle.enemies.entries()) {
      if (!health[i]) {
        const group = markers.group()
        group.rect({ width: 26, height: 5, color: recess })
        health.push({ group, bar: group.rect({ x: 1, y: 1, width: 24, height: 3, color: '#ff5351' }) })
      }
      const { group, bar } = health[i]
      const point = project(enemy.x, enemy.z, 1.45)
      group.visible = true
      group.x = point.x - 13
      group.y = Math.max(73, point.y - 13)
      bar.width = 24 * enemy.hp / (battle.wave === waves ? 3 : 2)
    }
    for (let i = battle.enemies.length; i < health.length; i++) {
      health[i].group.visible = false
    }
    player.visible = battle.phase === 'ready'
    if (player.visible) {
      const p = project(battle.player.x, battle.player.z)
      player.x = p.x
      player.y = p.y
    }
    banner.visible = battle.intermission > 0
    if (banner.visible) {
      nextWave.text = `第 ${battle.wave + 1} 波来袭`
    }
    wave.text = `0${battle.wave} / 0${waves}`
    score.text = String(battle.score).padStart(4, '0')
    const color = battle.player.hp <= 2 ? '#ff6461' : mint
    for (let i = 0; i < cells.length; i++) {
      cells[i].color = battle.player.hp > i ? color : rim
    }
    for (let i = 0; i < progress.length; i++) {
      progress[i].color = battle.wave > i ? gold : rim
    }
    controls(dx, dz, firing)
    dialog.visible = paused || battle.phase === 'won' || battle.phase === 'lost'
    if (dialog.visible) {
      title.color = stripe.color = paused ? white : battle.phase === 'won' ? gold : '#ff8371'
      title.text = paused ? '已暂停' : battle.phase === 'won' ? '突围成功' : '装甲耗尽'
      summary.text = `第 ${battle.wave} 波   /   ${battle.score} 分`
      action.text = paused ? '继续战斗' : '再来一局'
    }
  }
}
