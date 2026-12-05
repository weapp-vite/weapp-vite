import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createBoard } from '../board'

const slash = { name: '炽刃', cost: 1, damage: 9, block: 0, effect: '攻击 9' }
const guard = { name: '灰盾', cost: 1, damage: 0, block: 8, effect: '格挡 8' }
const blast = { name: '熔击', cost: 2, damage: 14, block: 0, effect: '攻击 14' }
const sparks = { name: '飞屑', cost: 1, damage: 6, block: 4, effect: '攻 6 · 挡 4' }
const deck = [slash, guard, blast, guard, sparks, slash, slash, blast, sparks]
const intents = [8, 13, 10]
const maxHealth = 24
const maxWarden = 42
const maxEnergy = 3
const margin = 20
const gap = 8

export function createGame(canvas: CanvasTarget): Game {
  const board = createBoard(canvas)
  let width: number
  let top: number
  let cardW: number
  let dirty = true
  let phase: GameSnapshot['phase'] = 'playing'
  let health = maxHealth
  let warden = maxWarden
  let energy = maxEnergy
  let block = 0
  let turn = 0
  let spent = 0
  let feedback = '先看敌人的意图，再分配能量。'
  const intent = () => intents[turn % intents.length]
  const cardAt = (slot: number) => deck[(turn * 3 + slot) % deck.length]

  return {
    resize(viewport) {
      board.resize(viewport)
      width = viewport.width
      top = viewport.topInset + 72
      cardW = (width - margin * 2 - gap * 2) / 3
      dirty = true
    },
    input(kind, x, y) {
      if (kind !== 'start' || x < margin || x >= width - margin) {
        return
      }
      if (y >= top + 350 && y < top + 400) {
        dirty = true
        if (phase !== 'playing') {
          phase = 'playing'
          health = maxHealth
          warden = maxWarden
          energy = maxEnergy
          block = turn = spent = 0
          feedback = '先看敌人的意图，再分配能量。'
          return
        }
        const attack = intent()
        const stopped = Math.min(block, attack)
        const hit = Math.min(health, attack - stopped)
        health -= hit
        block = spent = 0
        if (health === 0) {
          phase = 'lost'
          feedback = `守灵击中你，最后失去 ${hit} 点生命。`
          return
        }
        turn++
        energy = maxEnergy
        feedback = `上回合挡下 ${stopped} 点，失去 ${hit} 点生命。`
        return
      }
      if (phase !== 'playing' || y < top + 224 || y >= top + 328) {
        return
      }
      const span = cardW + gap
      const slot = Math.floor((x - margin) / span)
      if (x - margin - slot * span >= cardW || (spent & (1 << slot))) {
        return
      }
      const card = cardAt(slot)
      dirty = true
      if (card.cost > energy) {
        feedback = '能量不足，结束回合可补满。'
        return
      }
      energy -= card.cost
      spent |= 1 << slot
      warden = Math.max(0, warden - card.damage)
      block += card.block
      if (warden === 0) {
        phase = 'won'
      }
      feedback = `${card.name}：${card.effect}`
    },
    frame(seconds) {
      if (!dirty && seconds !== 0) {
        return
      }
      dirty = false
      const center = width / 2
      const field = width - margin * 2
      board.begin('余烬尖塔', '分配能量，击败塔顶守灵')
      board.rect(margin, top, field, 108, '#38222a')
      board.rect(center - 27, top + 14, 54, 44, '#a34942')
      board.rect(center - 17, top + 9, 34, 44, '#d87250')
      board.rect(center - 5, top + 22, 10, 15, '#fff1b8')
      board.text(`烬面守灵  ${warden} / ${maxWarden}`, center, top + 79, { align: 'center', color: '#fff1d8', size: 17 })
      if (phase === 'playing') {
        board.text(`下次攻击 ${intent()}`, center, top + 99, { align: 'center', color: '#ffbc91', size: 13 })
      }
      board.text(`生命 ${health}   格挡 ${block}   能量 ${energy}/${maxEnergy}`, center, top + 145, { align: 'center', size: 17 })
      board.text(feedback, center, top + 181, { align: 'center', size: 14 })
      if (phase === 'playing') {
        board.text(`第 ${turn + 1} 回合 · 手牌`, margin, top + 213, { size: 13 })
        for (let slot = 0; slot < 3; slot++) {
          const card = cardAt(slot)
          const x = margin + (cardW + gap) * slot
          const used = (spent & (1 << slot)) !== 0
          board.rect(x, top + 224, cardW, 104, used || energy < card.cost ? '#423a47' : '#783b39')
          board.text(card.name, x + cardW / 2, top + 257, { align: 'center', color: '#fff1d8', size: 19 })
          board.text(card.effect, x + cardW / 2, top + 282, { align: 'center', color: '#fff1d8', size: 13 })
          board.text(used ? '已打出' : `能量 ${card.cost}`, x + cardW / 2, top + 309, { align: 'center', color: '#ffcba8', size: 12 })
        }
      }
      else {
        board.text(phase === 'won' ? '登顶成功' : '余火熄灭', center, top + 279, { align: 'center', size: 28 })
      }
      board.button(phase === 'playing' ? '结束回合 · 弃牌并抽新牌' : '再闯一次', margin, top + 350, field, 50, '#f3ac8c')
      board.end()
    },
    snapshot: () => ({ phase, score: maxWarden - warden }),
  }
}
