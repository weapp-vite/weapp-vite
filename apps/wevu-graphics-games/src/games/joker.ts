import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createBoard } from '../board'

// 牌按花色分组编号，每组从 2 到 A；固定牌序让同一关可以重试。
const deck = [6, 7, 8, 9, 26, 10, 12, 24, 28, 41, 18, 38, 51, 3, 16, 29, 17, 30, 43, 1, 14, 27, 40, 37, 23]
const suits = ['♥', '♦', '♣', '♠']
const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
const handKinds = [
  ['高牌', 0],
  ['一对', 20],
  ['两对', 40],
  ['三条', 60],
  ['顺子', 80],
  ['同花', 100],
  ['葫芦', 125],
  ['四条', 150],
  ['同花顺', 190],
] as const
const target = 265
const margin = 20
const gap = 6

interface HandValue { name: string, points: number }

function evaluate(hand: readonly number[], selected: number, ranksCount: Uint8Array): HandValue {
  ranksCount.fill(0)
  let total = 0
  let count = 0
  let suitMask = 0
  let rankMask = 0
  let lowest = 14
  let highest = 2
  for (let slot = 0; slot < hand.length; slot++) {
    if (!(selected & (1 << slot))) {
      continue
    }
    const card = hand[slot]
    const rank = card % 13 + 2
    ranksCount[rank]++
    total += rank
    count++
    suitMask |= 1 << Math.floor(card / 13)
    rankMask |= 1 << rank
    lowest = Math.min(lowest, rank)
    highest = Math.max(highest, rank)
  }
  let pairs = 0
  let largestGroup = 0
  let groupedTotal = 0
  for (let rank = 2; rank <= 14; rank++) {
    const occurrences = ranksCount[rank]
    if (occurrences === 2) {
      pairs++
    }
    largestGroup = Math.max(largestGroup, occurrences)
    if (occurrences >= 2) {
      groupedTotal += rank * occurrences
    }
  }
  const wheel = (1 << 14) | (15 << 2)
  const straight = count === 5 && (rankMask === (31 << lowest) || rankMask === wheel)
  const flush = count === 5 && (suitMask & (suitMask - 1)) === 0
  const kind = straight && flush
    ? 8
    : largestGroup === 4
      ? 7
      : largestGroup === 3 && pairs
        ? 6
        : flush ? 5 : straight ? 4 : largestGroup === 3 ? 3 : pairs === 2 ? 2 : pairs ? 1 : 0
  const [name, bonus] = handKinds[kind]
  const value = kind === 0 ? highest : kind <= 3 || kind === 7 ? groupedTotal : total
  return { name, points: value + bonus }
}

export function createGame(canvas: CanvasTarget): Game {
  const board = createBoard(canvas)
  const hand: number[] = []
  const rankCounts = new Uint8Array(15)
  let phase: GameSnapshot['phase']
  let score: number
  let plays: number
  let swaps: number
  let cursor: number
  let selected: number
  let feedback: string
  let preview: HandValue | undefined
  let width: number
  let top: number
  let cardW: number
  let dirty = true

  function draw(hold: number) {
    for (let slot = 0; slot < 5; slot++) {
      if (!(hold & (1 << slot))) {
        hand[slot] = deck[cursor++]
      }
    }
    selected = 0
    preview = undefined
  }

  function reset() {
    phase = 'playing'
    score = cursor = 0
    plays = 3
    swaps = 2
    draw(0)
    feedback = '点牌选中，再决定出牌还是留牌换牌。'
  }
  reset()

  return {
    resize(viewport) {
      board.resize(viewport)
      width = viewport.width
      top = viewport.topInset + 72
      cardW = (width - margin * 2 - gap * 4) / 5
      dirty = true
    },
    input(kind, x, y) {
      if (kind !== 'start' || x < margin || x >= width - margin) {
        return
      }
      if (y >= top + 324 && y < top + 376) {
        if (phase === 'playing' && Math.abs(x - width / 2) < 5) {
          return
        }
        dirty = true
        if (phase !== 'playing') {
          return reset()
        }
        if (x < width / 2) {
          if (!swaps || selected === 31) {
            feedback = swaps ? '取消至少一张选牌才能换牌。' : '换牌次数已用完。'
            return
          }
          swaps--
          draw(selected)
          feedback = '已换掉所有未选中的牌。'
        }
        else if (preview) {
          score += preview.points
          feedback = `${preview.name} · 获得 ${preview.points} 分`
          plays--
          if (score >= target) {
            phase = 'won'
          }
          else if (!plays) {
            phase = 'lost'
          }
          else {
            draw(0)
          }
        }
        else {
          feedback = '至少选一张牌才能计分。'
        }
      }
      else if (phase === 'playing' && y >= top + 144 && y < top + 248) {
        const span = cardW + gap
        const slot = Math.floor((x - margin) / span)
        if (x - margin - span * slot >= cardW) {
          return
        }
        selected ^= 1 << slot
        preview = selected ? evaluate(hand, selected, rankCounts) : undefined
        dirty = true
      }
    },
    frame(seconds) {
      if (!dirty && seconds !== 0) {
        return
      }
      dirty = false
      const center = width / 2
      const field = width - margin * 2
      const half = (field - 10) / 2
      board.begin('章鱼牌', '组成牌型，在出牌次数用尽前达标')
      board.rect(margin, top, field, 113, '#283f60')
      board.text(`${score} / ${target} 分`, center, top + 44, { align: 'center', color: '#f4f5ff', size: 28 })
      board.rect(margin + 16, top + 59, field - 32, 7, '#464f76')
      board.rect(margin + 16, top + 59, (field - 32) * Math.min(1, score / target), 7, '#6eb7e4')
      board.text(`出牌 ${plays} 次 · 换牌 ${swaps} 次`, center, top + 92, { align: 'center', color: '#d7edff', size: 16 })
      if (phase === 'playing') {
        for (let slot = 0; slot < hand.length; slot++) {
          const x = margin + slot * (cardW + gap)
          const card = hand[slot]
          const suit = Math.floor(card / 13)
          const held = (selected & (1 << slot)) !== 0
          const color = suit < 2 ? '#932b49' : '#20334d'
          board.rect(x, top + 144, cardW, 104, held ? '#9cd9ee' : '#f3e6ce')
          board.text(ranks[card % 13], x + cardW / 2, top + 179, { align: 'center', color, size: 21 })
          board.text(suits[suit], x + cardW / 2, top + 210, { align: 'center', color, size: 24 })
          if (held) {
            board.text('已选', x + cardW / 2, top + 235, { align: 'center', color: '#20334d', size: 12 })
          }
        }
        board.text(preview ? `${preview.name} · 预计 ${preview.points} 分` : '选牌后可预览牌型与分数', center, top + 276, { align: 'center', size: 16 })
        board.button('保留选中，换其余', margin, top + 324, half, 52, swaps && selected !== 31 ? '#a5cae8' : '#8d97aa')
        board.button('打出选中计分', center + 5, top + 324, half, 52, preview ? '#abc6ee' : '#8d97aa')
      }
      else {
        board.text(phase === 'won' ? '章鱼收下了你的高分！' : '分数还差一点', center, top + 223, { align: 'center', size: 24 })
        board.button('再玩一局', margin, top + 324, field, 52, '#a5cae8')
      }
      board.text(feedback, center, top + 304, { align: 'center', size: 14 })
      board.end()
    },
    snapshot: () => ({ phase, score }),
  }
}
