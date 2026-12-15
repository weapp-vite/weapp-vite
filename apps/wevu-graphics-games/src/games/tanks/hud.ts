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

export function createHud(ctx: CanvasRenderingContext2D) {
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  function polygon(color: string, ...points: number[]) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 2) {
      ctx.lineTo(points[i], points[i + 1])
    }
    ctx.fill()
  }
  function disk(x: number, y: number, radius: number, color: string) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, 2 * Math.PI)
    ctx.fill()
  }
  function text(value: string, x: number, y: number, size: number, color = white) {
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `bold ${size}px sans-serif`
    ctx.fillText(value, x, y)
  }
  function dashboard(battle: Battle, layout: typeof portrait) {
    const { stickX, fireX, pauseX, pauseY } = layout
    const wide = layout === landscape
    if (wide) {
      text('赤沙突围', fireX, 194, 22, gold)
    }
    else {
      rect(0, 0, 360, 60, shell)
      rect(0, 58, 360, 4, recess)
      polygon(recess, 120, 0, 214, 0, 214, 49, 199, 69, 135, 69, 120, 49)
    }
    text('WAVE', wide ? stickX : 167, wide ? 166 : 15, wide ? 16 : 12, '#dbd7ed')
    text(`0${battle.wave} / 0${waves}`, wide ? stickX : 167, wide ? 192 : 42, wide ? 22 : 18, gold)
    ctx.save()
    if (wide) {
      ctx.translate(stickX - 62, 80)
    }
    polygon(mint, 14, 22, 25, 18, 36, 22, 34, 35, 25, 42, 16, 35)
    polygon(shell, 18, 25, 25, 22, 32, 25, 31, 33, 25, 38, 19, 33)
    for (let i = 0; i < armor; i++) {
      const x = 40 + i * 14
      const color = battle.player.hp <= 2 ? '#ff6461' : mint
      polygon(battle.player.hp > i ? color : rim, x + 4, 21, x + 15, 21, x + 11, 39, x, 39)
    }
    ctx.restore()
    text('SCORE', wide ? stickX : 257, wide ? 231 : 17, wide ? 16 : 12, '#dbd7ed')
    text(String(battle.score).padStart(4, '0'), wide ? stickX : 257, wide ? 258 : 39, wide ? 24 : 21)
    disk(pauseX, pauseY + 2, 19, recess)
    disk(pauseX, pauseY, 18, rim)
    rect(pauseX - 6, pauseY - 7, 4, 14, white)
    rect(pauseX + 2, pauseY - 7, 4, 14, white)
  }
  function consolePanel(battle: Battle, dx: number, dz: number, firing: boolean, layout: typeof portrait) {
    const { stickX, fireX, controlY } = layout
    if (layout === landscape) {
      text('拖动移动', stickX, 438, 17)
      text('长按连射', fireX, 438, 17)
    }
    else {
      polygon(recess, 0, 482, 98, 482, 122, 500, 238, 500, 262, 482, 360, 482, 360, 640, 0, 640)
      polygon(shell, 0, 487, 96, 487, 120, 505, 240, 505, 264, 487, 360, 487, 360, 640, 0, 640)
      text('赤沙突围', 180, 542, 19, gold)
      text('拖动移动', 180, 570, 13)
      text('长按连射', 180, 590, 13)
      for (let i = 0; i < waves; i++) {
        rect(157 + i * 17, 613, 13, 4, battle.wave > i ? gold : rim)
      }
    }
    for (const x of [stickX, fireX]) {
      disk(x, controlY, 57, rim)
      disk(x, controlY + 1, 55, recess)
    }
    disk(stickX, controlY, 47, '#38354f')
    for (let i = 0; i < 4; i++) {
      ctx.save()
      ctx.translate(stickX, controlY)
      ctx.rotate(i * Math.PI / 2)
      polygon('#aba5c6', -7, -34, 0, -43, 7, -34)
      ctx.restore()
    }
    const length = Math.hypot(dx, dz) || 1
    const x = stickX + dx * 22 / length
    const y = controlY + dz * 22 / length
    disk(x, y + 4, 28, recess)
    disk(x, y, 27, '#078e93')
    disk(x, y - 4, 25, mint)
    disk(x, y - 4, 20, '#24c2b6')
    const top = firing ? controlY + 3 : controlY - 4
    disk(fireX, controlY + 4, 46, '#b8482e')
    disk(fireX, top, 45, firing ? '#ffa83a' : gold)
    disk(fireX, top, 38, '#ff8335')
    disk(fireX, top, 19, white)
    disk(fireX, top, 15, '#ff8335')
    disk(fireX, top, 5, white)
    for (const sign of [-1, 1]) {
      rect(fireX - 2, top + sign * 20 - 6, 4, 12, white)
      rect(fireX + sign * 20 - 6, top - 2, 12, 4, white)
    }
  }
  return (battle: Battle, dx: number, dz: number, firing: boolean, paused: boolean, layout: typeof portrait) => {
    for (const enemy of battle.enemies) {
      const p = project(enemy.x, enemy.z, 1.45)
      const y = Math.max(73, p.y - 13)
      rect(p.x - 13, y, 26, 5, recess)
      rect(p.x - 12, y + 1, 24 * enemy.hp / (battle.wave === waves ? 3 : 2), 3, '#ff5351')
    }
    if (battle.phase === 'ready') {
      const p = project(battle.player.x, battle.player.z)
      polygon(recess, p.x - 10, p.y + 23, p.x, p.y + 31, p.x + 10, p.y + 23)
      polygon(mint, p.x - 7, p.y + 24, p.x, p.y + 29, p.x + 7, p.y + 24)
    }
    if (battle.intermission > 0) {
      rect(105, 178, 150, 36, shell)
      text(`第 ${battle.wave + 1} 波来袭`, 180, 196, 17, gold)
    }
    dashboard(battle, layout)
    consolePanel(battle, dx, dz, firing, layout)
    if (paused || battle.phase === 'won' || battle.phase === 'lost') {
      ctx.globalAlpha = 0.46
      rect(layout.x, layout.y, layout.width, layout.height, recess)
      ctx.globalAlpha = 1
      const accent = paused ? white : battle.phase === 'won' ? gold : '#ff8371'
      polygon(shell, 60, 218, 300, 218, 316, 234, 316, 399, 300, 415, 60, 415, 44, 399, 44, 234)
      rect(108, 218, 144, 5, accent)
      text(paused ? '已暂停' : battle.phase === 'won' ? '突围成功' : '装甲耗尽', 180, 268, 30, accent)
      text(`第 ${battle.wave} 波   /   ${battle.score} 分`, 180, 313, 17)
      rect(93, confirmY - 22, 174, 44, mint)
      text(paused ? '继续战斗' : '再来一局', 180, confirmY, 18, shell)
    }
  }
}
