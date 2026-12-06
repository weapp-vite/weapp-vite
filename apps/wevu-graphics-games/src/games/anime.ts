import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createBoard } from '../board'

const defaultPrices = [6, 9, 4, 8, 5, 11]
const maxPrice = 12
const startingCash = 30
const target = 60
const capacity = 3
const margin = 24
const gap = 10
const buttonHeight = 50
const opening = '低价买入，高价卖出；收摊会自动卖出余货。'
const center = { align: 'center', size: 14 } as const

function decodePrices(value: unknown): readonly number[] {
  if (!Array.isArray(value) || value.length !== defaultPrices.length
    || !value.every(price => Number.isInteger(price) && price > 0 && price <= maxPrice)) {
    throw new TypeError('Expected six daily market prices between 1 and 12')
  }
  return value
}

export function createGame(canvas: CanvasTarget, { loadJson, invalidate }: MiniGameContext): Game {
  const board = createBoard(canvas)
  let phase: GameSnapshot['phase'] = 'playing'
  let day = 0
  let cash = startingCash
  let stock = 0
  let notice = opening
  let width = 0
  let top = 0
  let actionsTop = 0
  let prices: readonly number[] = defaultPrices
  let nextPrices = prices
  let roundStarted = false
  const balance = () => cash + stock * prices[day]

  void loadJson('assets/market.json', decodePrices).then((loaded) => {
    nextPrices = loaded
    if (!roundStarted) {
      prices = loaded
      invalidate()
    }
  }, () => {
    // 包内行情不可用时用默认价格表，继续当前游戏。
  })

  return {
    frameMode: 'on-demand',
    resize(viewport) {
      board.resize(viewport)
      width = viewport.width
      top = viewport.topInset + 72
      actionsTop = viewport.height - viewport.bottomInset - 16 - 2 * buttonHeight - gap
    },
    input(kind, x, y) {
      if (kind !== 'start' || x < margin || x >= width - margin) {
        return
      }
      const nextTop = actionsTop + buttonHeight + gap
      if (y >= nextTop && y < nextTop + buttonHeight) {
        if (phase !== 'playing') {
          prices = nextPrices
          roundStarted = false
          phase = 'playing'
          day = 0
          cash = startingCash
          stock = 0
          notice = opening
        }
        else {
          roundStarted = true
          if (++day === prices.length - 1) {
            cash = balance()
            stock = 0
            phase = cash >= target ? 'won' : 'lost'
            notice = phase === 'won' ? '满载收摊！达成积分目标。' : '收摊积分不足，再试一次吧。'
          }
          else {
            notice = prices[day] > prices[day - 1] ? '涨潮：今天的潮珠涨价了。' : '退潮：今天的潮珠降价了。'
          }
        }
        invalidate()
        return
      }
      if (phase !== 'playing' || y < actionsTop || y >= actionsTop + buttonHeight) {
        return
      }
      const price = prices[day]
      if (x < (width - gap) / 2) {
        if (stock === capacity) {
          notice = '货篮已满，最多持有 3 颗。'
        }
        else if (cash < price) {
          notice = '贝壳不足，买不了潮珠。'
        }
        else {
          cash -= price
          stock++
          roundStarted = true
          notice = `买入 1 颗潮珠，花费 ${price} 枚贝壳。`
        }
      }
      else if (x >= (width + gap) / 2) {
        if (stock === 0) {
          notice = '货篮是空的，没有潮珠可卖。'
        }
        else {
          cash += price
          stock--
          roundStarted = true
          notice = `卖出 1 颗潮珠，获得 ${price} 枚贝壳。`
        }
      }
      else {
        return
      }
      invalidate()
    },
    frame() {
      const span = width - 2 * margin
      const actionWidth = (span - gap) / 2
      const graphTop = top + 110
      const graphBottom = actionsTop - 46
      const plotBottom = graphBottom - 28
      const price = prices[day]
      board.begin('章鱼行情', `买卖潮珠，收摊时攒够 ${target} 积分`)
      board.text(`总积分 ${balance()} / ${target}`, margin, top + 12, { size: 23, color: '#ffe1ed' })
      board.text(`贝壳 ${cash}  ·  潮珠 ${stock}/${capacity}`, margin, top + 40)
      board.text(`本日价 ${price} 贝壳 / 颗`, margin, top + 64, { size: 15, color: '#8cebd8' })
      board.text('虚构市场 · 仅用游戏积分，无真实交易', margin, top + 88, { size: 13, color: '#b8c8e8' })

      const octopus = width - margin - 29
      board.rect(octopus - 22, top + 11, 44, 43, '#de7bb2')
      board.rect(octopus - 28, top + 22, 56, 30, '#ffabc9')
      board.rect(octopus - 15, top + 29, 7, 11, '#2f2342')
      board.rect(octopus + 8, top + 29, 7, 11, '#2f2342')
      board.rect(octopus - 3, top + 43, 6, 4, '#a14b77')
      for (let i = 0; i < 4; i++) {
        board.rect(octopus - 25 + i * 14, top + 50, 8, 9 + (i % 2) * 5, '#ffabc9')
      }

      board.rect(margin, graphTop, span, graphBottom - graphTop, '#172f45')
      board.text('潮汐价图', margin + 12, graphTop + 18, { size: 14 })
      board.text(`第 ${day + 1} / ${prices.length} 日`, width - margin - 12, graphTop + 18, { align: 'right', size: 14 })
      board.rect(margin + 12, plotBottom, span - 24, 1, '#537189')
      for (let i = 0; i < prices.length; i++) {
        const x = margin + (span * (i + 0.5)) / prices.length
        if (i <= day) {
          const bar = (plotBottom - graphTop - 48) * prices[i] / maxPrice
          board.rect(x - 9, plotBottom - bar, 18, bar, i === day ? '#8cebd8' : '#6d86b2')
          board.text(String(prices[i]), x, plotBottom - bar - 10, center)
        }
        board.text(String(i + 1), x, graphBottom - 12, center)
      }

      board.text(notice, width / 2, actionsTop - 22, center)
      const nextTop = actionsTop + buttonHeight + gap
      if (phase === 'playing') {
        board.button('买入 1 颗', margin, actionsTop, actionWidth, buttonHeight, stock < capacity && cash >= price ? '#ffabc9' : '#8599aa')
        board.button('卖出 1 颗', margin + actionWidth + gap, actionsTop, actionWidth, buttonHeight, stock > 0 ? '#8cebd8' : '#8599aa')
      }
      board.button(phase !== 'playing' ? '再开一轮' : day === prices.length - 2 ? '次日 · 收摊结算' : '到下一天', margin, nextTop, span, buttonHeight)
      board.end()
    },
    snapshot: () => ({ phase, score: balance() }),
  }
}
