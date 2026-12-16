import type { HitTarget2D } from '@wevu/pixijs/2d'
import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game } from '../types'
import type { Manifest, Port } from './fleet/harbor'
import type { Actions, Art } from './fleet/paint'
import { createRenderer2D } from '@wevu/pixijs/2d'
import { createFlickGesture, createTapGesture, getViewportContent } from '@wevu/pixijs/game'
import { createDeparture } from './fleet/departure'
import { harbor } from './fleet/harbor'
import { deep } from './fleet/paint'
import { createSea, curtain } from './fleet/sea'
import { Voyage } from './fleet/voyage'

const directions: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
}

export function createGame(canvas: CanvasTarget, context: MiniGameContext): Game {
  const renderer = createRenderer2D(canvas)
  const background = renderer.stage.rect({ width: 0, height: 0, color: deep })
  const stage = renderer.stage.group({ clipRect: { width: 360, height: 696 } })
  const state: Manifest = { stage: 0, region: 0, cleared: 0, captain: 0, escort: 0, formation: 0, canSave: true }
  const progress = context.createSave('fleet:cleared', {
    decode: value => (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100 ? value : undefined),
    onError: () => {
      state.canSave = false
    },
  })
  state.cleared = progress.read() ?? 0
  let root = stage.group()
  let overlay = stage.group()
  const controls: Actions = new Map()
  const dialogs: Actions = new Map()
  let art: Art
  let port: Port | undefined
  let chartOrigin: Port = 'home'
  let voyage: Voyage | undefined
  let drawSea: (() => void) | undefined
  let paused = false
  let departure: ReturnType<typeof createDeparture> | undefined = createDeparture(root, controls, context)
  let steering: number | undefined
  const keys = new Set<string>()
  const point = { x: 0, y: 0 }
  const flick = createFlickGesture({ onFlick: (dx, dy) => voyage?.dash(dx, dy) })

  function sailing() {
    return voyage?.phase === 'sailing' && !paused
  }
  function actions() {
    return voyage && !sailing() ? dialogs : controls
  }
  const tap = createTapGesture<HitTarget2D>({
    pick: (x, y) => renderer.stage.hitTest(x, y, node => actions().has(node)),
    onPressChange(node, pressed) {
      node.alpha = pressed ? 0.68 : 1
      context.invalidate()
    },
    onTap: node => actions().get(node)?.(),
  })

  function clearInput() {
    keys.clear()
    steering = undefined
    flick.reset()
  }
  function clearOverlay() {
    clearInput()
    stage.removeChild(overlay)
    overlay = stage.group()
    dialogs.clear()
    context.invalidate()
  }
  function clearScene() {
    controls.clear()
    stage.removeChild(root)
    root = stage.group()
    clearOverlay()
    paused = false
    voyage = undefined
    drawSea = undefined
    port = undefined
  }
  const commands = {
    show(screen: Port) {
      if (screen === 'chart' && port && port !== 'chart') {
        chartOrigin = port
        state.region = Math.floor(state.stage / 20)
      }
      clearScene()
      port = screen
      if (screen === 'home') {
        state.stage = Math.min(state.cleared, 99)
        state.region = Math.floor(state.stage / 20)
      }
      harbor(root, art, controls, state, screen, commands.show, commands.launch, commands.back)
    },
    back() {
      commands.show(port === 'chart' ? chartOrigin : 'home')
    },
    home: () => commands.show('home'),
    crew: () => commands.show('crew'),
    launch() {
      clearScene()
      voyage = new Voyage(state.stage, state.captain, state.escort, state.formation)
      drawSea = createSea(root, art, controls, voyage, state.stage, state.escort, commands.pause)
    },
    choose(index: number) {
      if (voyage?.phase === 'choice' && (index === 1 || voyage.repairPreview.damaged > 0)) {
        voyage.choose(index)
        clearOverlay()
      }
    },
    next() {
      state.stage++
      state.region = Math.floor(state.stage / 20)
      commands.crew()
    },
    refreshDialog() {
      clearOverlay()
      if (!voyage || sailing()) {
        return
      }
      if (voyage.phase === 'won' && state.stage >= state.cleared) {
        state.cleared = state.stage + 1
        if (state.canSave) {
          state.canSave = progress.write(state.cleared)
        }
      }
      curtain(overlay, art, dialogs, voyage, state.stage, commands, state.canSave)
    },
    pause() {
      if (voyage?.phase !== 'sailing') {
        return
      }
      paused = !paused
      commands.refreshDialog()
    },
  }
  const { show, launch, pause, choose, next, refreshDialog } = commands

  return {
    multiTouch: true,
    frameMode: 'on-demand',
    resize(viewport) {
      const area = getViewportContent(viewport)
      renderer.resize(viewport.width, viewport.height, viewport.pixelRatio)
      background.width = viewport.width
      background.height = viewport.height
      const scale = Math.min(area.width / 360, area.height / 696)
      stage.visible = scale > 0
      stage.scaleX = stage.scaleY = scale
      stage.x = area.x + (area.width - 360 * scale) / 2
      stage.y = area.y + (area.height - 696 * scale) / 2
      clearInput()
    },
    input(kind, x, y, id, detail) {
      if (!stage.visible || !stage.toLocal(x, y, point)) {
        return
      }
      if (kind === 'start' && sailing() && steering === undefined && point.x >= 0 && point.x <= 360 && point.y >= 72 && point.y < 585) {
        steering = id
        keys.clear()
      }
      if (id !== steering || !voyage) {
        tap(kind, x, y, id, detail)
        return
      }
      if (kind === 'start' || kind === 'move') {
        voyage.move(point.x, point.y)
      }
      flick(kind, point.x, point.y, id, detail)
      if (kind === 'end' || kind === 'cancel') {
        steering = undefined
        if (kind === 'cancel') {
          voyage.target = undefined
        }
      }
    },
    keyInput(kind, { code, repeat }) {
      if (!code) {
        return
      }
      if (kind !== 'down') {
        keys.delete(code)
        return
      }
      if (repeat) {
        return
      }
      if (port) {
        if (code === 'Escape') {
          commands.back()
        }
        else if (code === 'Enter') {
          if (port === 'crew') {
            launch()
          }
          else {
            show('crew')
          }
        }
        else if (code === 'KeyM') {
          show('chart')
        }
        return
      }
      if (!voyage) {
        return
      }
      if (code === 'KeyP' || code === 'Escape') {
        pause()
      }
      else if (sailing()) {
        if (Object.prototype.hasOwnProperty.call(directions, code)) {
          keys.add(code)
        }
        if (code === 'KeyF') {
          voyage.formation = (voyage.formation + 1) % 3
        }
        if (code === 'Space') {
          voyage.protect()
        }
        if (code === 'ShiftLeft' || code === 'ShiftRight') {
          voyage.dash(0, 0)
        }
      }
      else if (voyage.phase === 'choice') {
        if (code === 'Digit1' || code === 'Digit2') {
          choose(code === 'Digit1' ? 0 : 1)
        }
      }
      else if (code === 'Enter') {
        if (paused) {
          pause()
        }
        else if (voyage.phase === 'won' && state.stage < 99) {
          next()
        }
        else {
          launch()
        }
      }
    },
    suspend() {
      if (sailing()) {
        pause()
      }
    },
    frame(seconds) {
      if (departure) {
        const loaded = departure(seconds)
        if (loaded) {
          departure = undefined
          art = loaded
          show('home')
        }
      }
      if (voyage && sailing()) {
        if (keys.size && voyage.dashCD < 2.82) {
          let dx = 0
          let dy = 0
          for (const key of keys) {
            dx += directions[key][0]
            dy += directions[key][1]
          }
          voyage.move(voyage.leader.x + dx * 10, voyage.leader.y + dy * 10)
        }
        voyage.step(seconds)
        if (voyage.phase !== 'sailing') {
          refreshDialog()
        }
        else {
          context.invalidate()
        }
      }
      drawSea?.()
      renderer.render()
    },
    snapshot() {
      const phase = voyage?.phase
      return { phase: !phase ? 'ready' : phase === 'choice' || phase === 'sailing' ? 'playing' : phase, score: voyage?.kills ?? 0 }
    },
  }
}
