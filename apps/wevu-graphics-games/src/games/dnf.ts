import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createBoard } from '../board'

const REACH = 0.19
const STEP = 0.12
const CONTACT = 0.05
const WINDUP = 0.85
const RECOVERY = 0.32
const MAX_HEALTH = 4
const CONTROLS = ['向左', '向右', '挥斩']

function spawn(armored: boolean) {
  const health = armored ? 2 : 1
  return [
    { x: armored ? 0.18 : 0.36, health, windup: 0 },
    { x: armored ? 0.82 : 0.70, health, windup: 0 },
  ]
}

export function createGame(canvas: CanvasTarget): Game {
  const board = createBoard(canvas)
  const left = 16
  let width = 0
  let top = 0
  let height = 0
  let controlsY = 0
  let controlWidth = 0
  let player = 0.46
  let facing = 1
  let health = MAX_HEALTH
  let swing = 0
  let wave = 1
  let enemies = spawn(false)
  let score = 0
  let phase: GameSnapshot['phase'] = 'ready'
  let note = '点方向或挥斩开始'
  let dirty = true

  return {
    resize(viewport) {
      board.resize(viewport)
      top = viewport.topInset + 118
      width = viewport.width - left * 2
      height = Math.min(280, viewport.height - viewport.bottomInset - top - 132)
      controlsY = top + height + 68
      controlWidth = (width - 16) / CONTROLS.length
      dirty = true
    },
    input(kind, x, y) {
      if (kind !== 'start' || y < controlsY || y >= controlsY + 52 || x < left || x >= left + width) {
        return
      }
      if (phase === 'won' || phase === 'lost') {
        player = 0.46
        facing = 1
        health = MAX_HEALTH
        swing = 0
        wave = 1
        enemies = spawn(false)
        score = 0
        phase = 'ready'
        note = '点方向或挥斩开始'
        dirty = true
        return
      }
      const slot = Math.floor((x - left) / (controlWidth + 8))
      if (x - left - slot * (controlWidth + 8) >= controlWidth) {
        return
      }
      phase = 'playing'
      if (slot < 2) {
        facing = slot === 0 ? -1 : 1
        let next = Math.max(0.08, Math.min(0.92, player + facing * STEP))
        for (const enemy of enemies) {
          if (enemy.health > 0 && (enemy.x - player) * facing > 0) {
            next = facing > 0 ? Math.min(next, enemy.x - 0.035) : Math.max(next, enemy.x + 0.035)
          }
        }
        player = next
        note = '靠近石灵，朝面向挥斩'
      }
      else if (swing === 0) {
        swing = RECOVERY
        note = '没有够到石灵'
        let remaining = 0
        for (const enemy of enemies) {
          if (enemy.health === 0) {
            continue
          }
          const distance = (enemy.x - player) * facing
          if (distance >= 0 && distance <= REACH) {
            enemy.health--
            enemy.x = Math.max(0.05, Math.min(0.95, enemy.x + 0.065 * facing))
            enemy.windup = 0
            note = '挥斩命中'
            if (enemy.health === 0) {
              score += 100
            }
          }
          if (enemy.health > 0) {
            remaining++
          }
        }
        if (remaining === 0) {
          if (wave === 1) {
            wave = 2
            enemies = spawn(true)
            note = '第二波 · 石甲要击中两次'
          }
          else {
            phase = 'won'
            dirty = true
            note = '两波石灵已清除'
          }
        }
      }
    },
    frame(seconds) {
      if (seconds !== 0 && phase !== 'playing' && !dirty) {
        return
      }
      dirty = false
      if (phase === 'playing' && seconds > 0) {
        const dt = Math.min(0.05, seconds)
        swing = Math.max(0, swing - dt)
        for (const enemy of enemies) {
          if (enemy.health === 0) {
            continue
          }
          const gap = player - enemy.x
          const distance = Math.abs(gap)
          if (distance > CONTACT + 0.0001) {
            enemy.x += Math.sign(gap) * Math.min(distance - CONTACT, 0.12 * dt)
            enemy.windup = 0
          }
          else {
            enemy.windup += dt
            if (enemy.windup >= WINDUP) {
              enemy.windup = 0
              health--
              note = '被石灵击中，拉开距离'
              if (health === 0) {
                phase = 'lost'
                note = '体力耗尽，未能守住石门'
                break
              }
            }
          }
        }
      }
      const ground = top + height - 38
      const heroX = left + player * width
      board.begin('旧日地下城', '左右移动，靠近石灵再挥斩')
      board.text(`生命 ${health}/${MAX_HEALTH}`, left, top - 24, { color: '#ffd18a', size: 16 })
      board.text(`第 ${wave}/2 波 · ${score} 分`, left + width, top - 24, { align: 'right', color: '#f1e6df', size: 16 })
      board.rect(left, top, width, height, '#322e47')
      for (let i = 1; i < 5; i++) {
        board.rect(left + i * width / 5 - 7, top + 18, 14, ground - top - 18, '#413a53')
      }
      board.rect(left, ground, width, 38, '#4d4354')
      board.rect(left, ground, width, 3, '#877067')
      if (swing > 0.19) {
        const tip = left + Math.max(0, Math.min(1, player + facing * REACH)) * width
        board.rect(Math.min(heroX, tip), ground - 33, Math.abs(tip - heroX), 9, '#eba960')
      }
      board.rect(heroX - 7, ground - 48, 14, 13, '#fae4ad')
      board.rect(heroX - 10, ground - 35, 20, 35, '#82d5c2')
      board.rect(heroX - 3 + facing * 5, ground - 44, 6, 3, '#302c39')
      for (const enemy of enemies) {
        if (enemy.health === 0) {
          continue
        }
        const x = left + enemy.x * width
        const body = enemy.health === 2 ? 30 : 23
        board.rect(x - body / 2, ground - 29, body, 29, enemy.windup > WINDUP * 0.55 ? '#ef9a7b' : '#a481ad')
        board.rect(x - 7, ground - 21, 14, 4, '#403448')
        board.rect(x - body / 2, ground - 38, body * enemy.health / wave, 4, '#efc07d')
      }
      board.text(note, left + width / 2, controlsY - 35, { align: 'center', color: '#f1e6df', size: 16 })
      if (phase === 'won' || phase === 'lost') {
        board.button('重新挑战', left, controlsY, width, 52, '#765477')
      }
      else {
        for (let i = 0; i < CONTROLS.length; i++) {
          const label = i === 2 && swing > 0 ? '收势中' : CONTROLS[i]
          board.button(label, left + i * (controlWidth + 8), controlsY, controlWidth, 52, i === 2 && swing === 0 ? '#8a533c' : '#51465f')
        }
      }
      board.end()
    },
    snapshot: () => ({ phase, score }),
  }
}
