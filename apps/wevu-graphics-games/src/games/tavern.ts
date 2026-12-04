import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createBoard } from '../board'

type Turn = { claim: string, hand: string } & (
  { kind: 'judge', rivalHand: string, clue: string } | { kind: 'offer', challenge: boolean }
)
const turns: Turn[] = [
  { kind: 'judge', claim: '狐', hand: '狐狐狐', rivalHand: '鸦鹿鹿', clue: '三张狐全在你的手里。' },
  { kind: 'offer', claim: '鹿', hand: '鹿狐鸦', challenge: true },
  { kind: 'judge', claim: '鸦', hand: '狐鹿鹿', rivalHand: '鸦狐鸦', clue: '对手没犹豫，就扣下了一张。' },
  { kind: 'offer', claim: '鹿', hand: '狐狐鸦', challenge: false },
  { kind: 'judge', claim: '狐', hand: '狐狐鹿', rivalHand: '鸦鸦鹿', clue: '桌边还亮着一张狐，不在任何人手里。' },
  { kind: 'offer', claim: '鸦', hand: '鸦狐狐', challenge: true },
]
const target = 3
const margin = 20
const gap = 8

export function createGame(canvas: CanvasTarget): Game {
  const board = createBoard(canvas)
  let width: number
  let top: number
  let cardW: number
  let dirty = true
  let phase: GameSnapshot['phase'] = 'playing'
  let round = 0
  let score = 0
  let rival = 0
  let settled = false
  let hidden = ''
  let revealed = ''
  let feedback = ''

  function deal() {
    const turn = turns[round]
    settled = false
    revealed = ''
    if (turn.kind === 'judge') {
      const match = turn.rivalHand.indexOf(turn.claim)
      hidden = turn.rivalHand.charAt(match === -1 ? 0 : match)
      feedback = turn.clue
    }
    else {
      hidden = ''
      feedback = turn.challenge ? '他很警觉，会质疑你打出的牌。' : '他放松了警惕，不会质疑。'
    }
  }
  deal()

  function settle(playerPoint: boolean, rivalPoint: boolean, message: string) {
    dirty = settled = true
    if (playerPoint) {
      score++
    }
    if (rivalPoint) {
      rival++
    }
    feedback = message
    if (score === target) {
      phase = 'won'
    }
    else if (rival === target || round === turns.length - 1) {
      phase = 'lost'
    }
  }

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
      const turn = turns[round]
      if (y >= top + 332 && y < top + 382) {
        if (settled) {
          if (phase === 'playing') {
            round++
          }
          else {
            phase = 'playing'
            round = score = rival = 0
          }
          deal()
          dirty = true
        }
        else if (turn.kind === 'judge') {
          if (x < width / 2 - 5) {
            revealed = hidden
            const bluff = hidden !== turn.claim
            settle(bluff, !bluff, bluff ? '抓到假牌，你得一分！' : '对手说了实话，他得一分。')
          }
          else if (x >= width / 2 + 5) {
            settle(false, false, '放行，不翻牌；双方都不得分。')
          }
        }
      }
      else if (!settled && turn.kind === 'offer' && y >= top + 210 && y < top + 294) {
        const span = cardW + gap
        const slot = Math.floor((x - margin) / span)
        if (x - margin - span * slot >= cardW) {
          return
        }
        hidden = turn.hand.charAt(slot)
        if (turn.challenge) {
          revealed = hidden
          const honest = hidden === turn.claim
          settle(honest, !honest, honest ? '他冤枉了你，你得一分！' : '他翻出假牌，他得一分。')
        }
        else {
          settle(true, false, '他接受了，你得一分。你的牌未公开。')
        }
      }
    },
    frame(seconds) {
      if (!dirty && seconds !== 0) {
        return
      }
      dirty = false
      const turn = turns[round]
      const center = width / 2
      const field = width - margin * 2
      board.begin('雾杯酒馆', '每种牌三张 · 六手内先拿三分')
      board.text(`你 ${score} / ${target}    对手 ${rival} / ${target}    第 ${round + 1}/${turns.length} 手`, center, top + 20, { align: 'center', size: 15 })
      board.rect(margin, top + 38, field, 124, '#253d3d')
      board.text(turn.kind === 'judge' ? `对手声称：一张「${turn.claim}」` : `你扣下一张牌，声称是「${turn.claim}」`, center, top + 63, { align: 'center', color: '#def3e7', size: 16 })
      board.rect(center - 29, top + 73, 58, 77, revealed ? '#e6c189' : '#486564')
      board.text(revealed || (hidden ? '?' : '—'), center, top + 128, { align: 'center', color: revealed ? '#2b2622' : '#def3e7', size: 35 })
      board.text(turn.kind === 'offer' && !settled ? '点一张手牌扣下' : '这手发给你的牌', margin, top + 199, { size: 14 })
      for (let slot = 0; slot < turn.hand.length; slot++) {
        const x = margin + slot * (cardW + gap)
        const active = !settled && turn.kind === 'offer'
        board.rect(x, top + 210, cardW, 84, active ? '#624638' : '#323d44')
        board.text(turn.hand.charAt(slot), x + cardW / 2, top + 266, { align: 'center', color: '#ffe3b3', size: 31 })
      }
      board.text(feedback, center, top + 316, { align: 'center', size: 14 })
      if (settled) {
        const label = phase === 'playing' ? '下一手' : phase === 'won' ? '赢下牌局 · 再来一局' : '输掉牌局 · 再来一局'
        board.button(label, margin, top + 332, field, 50, '#abd6c1')
      }
      else if (turn.kind === 'judge') {
        const half = (field - 10) / 2
        board.button('质疑 · 翻牌', margin, top + 332, half, 50, '#edb082')
        board.button('放行', center + 5, top + 332, half, 50, '#abd6c1')
      }
      board.end()
    },
    snapshot: () => ({ phase, score }),
  }
}
