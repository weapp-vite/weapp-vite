import type { CanvasTarget, CreateGame, Viewport } from './types'

interface TouchPoint { clientX: number, clientY: number }

interface GameTouch {
  touches: readonly TouchPoint[]
  changedTouches: readonly TouchPoint[]
}

type TouchCallback = (event: GameTouch) => void

export interface GameHost {
  createCanvas: () => CanvasTarget
  getWindowInfo: () => {
    windowWidth: number
    windowHeight: number
    pixelRatio: number
    statusBarHeight?: number
    screenTop?: number
    safeArea?: { top: number, bottom: number }
  }
  getMenuButtonBoundingClientRect?: () => { bottom: number }
  onTouchStart: (callback: TouchCallback) => void
  offTouchStart: (callback: TouchCallback) => void
  onTouchMove: (callback: TouchCallback) => void
  offTouchMove: (callback: TouchCallback) => void
  onShow: (callback: () => void) => void
  offShow: (callback: () => void) => void
  onHide: (callback: () => void) => void
  offHide: (callback: () => void) => void
  onWindowResize?: (callback: () => void) => void
  offWindowResize?: (callback: () => void) => void
  showModal: (options: { title: string, content: string, showCancel: boolean }) => void
}

interface Animation {
  now: () => number
  request: (callback: () => void) => number
  cancel: (id: number) => void
}

/** 第一张画布必须是屏幕画布；切到后台时不推进游戏时间。 */
export function runGame(createGame: CreateGame, host: GameHost, animation: Animation) {
  const game = createGame(host.createCanvas())
  let running = false
  let frameId: number | undefined
  let lastFrame: number | undefined
  let viewport: Viewport | undefined
  let scale = 1

  function readViewport(): Viewport {
    const info = host.getWindowInfo()
    const screenTop = info.screenTop ?? 0
    const safeBottom = info.safeArea?.bottom ?? screenTop + info.windowHeight
    return {
      width: info.windowWidth,
      height: info.windowHeight,
      pixelRatio: Math.min(info.pixelRatio, 2),
      topInset: Math.max(44, (info.safeArea?.top ?? info.statusBarHeight ?? 0) - screenTop, (host.getMenuButtonBoundingClientRect?.().bottom ?? 0) - screenTop + 8),
      bottomInset: Math.max(12, screenTop + info.windowHeight - safeBottom),
    }
  }

  function resize() {
    const next = readViewport()
    if (viewport && viewport.width === next.width && viewport.height === next.height
      && viewport.pixelRatio === next.pixelRatio && viewport.topInset === next.topInset
      && viewport.bottomInset === next.bottomInset) {
      return
    }
    // 矮屏上保留完整棋盘和底部操作；画布物理像素不随逻辑坐标缩放改变。
    scale = Math.min(1, Math.max(1, next.height - next.topInset - next.bottomInset) / 480)
    game.resize({
      width: next.width / scale,
      height: next.height / scale,
      pixelRatio: next.pixelRatio * scale,
      topInset: next.topInset / scale,
      bottomInset: next.bottomInset / scale,
    })
    viewport = next
  }

  function tick() {
    frameId = undefined
    if (!running) {
      return
    }
    const now = animation.now()
    const seconds = lastFrame === undefined ? 0 : Math.max(0, Math.min(0.05, (now - lastFrame) / 1000))
    lastFrame = now
    game.frame(seconds)
    frameId = animation.request(tick)
  }

  function onShow() {
    if (!running) {
      resize()
      running = true
      frameId = animation.request(tick)
    }
  }

  function onHide() {
    running = false
    lastFrame = undefined
    if (frameId !== undefined) {
      animation.cancel(frameId)
      frameId = undefined
    }
  }

  const input = (kind: 'start' | 'move', { changedTouches }: GameTouch) => {
    const touch = changedTouches[0]
    if (running && touch) {
      game.input(kind, touch.clientX / scale, touch.clientY / scale)
    }
  }
  const onStart: TouchCallback = event => input('start', event)
  const onMove: TouchCallback = event => input('move', event)

  try {
    onShow()
  }
  catch (error) {
    game.dispose?.()
    throw error
  }
  host.onShow(onShow)
  host.onHide(onHide)
  host.onTouchStart(onStart)
  host.onTouchMove(onMove)
  host.onWindowResize?.(resize)

  return () => {
    onHide()
    host.offWindowResize?.(resize)
    host.offTouchMove(onMove)
    host.offTouchStart(onStart)
    host.offHide(onHide)
    host.offShow(onShow)
    game.dispose?.()
  }
}
