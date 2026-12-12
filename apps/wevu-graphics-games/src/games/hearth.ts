import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createBoard } from '../board'

const recruits = [
  { name: '火绒鼠', cost: 1, attack: 2, health: 2 },
  { name: '炭甲卫', cost: 2, attack: 1, health: 4 },
  { name: '赤羽鹰', cost: 3, attack: 4, health: 2 },
]
const waves = [
  { lane: 1, name: '煤团', attack: 2, health: 3 },
  { lane: 2, name: '窑犬', attack: 3, health: 2 },
  { lane: 0, name: '陶偶', attack: 2, health: 4 },
  { lane: 1, name: '锅盔', attack: 3, health: 4 },
]
interface Minion { name: string, attack: number, health: number }
const rivalMax = 12
const margin = 20
const gap = 8

export function createGame(canvas: CanvasTarget): Game {
  const board = createBoard(canvas)
  const ally: (Minion | undefined)[] = [undefined, undefined, undefined]
  const enemy: (Minion | undefined)[] = [undefined, undefined, undefined]
  let width: number
  let top: number
  let laneW: number
  let dirty = true
  let phase: GameSnapshot['phase']
  let hero: number
  let rival: number
  let mana: number
  let round: number
  let selected: number
  let feedback: string

  function nextRound() {
    mana = Math.min(5, 2 + round)
    const { lane, name, attack, health } = waves[round % waves.length]
    if (!enemy[lane]) {
      enemy[lane] = { name, attack, health }
    }
  }

  function reset() {
    phase = 'playing'
    hero = 10
    rival = rivalMax
    round = 0
    selected = -1
    ally.fill(undefined)
    enemy.fill(undefined)
    feedback = '先选招募牌，再点我方空位。'
    nextRound()
  }
  reset()

  function drawLane(unit: Minion | undefined, x: number, y: number, color: string) {
    board.rect(x, y, laneW, 68, color)
    board.text(unit?.name ?? '空位', x + laneW / 2, y + 28, { align: 'center', color: '#ffedcf', size: 16 })
    if (unit) {
      board.text(`攻 ${unit.attack} · 血 ${unit.health}`, x + laneW / 2, y + 52, { align: 'center', color: '#ffedcf', size: 13 })
    }
  }

  return {
    resize(viewport) {
      board.resize(viewport)
      width = viewport.width
      top = viewport.topInset + 72
      laneW = (width - margin * 2 - gap * 2) / 3
      dirty = true
    },
    input(kind, x, y) {
      if (kind !== 'start' || x < margin || x >= width - margin) {
        return
      }
      if (y >= top + 356 && y < top + 404) {
        dirty = true
        if (phase !== 'playing') {
          return reset()
        }
        let dealt = 0
        let taken = 0
        for (let lane = 0; lane < ally.length; lane++) {
          const ours = ally[lane]
          const theirs = enemy[lane]
          if (ours && theirs) {
            ours.health -= theirs.attack
            theirs.health -= ours.attack
            if (ours.health <= 0) {
              ally[lane] = undefined
            }
            if (theirs.health <= 0) {
              enemy[lane] = undefined
            }
          }
          else if (ours) {
            dealt += ours.attack
          }
          else if (theirs) {
            taken += theirs.attack
          }
        }
        const hit = Math.min(rival, dealt)
        const hurt = Math.min(hero, taken)
        rival -= hit
        hero -= hurt
        if (!hero) {
          phase = 'lost'
        }
        else if (!rival) {
          phase = 'won'
        }
        else {
          round++
          nextRound()
        }
        selected = -1
        feedback = `炉火交锋：烧掉对方 ${hit} 点，自损 ${hurt} 点。`
        return
      }
      if (phase !== 'playing') {
        return
      }
      const span = laneW + gap
      const lane = Math.floor((x - margin) / span)
      if (x - margin - span * lane >= laneW) {
        return
      }
      if (y >= top + 232 && y < top + 306) {
        const recruit = recruits[lane]
        dirty = true
        selected = selected === lane || recruit.cost > mana ? -1 : lane
        feedback = recruit.cost > mana ? '法力不足，下回合会补满。' : selected < 0 ? '已取消招募。' : `将${recruit.name}放进一个空位。`
      }
      else if (y >= top + 126 && y < top + 194 && selected >= 0) {
        dirty = true
        if (ally[lane]) {
          feedback = '这里已有随从，请选空位。'
          return
        }
        const { name, cost, attack, health } = recruits[selected]
        mana -= cost
        ally[lane] = { name, attack, health }
        selected = -1
        feedback = `${name}已上场；同一路的随从会互攻。`
      }
    },
    frame(seconds) {
      if (!dirty && seconds !== 0) {
        return
      }
      dirty = false
      const center = width / 2
      board.begin('炉边对决', '排阵交锋，无人阻挡时直击炉火')
      board.text(`对方炉火 ${rival}`, margin, top + 26, { size: 17 })
      board.text(`我方炉火 ${hero}`, margin, top + 114, { size: 17 })
      for (let lane = 0; lane < ally.length; lane++) {
        const x = margin + lane * (laneW + gap)
        drawLane(enemy[lane], x, top + 39, '#713e2d')
        drawLane(ally[lane], x, top + 126, selected >= 0 && !ally[lane] ? '#3d745f' : '#294e44')
      }
      if (phase === 'playing') {
        board.text(`第 ${round + 1} 回合 · 法力 ${mana}/${Math.min(5, 2 + round)}`, margin, top + 218, { size: 14 })
        for (let i = 0; i < recruits.length; i++) {
          const { name, cost, attack, health } = recruits[i]
          const x = margin + i * (laneW + gap)
          board.rect(x, top + 232, laneW, 74, i === selected ? '#427765' : cost > mana ? '#3d383c' : '#604732')
          board.text(`${i === selected ? '✓ ' : ''}${name}`, x + laneW / 2, top + 260, { align: 'center', color: '#ffedcf', size: 16 })
          board.text(`${cost}费 · ${attack}攻 ${health}血`, x + laneW / 2, top + 286, { align: 'center', color: '#ffedcf', size: 12 })
        }
      }
      else {
        board.text(phase === 'won' ? '你的炉火烧得更久！' : '你的炉火熄灭了', center, top + 268, { align: 'center', size: 23 })
      }
      board.text(feedback, center, top + 330, { align: 'center', size: 14 })
      board.button(phase === 'playing' ? '交锋 · 结束回合' : '重燃炉火', margin, top + 356, width - margin * 2, 48, '#efc58e')
      board.end()
    },
    snapshot: () => ({ phase, score: rivalMax - rival }),
  }
}
