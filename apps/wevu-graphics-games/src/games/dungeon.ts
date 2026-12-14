import type { Point2D, RasterLayer2D, Rect2D, SpriteAnimation2D, SpriteAnimationFrame2D } from '@wevu/pixijs/2d'
import type { MiniGameContext, SwipeDirection } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot, Viewport } from '../types'
import { createRasterLayer2D, createSpriteAnimation, createSpriteAtlas, Sprite2D } from '@wevu/pixijs/2d'
import { captureCanvas, createSwipeGesture, createTapGesture } from '@wevu/pixijs/game'
import { createBoard } from '../board'
import torchAtlas from './torch.json'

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
const TILE_PADDING = 1
const TILE_GUTTER = 2 * TILE_PADDING
const WALL_COLOR = '#202330'
const MAX_TORCH = 12
const START_TORCH = 10
const SHADOW_COST = 4
const EMBERS = 10
const REPLAY_TOUCH_PADDING = 8
const REPLAY_COLOR = '#815032'
const REPLAY_PRESSED_COLOR = '#a26746'
const torchLabelStyle = { color: '#ffcd7c', size: 16 }
const bestScoreStyle = { align: 'right', color: '#a4e2bb', size: 12 } as const
const swipeSteps: Record<SwipeDirection, readonly [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
}

interface WallTile {
  shape: Rect2D
  x: number
  y: number
}

interface WallCache {
  layer: RasterLayer2D
  tiles: WallTile[]
  size: number
  ratio: number
}

