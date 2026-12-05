import type { Image2D } from '@wevu/pixijs/2d'
import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot, Viewport } from '../types'
import { captureCanvas } from '@wevu/pixijs/game'
import { createBoard } from '../board'

const MAP = [
  '#######',
  '#S..#E#',
  '#.#.#.#',
  '#.#..~#',
  '#~###.#',
  '#..+..#',
  '#######',
]
const GRID = MAP.length
const MAX_TORCH = 12
const START_TORCH = 10
const SHADOW_COST = 4
const EMBERS = 10

export function createGame(canvas: CanvasTarget, { loadImage, invalidate }: MiniGameContext): Game {
  const board = createBoard(canvas)
  let view: Viewport
  let hasDrawnBoard = false
  let left = 0
  let top = 0
  let tile = 0
  let restartY = 0
  let column = 1
  let row = 1
  let torch = START_TORCH
  let taken = false
  let score = 0
  let phase: GameSnapshot['phase'] = 'playing'
  let note = '先找火盆，绕路也要留足火光'
  let torchImage: Readonly<Image2D> | undefined
  let imageUnavailable = false

  void loadImage('assets/torch.png').then((image) => {
    torchImage = image
    invalidate()
  }, () => {
    imageUnavailable = true
    invalidate()
  })

  function drawTorch(context: CanvasRenderingContext2D) {
    if (torchImage) {
      const size = tile * 0.72
      const centered = (tile - size) / 2
      context.drawImage(torchImage as CanvasImageSource, left + column * tile + centered, top + row * tile + centered, size, size)
    }
  }

  return {
    frameMode: 'on-demand',
    share() {
      const card = { title: '火把地牢 · 带着火光找到出口' }
      if (!hasDrawnBoard) {
        return card
      }
      const span = tile * GRID
      return {
        ...card,
        promise: captureCanvas(canvas, {
          viewport: view,
          frame: { x: left, y: top, width: span, height: span },
          output: { width: 500, height: 400 },
        }).then(imageUrl => ({ ...card, imageUrl }), () => card),
      }
    },
    resize(viewport) {
      board.resize(viewport)
      hasDrawnBoard = false
      view = viewport
      top = viewport.topInset + 116
      const available = viewport.height - viewport.bottomInset - top - 106
      tile = Math.min(44, Math.floor((viewport.width - 32) / GRID), Math.floor(available / GRID))
      left = (viewport.width - GRID * tile) / 2
      restartY = top + GRID * tile + 52
    },
    input(kind, x, y) {
      if (kind !== 'start') {
        return
      }
      if (phase !== 'playing') {
        if (x >= left && x < left + GRID * tile && y >= restartY && y < restartY + 50) {
          row = column = 1
          torch = START_TORCH
          taken = false
          score = 0
          phase = 'playing'
          note = '先找火盆，绕路也要留足火光'
          invalidate()
        }
        return
      }
      const nextColumn = Math.floor((x - left) / tile)
      const nextRow = Math.floor((y - top) / tile)
      if (Math.abs(nextColumn - column) + Math.abs(nextRow - row) !== 1) {
        return
      }
      const cell = MAP[nextRow]?.[nextColumn]
      if (!cell || cell === '#') {
        return
      }
      row = nextRow
      column = nextColumn
      torch -= cell === '~' ? SHADOW_COST : 1
      note = cell === '~' ? '穿过暗影，火光减弱' : taken ? '火盆已用，前往出口' : '先找火盆，绕路也要留足火光'
      if (cell === '+' && !taken) {
        torch = Math.min(MAX_TORCH, torch + EMBERS)
        score += 20
        taken = true
        note = '火盆已补充火光，去找出口'
      }
      else if (cell === 'E') {
        phase = 'won'
        score += 50 + Math.max(0, torch) * 5
        note = '已走出地牢'
      }
      if (torch <= 0 && phase === 'playing') {
        torch = 0
        phase = 'lost'
        note = '火把熄灭，迷失在地牢中'
      }
      invalidate()
    },
    frame() {
      const span = tile * GRID
      board.begin('火把地牢', imageUnavailable ? '素材未加载 · 使用简版火把' : '点相邻地砖，带着火光找到出口')
      board.text(`火光 ${Math.max(0, torch)}/${MAX_TORCH}`, left, top - 34, { color: '#ffcd7c', size: 16 })
      board.text(`得分 ${score}`, left + span, top - 34, { align: 'right', color: '#f7e7d2', size: 16 })
      const segment = span / MAX_TORCH
      for (let i = 0; i < MAX_TORCH; i++) {
        board.rect(left + i * segment, top - 19, segment - 3, 6, i < torch ? '#f9a74a' : '#493a38')
      }
      for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
          const cell = MAP[r][c]
          const x = left + c * tile
          const y = top + r * tile
          const lit = Math.abs(c - column) + Math.abs(r - row) <= (torch > 3 ? 2 : 1)
          const floor = cell === '~' ? '#56394c' : lit ? '#625044' : '#372d31'
          board.rect(x + 1, y + 1, tile - 2, tile - 2, cell === '#' ? '#202330' : floor)
          if (c === column && r === row) {
            if (!torchImage) {
              board.rect(x + tile * 0.28, y + tile * 0.28, tile * 0.44, tile * 0.44, '#e89143')
              board.rect(x + tile * 0.4, y + tile * 0.23, tile * 0.2, tile * 0.31, '#ffdf9a')
            }
          }
          else if (cell === 'E' || cell === '~' || (cell === '+' && !taken)) {
            const label = cell === 'E' ? '出口' : cell === '~' ? '影' : '火盆'
            board.text(label, x + tile / 2, y + tile / 2, { align: 'center', color: cell === 'E' ? '#a4e2bb' : '#ffcd7c', size: 13 })
          }
        }
      }
      board.text(note, left + span / 2, restartY - 27, { align: 'center', color: '#f7e7d2', size: 16 })
      if (phase === 'playing') {
        board.text('普通步 −1   暗影 −4   火盆 +10', left + span / 2, restartY + 16, { align: 'center', color: '#c4b4ae', size: 13 })
      }
      else {
        board.button('再闯一次', left, restartY, span, 50, '#815032')
      }
      board.end(drawTorch)
      hasDrawnBoard = true
    },
    snapshot: () => ({ phase, score }),
  }
}
