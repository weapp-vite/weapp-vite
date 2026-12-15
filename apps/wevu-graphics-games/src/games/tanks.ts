import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game } from '../types'
import { createRenderer2D } from '@wevu/pixijs/2d'
import { createFixedStep, getViewportContent } from '@wevu/pixijs/game'
import { Battle } from './tanks/battle'
import { createWebBlocks, ground, projectedBlocks } from './tanks/blocks'
import { confirmY, createHud, landscape, portrait } from './tanks/hud'
import { createArena } from './tanks/scene'

const moves = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD']

function createBattleGame(canvas: CanvasTarget, context: MiniGameContext, createBlocks: typeof createWebBlocks): Game {
  const renderer = createRenderer2D(canvas)
  const backdrop = renderer.stage.rect({ width: 0, height: 0, color: '#232137' })
  const view = renderer.stage.group()
  const arena = view.group()
  const drawArena = createArena(arena)
  const blocks = createBlocks(arena, context)
  const local = { x: 0, y: 0 }
  const keys = new Set<string>()
  let battle = new Battle()
  let layout = portrait
  let overlay = view.group()
  let hud = createHud(overlay, layout)
  let paused = false
  let stick: number | undefined
  let trigger: number | undefined
  let dx = 0
  let dz = 0
  let stickXInput = 0
  let stickZInput = 0
  const simulation = createFixedStep((dt) => {
    battle.step(dt, dx, dz, trigger !== undefined || keys.has('Space'))
  })

  function resetInput() {
    keys.clear()
    stick = trigger = undefined
    stickXInput = stickZInput = 0
    battle.destination = undefined
    battle.salvo = 0
    simulation.reset()
    context.invalidate()
  }
  function togglePause() {
    if (battle.phase === 'playing') {
      paused = !paused
      resetInput()
    }
  }
  function confirm() {
    if (paused) {
      togglePause()
    }
    else if (battle.phase === 'won' || battle.phase === 'lost') {
      battle = new Battle()
      resetInput()
    }
  }
  return {
    multiTouch: true,
    frameMode: 'on-demand',
    resize(viewport) {
      const area = getViewportContent(viewport)
      const next = area.width > area.height * 1.2 ? landscape : portrait
      if (next !== layout) {
        layout = next
        view.removeChild(overlay)
        overlay = view.group()
        hud = createHud(overlay, layout)
      }
      renderer.resize(viewport.width, viewport.height, viewport.pixelRatio)
      backdrop.width = viewport.width
      backdrop.height = viewport.height
      const scale = Math.min(area.width / layout.width, area.height / layout.height)
      view.visible = scale > 0
      view.scaleX = view.scaleY = scale
      view.x = area.x + (area.width - layout.width * scale) / 2 - layout.x * scale
      view.y = area.y + (area.height - layout.height * scale) / 2 - layout.y * scale
      arena.clipRect = { y: layout.y, width: 360, height: layout.height }
      if (view.visible) {
        blocks.resize?.(viewport.pixelRatio * scale)
      }
    },
    input(kind, x, y, id) {
      if (kind === 'end' || kind === 'cancel') {
        if (id === stick) {
          stick = undefined
          stickXInput = stickZInput = 0
        }
        if (id === trigger) {
          trigger = undefined
          if (kind === 'cancel') {
            battle.salvo = 0
          }
        }
        return
      }
      if (!view.toLocal(x, y, local)) {
        return
      }
      const { stickX, fireX, controlY, pauseX, pauseY } = layout
      x = local.x
      y = local.y
      if (kind === 'start') {
        if (x < layout.x || x >= layout.x + layout.width || y < layout.y || y >= layout.y + layout.height) {
          return
        }
        if (Math.hypot(x - pauseX, y - pauseY) <= 25) {
          togglePause()
          return
        }
        if (paused || battle.phase === 'won' || battle.phase === 'lost') {
          if (Math.abs(x - 180) <= 87 && Math.abs(y - confirmY) <= 22) {
            confirm()
          }
          return
        }
        if (Math.hypot(x - stickX, y - controlY) < 65 && stick === undefined) {
          stick = id
          battle.destination = undefined
        }
        else if (Math.hypot(x - fireX, y - controlY) < 60 && trigger === undefined) {
          trigger = id
          battle.salvo = 3
        }
        else if (x >= 0 && x < 360 && y > 64 && y < 480 && stick === undefined) {
          const point = ground(x, y)
          battle.destination = { x: Math.max(-3.72, Math.min(3.72, point.x)), z: Math.max(-8.72, Math.min(4.88, point.z)) }
        }
        else {
          return
        }
        battle.phase = 'playing'
        context.invalidate()
      }
      if (id === stick) {
        const active = Math.hypot(x - stickX, y - controlY) > 7
        stickXInput = active ? x - stickX : 0
        stickZInput = active ? y - controlY : 0
      }
    },
    keyInput(kind, { code, key, repeat }) {
      const id = code || key
      if (kind !== 'down') {
        keys.delete(id)
        return
      }
      if (repeat) {
        return
      }
      if (id === 'KeyP' || id === 'Escape') {
        togglePause()
      }
      else if (id === 'Enter') {
        confirm()
      }
      else if (!paused && (battle.phase === 'ready' || battle.phase === 'playing') && (id === 'Space' || moves.includes(id))) {
        keys.add(id)
        battle.phase = 'playing'
        context.invalidate()
        if (id === 'Space') {
          battle.salvo = 3
        }
      }
    },
    suspend() {
      if (!paused) {
        togglePause()
      }
    },
    frame(seconds) {
      dx = stickXInput || Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
      dz = stickZInput || Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'))
      if (!view.visible) {
        renderer.render()
        return
      }
      if (!paused) {
        simulation.advance(seconds)
      }
      drawArena(battle, blocks.box)
      blocks.render()
      hud(battle, dx, dz, trigger !== undefined || keys.has('Space'), paused)
      renderer.render()
      if (!paused && battle.phase === 'playing') {
        context.invalidate()
      }
    },
    snapshot: () => ({ phase: battle.phase, score: battle.score }),
    dispose: blocks.dispose,
  }
}

export function createGame(canvas: CanvasTarget, context: MiniGameContext): Game {
  return createBattleGame(canvas, context, projectedBlocks)
}

export function createWebGame(canvas: CanvasTarget, context: MiniGameContext): Game {
  return createBattleGame(canvas, context, createWebBlocks)
}