export function createGame(canvas: CanvasTarget, assets: MiniGameContext): Game {
  const { createOffscreenCanvas, createPath2D, loadFont, invalidate } = assets
  let canSave = true
  const record = assets.createSave('dungeon:best-score', {
    decode(value) {
      const score = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value
      return typeof score === 'number' && Number.isSafeInteger(score) && score > 0 ? score : undefined
    },
    onError: () => { canSave = false },
  })
  let best = record.read() ?? 0
  const board = createBoard(canvas)
  const torchNumberStyle = { ...torchLabelStyle, fontFamily: 'sans-serif' }
  void loadFont('assets/ember-digits.ttf').then((family) => {
    if (family) {
      torchNumberStyle.fontFamily = `${family}, sans-serif`
      invalidate()
    }
  }).catch(() => {
    // 字体加载失败不阻塞玩法；用原有系统字体显示读数。
  })
  const playfield = board.overlay
  // 墙层和火把不越出棋盘；抖音小游戏的 Canvas 2D 不提供 clip()。
  const artwork = playfield.group({ pickable: false })
  const flame = createPath2D()
  if (flame) {
    flame.moveTo(0, -0.32)
    flame.bezierCurveTo(0.02, -0.14, 0.23, -0.11, 0.23, 0.06)
    flame.bezierCurveTo(0.23, 0.32, -0.23, 0.32, -0.23, 0.06)
    flame.quadraticCurveTo(-0.23, -0.09, -0.1, -0.16)
    flame.quadraticCurveTo(-0.11, -0.02, -0.04, -0.03)
    flame.quadraticCurveTo(0.02, -0.13, 0, -0.32)
    flame.closePath()
  }
  const fallbackTorch = flame && artwork.path(flame, { fill: '#e89143', stroke: '#ffdf9a', lineWidth: 0.045 })
  const replay = playfield.rect({ width: 0, height: 50, color: REPLAY_COLOR, visible: false })
  replay.hitArea = {
    contains(x, y) {
      return x >= -REPLAY_TOUCH_PADDING && x < replay.width + REPLAY_TOUCH_PADDING
        && y >= -REPLAY_TOUCH_PADDING && y < replay.height + REPLAY_TOUCH_PADDING
    },
  }
  const touchPoint: Point2D = { x: 0, y: 0 }
  let view: Viewport
  let hasDrawnBoard = false
  let tile = 0
  let mapSpan = 0
  let column = 1
  let row = 1
  let torch = START_TORCH
  let taken = false
  let score = 0
  let phase: GameSnapshot['phase'] = 'playing'
  let note = '先找火盆，绕路也要留足火光'
  let torchSprite: Sprite2D | undefined
  let flicker: { animation: SpriteAnimation2D, step: readonly SpriteAnimationFrame2D[] } | undefined
  let imageUnavailable = false
  let wallCache: WallCache | null | undefined

  function createWallCache(pixelSpan: number): WallCache | undefined {
    const surface = createOffscreenCanvas({ type: '2d', width: pixelSpan, height: pixelSpan })
    if (!surface) {
      return
    }
    const layer = createRasterLayer2D(surface)
    const tiles: WallTile[] = []
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (MAP[y][x] === '#') {
          tiles.push({ x, y, shape: layer.stage.rect({ width: 0, height: 0, color: WALL_COLOR }) })
        }
      }
    }
    return { layer, tiles, size: 0, ratio: 0 }
  }

  function layoutWalls(viewport: Viewport) {
    const { width, height, pixelRatio } = viewport
    // 仅在源图与屏幕像素一一对应时复用，避免分数缩放改变像素边缘。
    const pixelAligned = tile > 0
      && canvas.width === width * pixelRatio && canvas.height === height * pixelRatio
      && Number.isInteger(playfield.x * pixelRatio) && Number.isInteger(playfield.y * pixelRatio)
      && Number.isInteger(tile * pixelRatio)
    const current = wallCache
    if (!pixelAligned) {
      if (current) {
        current.layer.sprite.visible = false
      }
      return
    }
    if (current === null) {
      return
    }
    let next: WallCache | undefined
    try {
      next = current ?? createWallCache(tile * pixelRatio * GRID)
      if (next && (next.size !== tile || next.ratio !== pixelRatio)) {
        next.layer.resize(tile * GRID, tile * GRID, pixelRatio)
        for (const { shape, x, y } of next.tiles) {
          shape.x = x * tile + TILE_PADDING
          shape.y = y * tile + TILE_PADDING
          shape.width = shape.height = tile - TILE_GUTTER
        }
        next.layer.render()
        next.size = tile
        next.ratio = pixelRatio
      }
    }
    catch {
      // 离屏缓冲区分配或绘制失败时移除旧缓存，正常绘制主画面。
      if (current) {
        artwork.removeChild(current.layer.sprite)
      }
      wallCache = null
      return
    }
    wallCache = next ?? null
    if (next) {
      const { sprite } = next.layer
      sprite.visible = true
      if (!current) {
        artwork.addChild(sprite)
      }
    }
  }

  void assets.loadImage('assets/torch.png').then((image) => {
    const atlas = createSpriteAtlas(image, torchAtlas)
    const sprite = new Sprite2D(atlas.image)
    const idle = atlas.animation('idle')
    const step = atlas.animation('step')
    const animation = createSpriteAnimation(sprite, idle, {
      loop: false,
      ticker: assets,
      onComplete() {
        flicker?.animation.setFrames(idle)
      },
    })
    artwork.addChild(sprite)
    torchSprite = sprite
    if (fallbackTorch) {
      fallbackTorch.visible = false
    }
    flicker = { animation, step }
    invalidate()
  }).catch(() => {
    imageUnavailable = true
    invalidate()
  })

  function lightStep() {
    if (!flicker) {
      invalidate()
      return
    }
    flicker.animation.setFrames(flicker.step)
    flicker.animation.play()
  }

  function moveTo(nextColumn: number, nextRow: number) {
    if (phase !== 'playing' || Math.abs(nextColumn - column) + Math.abs(nextRow - row) !== 1) {
      return false
    }
    const cell = MAP[nextRow]?.[nextColumn]
    if (!cell || cell === '#') {
      return false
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
      if (canSave && score > best) {
        // 别用开局时的旧纪录覆盖另一窗口刚写入的更高分。
        best = Math.max(best, record.read() ?? 0)
      }
      if (score > best) {
        best = score
        if (canSave) {
          record.write(best)
        }
      }
    }
    if (torch <= 0 && phase === 'playing') {
      torch = 0
      phase = 'lost'
      note = '火把熄灭，迷失在地牢中'
    }
    replay.visible = phase !== 'playing' && replay.width > 0
    lightStep()
    return true
  }

  const swipe = createSwipeGesture({
    onSwipe(direction) {
      const [dx, dy] = swipeSteps[direction]
      moveTo(column + dx, row + dy)
    },
  })

  const replayTap = createTapGesture({
    pick: (x, y) => playfield.hitTest(x, y) === replay ? replay : undefined,
    onPressChange(target, pressed) {
      target.color = pressed ? REPLAY_PRESSED_COLOR : REPLAY_COLOR
      invalidate()
    },
    onTap() {
      swipe.reset()
      row = column = 1
      torch = START_TORCH
      taken = false
      score = 0
      phase = 'playing'
      replay.visible = false
      note = '先找火盆，绕路也要留足火光'
      lightStep()
    },
  })

  return {
    frameMode: 'on-demand',
    share() {
      const card = { title: '火把地牢 · 带着火光找到出口' }
      if (!hasDrawnBoard) {
        return card
      }
      const span = mapSpan
      return {
        ...card,
        promise: captureCanvas(canvas, {
          viewport: view,
          frame: { x: playfield.x, y: playfield.y, width: span, height: span },
          output: { width: 500, height: 400 },
        }).then(imageUrl => ({ ...card, imageUrl }), () => card),
      }
    },
    resize(viewport) {
      board.resize(viewport)
      hasDrawnBoard = false
      view = viewport
      const { x, y, width, height } = board.content
      const headerSpace = 116
      const footerSpace = 106
      playfield.y = y + headerSpace
      const tileSize = Math.min(44, Math.floor((width - 32) / GRID), Math.floor((height - headerSpace - footerSpace) / GRID))
      tile = tileSize > TILE_GUTTER ? tileSize : 0
      if (!tile) {
        swipe.reset()
      }
      mapSpan = GRID * tile
      playfield.x = x + (width - mapSpan) / 2
      playfield.visible = mapSpan > 0
      replay.width = mapSpan
      replay.y = replay.width + 52
      replay.visible = phase !== 'playing' && replay.width > 0
      layoutWalls(viewport)
    },
    input(kind, x, y, pointerId, details) {
      if (kind === 'cancel' || kind === 'end') {
        swipe(kind, x, y, pointerId)
      }
      if (phase !== 'playing') {
        replayTap(kind, x, y, pointerId, details)
        return
      }
      if (kind !== 'start' || tile === 0) {
        return
      }
      const local = playfield.toLocal(x, y, touchPoint)
      if (!local) {
        return
      }
      const nextColumn = Math.floor(local.x / tile)
      const nextRow = Math.floor(local.y / tile)
      if (nextColumn === column && nextRow === row) {
        swipe(kind, x, y, pointerId)
      }
      else if (moveTo(nextColumn, nextRow)) {
        swipe.reset()
      }
    },
    frame() {
      board.begin('火把地牢', imageUnavailable ? '素材未加载 · 使用简版火把' : '点相邻地砖，或从火把所在格滑动')
      const span = mapSpan
      if (span === 0) {
        board.end()
        return
      }
      const { x: left, y: top } = playfield
      const restartY = top + replay.y
      if (fallbackTorch?.visible) {
        fallbackTorch.x = (column + 0.5) * tile
        fallbackTorch.y = (row + 0.5) * tile
        fallbackTorch.scaleX = fallbackTorch.scaleY = tile
      }
      if (torchSprite) {
        const size = tile * 0.72
        torchSprite.x = (column + 0.5) * tile
        torchSprite.y = (row + 0.5) * tile
        torchSprite.width = torchSprite.height = size
      }
      board.text('火光', left, top - 34, torchLabelStyle)
      board.text(`${Math.max(0, torch)}/${MAX_TORCH}`, left + 40, top - 34, torchNumberStyle)
      board.text(`得分 ${score}`, left + span, top - 34, { align: 'right', color: '#f7e7d2', size: 16 })
      if (best) {
        board.text(`${canSave ? '最高' : '本次最高'} ${best}`, left + span, top - 55, bestScoreStyle)
      }
      const segment = span / MAX_TORCH
      for (let i = 0; i < MAX_TORCH; i++) {
        board.rect(left + i * segment, top - 19, segment - 3, 6, i < torch ? '#f9a74a' : '#493a38')
      }
      const drawWalls = !wallCache?.layer.sprite.visible
      for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
          const cell = MAP[r][c]
          if (cell === '#') {
            if (drawWalls) {
              board.rect(left + c * tile + TILE_PADDING, top + r * tile + TILE_PADDING, tile - TILE_GUTTER, tile - TILE_GUTTER, WALL_COLOR)
            }
            continue
          }
          const x = left + c * tile
          const y = top + r * tile
          const lit = Math.abs(c - column) + Math.abs(r - row) <= (torch > 3 ? 2 : 1)
          const floor = cell === '~' ? '#56394c' : lit ? '#625044' : '#372d31'
          board.rect(x + TILE_PADDING, y + TILE_PADDING, tile - TILE_GUTTER, tile - TILE_GUTTER, floor)
          if (c === column && r === row) {
            if (!torchSprite && !fallbackTorch) {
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
        board.buttonLabel('再闯一次', left, restartY, replay.width, replay.height)
      }
      board.end()
      hasDrawnBoard = true
    },
    snapshot: () => ({ phase, score }),
  }
}
