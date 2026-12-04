import type { CanvasTarget } from './canvas'

/** 游戏逻辑坐标与对应的画布像素倍率。 */
export interface MiniGameViewport {
  width: number
  height: number
  pixelRatio: number
  topInset: number
  bottomInset: number
}

/** 由宿主驱动的小游戏，不包含玩法或存档约定。 */
export interface MiniGame {
  resize: (viewport: MiniGameViewport) => void
  input: (kind: 'start' | 'move', x: number, y: number) => void
  frame: (seconds: number) => void
  dispose?: () => void
}

/** 用宿主创建的屏幕画布初始化小游戏。 */
export type CreateMiniGame = (canvas: CanvasTarget) => MiniGame

interface TouchPoint { clientX: number, clientY: number }
interface GameTouch {
  touches: readonly TouchPoint[]
  changedTouches: readonly TouchPoint[]
}
type TouchCallback = (event: GameTouch) => void

/** 小游戏所需的画布、窗口和事件接口。窗口尺寸监听需要成对提供。 */
export interface MiniGameHost {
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
}

/** 毫秒时钟，以及异步、可取消的单次动画帧调度。 */
export interface MiniGameClock {
  now: () => number
  request: (callback: () => void) => number
  cancel: (id: number) => void
}

export interface MiniGameOptions {
  /** 默认使用微信小游戏的 wx 接口。 */
  host?: MiniGameHost
  /** 默认使用小游戏宿主的动画帧与 Date.now。 */
  clock?: MiniGameClock
  /** 安全区内的最小逻辑高度，默认 480；设为 0 不放大逻辑坐标。 */
  minContentHeight?: number
  /** 屏幕画布的最大像素倍率，默认 2。 */
  maxPixelRatio?: number
}

declare const wx: MiniGameHost

const nativeClock: MiniGameClock = {
  now: Date.now,
  request: callback => requestAnimationFrame(callback),
  cancel: id => cancelAnimationFrame(id),
}

/** 创建屏幕画布并启动小游戏；切到后台会暂停，返回的停止函数可重复调用。 */
export function startMiniGame(create: CreateMiniGame, {
  host = wx,
  clock = nativeClock,
  minContentHeight = 480,
  maxPixelRatio = 2,
}: MiniGameOptions = {}): () => void {
  const game = create(host.createCanvas())
  const watchResize = Boolean(host.onWindowResize && host.offWindowResize)
  let state: 'hidden' | 'running' | 'stopped' = 'hidden'
  let frameId: number | undefined
  let lastFrame: number | undefined
  let viewport: MiniGameViewport | undefined
  let scale = 1

  function readViewport(): MiniGameViewport {
    const info = host.getWindowInfo()
    const screenTop = info.screenTop ?? 0
    const safeBottom = info.safeArea?.bottom ?? screenTop + info.windowHeight
    return {
      width: info.windowWidth,
      height: info.windowHeight,
      pixelRatio: Math.min(info.pixelRatio, maxPixelRatio),
      topInset: Math.max(44, (info.safeArea?.top ?? info.statusBarHeight ?? 0) - screenTop, (host.getMenuButtonBoundingClientRect?.().bottom ?? 0) - screenTop + 8),
      bottomInset: Math.max(12, screenTop + info.windowHeight - safeBottom),
    }
  }

  function resize() {
    if (state === 'stopped') {
      return
    }
    const next = readViewport()
    if (viewport && viewport.width === next.width && viewport.height === next.height
      && viewport.pixelRatio === next.pixelRatio && viewport.topInset === next.topInset
      && viewport.bottomInset === next.bottomInset) {
      return
    }
    // 矮屏上放大逻辑布局，不改变画布的物理像素尺寸。
    scale = Math.min(1, Math.max(1, next.height - next.topInset - next.bottomInset) / minContentHeight)
    game.resize({
      width: next.width / scale,
      height: next.height / scale,
      pixelRatio: next.pixelRatio * scale,
      topInset: next.topInset / scale,
      bottomInset: next.bottomInset / scale,
    })
    viewport = next
  }

  function scheduleFrame(callback: () => void) {
    if (state === 'running' && frameId === undefined) {
      frameId = clock.request(callback)
    }
  }

  function tick() {
    frameId = undefined
    if (state !== 'running') {
      return
    }
    const now = clock.now()
    const seconds = lastFrame === undefined ? 0 : Math.max(0, Math.min(0.05, (now - lastFrame) / 1000))
    lastFrame = now
    game.frame(seconds)
    scheduleFrame(tick)
  }

  function onShow() {
    if (state === 'hidden') {
      state = 'running'
      resize()
      scheduleFrame(tick)
    }
  }

  function cancelFrame() {
    lastFrame = undefined
    if (frameId !== undefined) {
      clock.cancel(frameId)
      frameId = undefined
    }
  }

  function onHide() {
    if (state === 'running') {
      state = 'hidden'
      cancelFrame()
    }
  }

  function input(kind: 'start' | 'move', { changedTouches }: GameTouch) {
    const touch = changedTouches[0]
    if (state === 'running' && touch) {
      game.input(kind, touch.clientX / scale, touch.clientY / scale)
    }
  }
  const onStart: TouchCallback = event => input('start', event)
  const onMove: TouchCallback = event => input('move', event)

  function stop() {
    if (state === 'stopped') {
      return
    }
    state = 'stopped'
    cancelFrame()
    if (watchResize) {
      host.offWindowResize?.(resize)
    }
    host.offTouchMove(onMove)
    host.offTouchStart(onStart)
    host.offHide(onHide)
    host.offShow(onShow)
    game.dispose?.()
  }

  try {
    host.onShow(onShow)
    host.onHide(onHide)
    host.onTouchStart(onStart)
    host.onTouchMove(onMove)
    if (watchResize) {
      host.onWindowResize?.(resize)
    }
    onShow()
    return stop
  }
  catch (error) {
    stop()
    throw error
  }
}
