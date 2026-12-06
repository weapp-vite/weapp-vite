import type { CanvasPath2D, CanvasTarget, OffscreenCanvasOptions } from './canvas'
import type { MiniGameAccelerometerHost, MiniGameAccelerometerOptions } from './gameAccelerometer'
import type { MiniGameAudio, MiniGameAudioInterruptionHost, PlayMiniGameSound } from './gameAudio'
import type { LoadMiniGameFont, MiniGameFontLoader } from './gameFonts'
import type { MiniGameHapticsHost, VibrateMiniGame } from './gameHaptics'
import type { MiniGameAssets, MiniGameImage, MiniGameImageLoader } from './gameImages'
import type { GameTouch, MiniGameInputPhase, MiniGameTouchDetails, MiniGameTouchFrame } from './gameInput'
import type { LoadMiniGameJson, MiniGameFileSystemHost, MiniGameReadAssetText } from './gameJson'
import type { MiniGameKeyboardHost, MiniGameKeyEvent, MiniGameKeyPhase } from './gameKeys'
import type { CreateMiniGameSave, MiniGameStorage } from './gameSave'
import type { MiniGameShareCard, MiniGameShareHost } from './gameShare'
import type { LoadMiniGameSubpackage, MiniGameSubpackageHost } from './gameSubpackages'
import { sizeOffscreenCanvas, validBackingSize } from './canvas'
import { createGameAccelerometer } from './gameAccelerometer'
import { createGameAudio } from './gameAudio'
import { createGameFonts } from './gameFonts'
import { createGameHaptics } from './gameHaptics'
import { createGameImages } from './gameImages'
import { createGameInput } from './gameInput'
import { createGameJson, readNativeGameAssetText } from './gameJson'
import { createGameKeys } from './gameKeys'
import { createGameSaveFactory, resolveNativeStorage } from './gameSave'
import { createGameShare } from './gameShare'
import { createGameSubpackages } from './gameSubpackages'

export type { OffscreenCanvasOptions } from './canvas'
export type { CanvasCaptureOptions, CanvasCaptureTarget, CanvasFileOptions } from './canvasCapture'
export { captureCanvas } from './canvasCapture'
export type { MiniGameAcceleration, MiniGameAccelerationInterval, MiniGameAccelerometerHost, MiniGameAccelerometerOptions } from './gameAccelerometer'
export type { MiniGameAudio, MiniGameAudioInterruptionHost, MiniGameSoundOptions, PlayMiniGameSound } from './gameAudio'
export type { DragGestureOptions } from './gameDrag'
export { createDragGesture } from './gameDrag'
export type { LoadMiniGameFont, MiniGameFontLoader } from './gameFonts'
export type { MiniGameHapticsHost, MiniGameVibration, VibrateMiniGame } from './gameHaptics'
export type { MiniGameAssets, MiniGameImage, MiniGameImageLoader } from './gameImages'
export type { MiniGameInputPhase, MiniGameTouchDetails, MiniGameTouchFrame, MiniGameTouchPoint } from './gameInput'
export type { LoadMiniGameJson, MiniGameFileSystemHost, MiniGameReadAssetText } from './gameJson'
export type { MiniGameKeyboardHost, MiniGameKeyEvent, MiniGameKeyPhase, MiniGameNativeKeyEvent } from './gameKeys'
export type { PinchGestureOptions } from './gamePinch'
export { createPinchGesture } from './gamePinch'
export type { CreateMiniGameSave, MiniGameSave, MiniGameSaveOptions, MiniGameStorage } from './gameSave'
export type { MiniGameNativeShareCard, MiniGameShareCard } from './gameShare'
export type { LoadMiniGameSubpackage, MiniGameSubpackageHost, MiniGameSubpackageOptions, MiniGameSubpackageProgress } from './gameSubpackages'

/** 游戏逻辑坐标与对应的画布像素倍率。 */
export interface MiniGameViewport {
  width: number
  height: number
  pixelRatio: number
  topInset: number
  bottomInset: number
}

/** 微信小游戏原生进入参数；宿主支持的字段直接传给游戏。 */
export interface MiniGameEntry {
  readonly path?: string
  readonly scene?: number
  readonly query?: Readonly<Record<string, string>>
  readonly shareTicket?: string
  readonly chatType?: number
  readonly referrerInfo?: { readonly appId?: string, readonly extraData?: unknown }
}

/** 宿主内存告警。微信仅在 Android 上报告等级；其他宿主可省略。 */
export interface MiniGameMemoryWarning {
  readonly level?: number
}

/** 滚轮位置派发时使用游戏逻辑坐标，滚动量和时间戳保持宿主原值。 */
export interface MiniGameWheelEvent {
  readonly x: number
  readonly y: number
  readonly deltaX: number
  readonly deltaY: number
  readonly deltaZ: number
  readonly timeStamp: number
}

/** 由宿主驱动的小游戏，不包含玩法或存档约定。 */
export interface MiniGame {
  /** 默认为单主触点；开启后每个触点独立派发。 */
  multiTouch?: boolean
  /** 默认持续更新；无动画时可按需请求下一帧。 */
  frameMode?: 'continuous' | 'on-demand'
  resize: (viewport: MiniGameViewport) => void
  /** 由宿主逐个传入逻辑坐标及触点详情。 */
  input?: (kind: MiniGameInputPhase, x: number, y: number, pointerId: number, touch?: MiniGameTouchDetails) => void
  /** 一次收到整批逻辑触点，可与 input 共用同一组宿主监听；开启 multiTouch 接收多个触点。 */
  touchInput?: (frame: MiniGameTouchFrame) => void
  /** 可选 PC 物理键盘输入；切后台会取消仍按住的键。 */
  keyInput?: (kind: MiniGameKeyPhase, event: MiniGameKeyEvent) => void
  /** 可选 PC 滚轮输入；不合成触点或决定缩放、滚动等行为。 */
  wheelInput?: (event: MiniGameWheelEvent) => void
  /** 可选三轴加速度；仅在前台采样，不自动驱动动画或合成触摸。 */
  accelerometer?: MiniGameAccelerometerOptions
  /** 在首帧前或从后台回到前台时接收进入参数；不使用时可省略。 */
  enter?: (entry: MiniGameEntry | undefined, reason: 'start' | 'resume') => void
  /** 玩家点击宿主转发菜单时生成卡片；菜单可见性由项目自行配置。 */
  share?: () => MiniGameShareCard | undefined
  /** 可在前台和后台收到；资源降级由游戏自行决定。 */
  memoryWarning?: (warning: MiniGameMemoryWarning) => void
  frame: (seconds: number) => void
  dispose?: () => void
}

/** 游戏实例的画布、素材、音效、触感与本地存档服务。 */
export interface MiniGameContext extends MiniGameAssets {
  /** 按需创建离屏画布；类型只传给自定义工厂。不可用、分配失败或游戏已停止时返回 undefined。 */
  createOffscreenCanvas: (options?: OffscreenCanvasOptions) => CanvasTarget | undefined
  /** 创建宿主的原生 Canvas 路径；不支持或游戏已停止时返回 undefined。 */
  createPath2D: () => CanvasPath2D | undefined
  loadJson: LoadMiniGameJson
  loadFont: LoadMiniGameFont
  /** 加载并执行小游戏分包；同一名称或路径的并发请求共享结果。 */
  loadSubpackage: LoadMiniGameSubpackage
  playSound: PlayMiniGameSound
  vibrate: VibrateMiniGame
  createSave: CreateMiniGameSave
  /** 请求下一帧；一帧内多次调用只排队一次。 */
  invalidate: () => void
}

/** 用屏幕画布以及当前游戏的服务初始化小游戏。 */
export type CreateMiniGame = (canvas: CanvasTarget, context: MiniGameContext) => MiniGame

type TouchCallback = (event: GameTouch) => void
type ShowCallback = (entry?: MiniGameEntry) => void
type MemoryWarningCallback = (warning?: MiniGameMemoryWarning) => void

/** 小游戏所需的画布、窗口和事件接口。窗口尺寸监听需要成对提供。 */
export interface MiniGameHost extends MiniGameAccelerometerHost, MiniGameAudioInterruptionHost, MiniGameFileSystemHost, MiniGameHapticsHost, MiniGameKeyboardHost, MiniGameShareHost, MiniGameSubpackageHost {
  /** 遵循微信约定：首次创建屏幕画布，后续创建离屏画布。 */
  createCanvas?: () => CanvasTarget
  /** 微信小游戏的 wx.createPath2D；没有路径支持的宿主可省略。 */
  createPath2D?: MiniGameContext['createPath2D']
  /** 微信小游戏的宿主级渲染帧率设置，可省略。 */
  setPreferredFramesPerSecond?: (fps: number) => void
  /** 不加载图片的宿主可省略。 */
  createImage?: () => MiniGameImage
  /** 微信小游戏的本地字体加载器。自定义宿主也可以异步返回字体名。 */
  loadFont?: MiniGameFontLoader
  /** 不使用 playSound 的宿主可省略。 */
  createInnerAudioContext?: () => MiniGameAudio
  getStorageSync?: MiniGameStorage['get']
  setStorageSync?: MiniGameStorage['set']
  removeStorageSync?: MiniGameStorage['remove']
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
  onTouchEnd: (callback: TouchCallback) => void
  offTouchEnd: (callback: TouchCallback) => void
  onTouchCancel: (callback: TouchCallback) => void
  offTouchCancel: (callback: TouchCallback) => void
  /** 成对提供；宿主以窗口坐标上报原生滚轮位置。 */
  onWheel?: (listener: (event: MiniGameWheelEvent) => void) => void
  offWheel?: (listener: (event: MiniGameWheelEvent) => void) => void
  getEnterOptionsSync?: () => MiniGameEntry | undefined
  getLaunchOptionsSync?: () => MiniGameEntry | undefined
  onShow: (callback: ShowCallback) => void
  offShow: (callback: ShowCallback) => void
  onHide: (callback: () => void) => void
  offHide: (callback: () => void) => void
  onWindowResize?: (callback: () => void) => void
  offWindowResize?: (callback: () => void) => void
  /** 成对提供；缺少移除接口时不会注册内存告警。 */
  onMemoryWarning?: (callback: MemoryWarningCallback) => void
  offMemoryWarning?: (callback: MemoryWarningCallback) => void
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
  /** 复用调用方创建的屏幕画布；默认不再调用宿主的 createCanvas。 */
  canvas?: CanvasTarget
  /** 保留无参调用的离屏画布工厂；传入 canvas 时也可单独提供。 */
  createOffscreenCanvas?: () => CanvasTarget | undefined
  /** 接收完整离屏请求的工厂。若同时提供，优先于无参工厂。 */
  offscreenCanvasFactory?: MiniGameContext['createOffscreenCanvas']
  /** 仅替换 JSON 素材的文本来源，不改变其他宿主能力。 */
  readAssetText?: MiniGameReadAssetText
  /** 仅替换解码后的图片来源；去重、缓存与游戏生命周期不变。 */
  loadImage?: MiniGameImageLoader
  /** 仅覆盖字体加载来源；不改变图片、文本或其他宿主服务。 */
  loadFont?: MiniGameFontLoader
  /** 不替换其他小游戏能力，仅替换本地存档的后端。 */
  storage?: MiniGameStorage
  /** 默认使用小游戏宿主的动画帧与 Date.now。 */
  clock?: MiniGameClock
  /** 使用原生时钟时向宿主请求的帧率（1–60）；默认不改动宿主。 */
  preferredFrameRate?: number
  /** 传给 frame 的秒数上限；默认 0.05，并容纳低帧率下的一帧。Infinity 表示不截断。 */
  maxFrameDelta?: number
  /** 是否自动处理 playSound 的系统音频中断。默认开启；自管音频时可关闭。 */
  manageAudioInterruption?: boolean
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
  canvas,
  createOffscreenCanvas,
  offscreenCanvasFactory,
  readAssetText = path => readNativeGameAssetText(host, path),
  loadImage,
  loadFont,
  storage,
  clock = nativeClock,
  preferredFrameRate,
  maxFrameDelta,
  manageAudioInterruption = true,
  minContentHeight = 480,
  maxPixelRatio = 2,
}: MiniGameOptions = {}): () => void {
  if (preferredFrameRate !== undefined && !(preferredFrameRate >= 1 && preferredFrameRate <= 60)) {
    throw new RangeError('preferredFrameRate must be between 1 and 60')
  }
  const frameInterval = preferredFrameRate === undefined ? 0 : Math.ceil(1000 / preferredFrameRate) / 1000
  const deltaLimit = maxFrameDelta ?? Math.max(0.05, frameInterval)
  if (!(deltaLimit > 0)) {
    throw new RangeError('maxFrameDelta must be positive')
  }
  const images = createGameImages((src) => {
    if (!host.createImage) {
      throw new Error(`Mini-game host does not provide createImage: ${src}`)
    }
    return host.createImage()
  }, loadImage)
  const subpackages = createGameSubpackages(host)
  const json = createGameJson(readAssetText)
  const fonts = createGameFonts(loadFont ?? host.loadFont?.bind(host))
  function disposeAssets() {
    fonts.dispose()
    json.dispose()
    subpackages.dispose()
    images.dispose()
  }
  let state: 'starting' | 'hidden' | 'running' | 'stopped' = 'starting'
  let startupEntry: MiniGameEntry | undefined
  let frameId: number | undefined
  let lastFrame: number | undefined
  const isStopped = () => state === 'stopped'
  const audio = createGameAudio(
    () => host.createInnerAudioContext?.(),
    () => state === 'running',
    manageAudioInterruption && host.createInnerAudioContext ? host : undefined,
  )
  const createSave = createGameSaveFactory(() => storage ??= resolveNativeStorage(host))
  let game: MiniGame
  const frames = {
    invalidate() {
      if (state === 'running' && frameId === undefined) {
        frameId = clock.request(frames.tick)
      }
    },
    tick() {
      frameId = undefined
      if (state !== 'running') {
        return
      }
      const now = clock.now()
      const seconds = lastFrame === undefined ? 0 : Math.max(0, Math.min(deltaLimit, (now - lastFrame) / 1000))
      lastFrame = now
      try {
        game.frame(seconds)
      }
      catch (error) {
        frames.cancel()
        throw error
      }
      if (game.frameMode !== 'on-demand') {
        frames.invalidate()
      }
      if (frameId === undefined) {
        lastFrame = undefined
      }
    },
    cancel() {
      lastFrame = undefined
      if (frameId !== undefined) {
        clock.cancel(frameId)
        frameId = undefined
      }
    },
  }

  try {
    const screenCanvas = canvas ?? host.createCanvas?.()
    if (!screenCanvas) {
      throw new Error('Mini-game requires a screen canvas; supply one or provide host.createCanvas')
    }
    game = create(screenCanvas, {
      createOffscreenCanvas(options) {
        const width = options?.width
        const height = options?.height
        if (isStopped() || !validBackingSize(width, height)) {
          return
        }
        try {
          let offscreen: CanvasTarget | undefined
          if (offscreenCanvasFactory) {
            offscreen = offscreenCanvasFactory(options)
          }
          else if (createOffscreenCanvas) {
            offscreen = createOffscreenCanvas()
          }
          else if (canvas === undefined) {
            offscreen = host.createCanvas?.()
          }
          if (!offscreen || offscreen === screenCanvas || isStopped()) {
            return
          }
          const sized = sizeOffscreenCanvas(offscreen, width, height)
          return isStopped() ? undefined : sized
        }
        catch {
          return undefined
        }
      },
      createPath2D: () => isStopped() ? undefined : host.createPath2D?.(),
      ...images.assets,
      loadJson: json.loadJson,
      loadFont: fonts.loadFont,
      loadSubpackage: subpackages.loadSubpackage,
      playSound: audio.playSound,
      vibrate: createGameHaptics(host, () => state === 'running'),
      createSave,
      invalidate: frames.invalidate,
    })
  }
  catch (error) {
    state = 'stopped'
    try {
      disposeAssets()
    }
    catch {
      // 清理失败不替换创建游戏时的原始错误。
    }
    throw error
  }
  const watchResize = Boolean(host.onWindowResize && host.offWindowResize)
  let viewport: MiniGameViewport | undefined
  let scale = 1
  const input = game.input || game.touchInput
    ? createGameInput({
        host,
        multiTouch: game.multiTouch ?? false,
        isRunning: () => state === 'running',
        getScale: () => scale,
        emit: game.input?.bind(game),
        emitTouch: game.touchInput?.bind(game),
      })
    : undefined
  const keys = game.keyInput && createGameKeys(host, () => state === 'running', game.keyInput.bind(game))
  const accelerometer = game.accelerometer && createGameAccelerometer(host, game.accelerometer)
  const share = game.share && createGameShare(host, () => state === 'running' ? game.share?.() : undefined)
  const wheelInput = game.wheelInput?.bind(game)
  let detachWheel: (() => void) | undefined
  function onWheel(event: MiniGameWheelEvent) {
    if (state !== 'running' || !wheelInput) {
      return
    }
    const { x, y, deltaX, deltaY, deltaZ, timeStamp } = event
    wheelInput({ x: x / scale, y: y / scale, deltaX, deltaY, deltaZ, timeStamp })
  }

  let watchingMemory = false
  function onMemoryWarning(warning?: MiniGameMemoryWarning) {
    if (state === 'running' || state === 'hidden') {
      game.memoryWarning?.(warning ?? {})
    }
  }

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
    // 新布局会改变坐标空间；不把上一次触点接到新布局上的拖动。
    input?.cancel()
    frames.invalidate()
  }

  function activate(reason: 'start' | 'resume', entry?: MiniGameEntry) {
    if (state === 'hidden') {
      state = 'running'
      resize()
      game.enter?.(entry, reason)
      accelerometer?.setActive(state === 'running')
      frames.invalidate()
    }
  }

  function onShow(entry?: MiniGameEntry) {
    if (state === 'starting') {
      startupEntry = entry
    }
    else {
      activate('resume', entry)
    }
  }

  function onHide() {
    if (state === 'running') {
      state = 'hidden'
      accelerometer?.setActive(false)
      frames.cancel()
      audio.stopAll()
      try {
        input?.cancel()
      }
      finally {
        keys?.cancel()
      }
    }
  }

  function stop() {
    if (state === 'stopped') {
      return
    }
    state = 'stopped'
    try {
      disposeAssets()
    }
    finally {
      accelerometer?.dispose()
      try {
        frames.cancel()
      }
      finally {
        audio.dispose()
      }
      if (watchResize) {
        host.offWindowResize?.(resize)
      }
      if (watchingMemory) {
        host.offMemoryWarning?.(onMemoryWarning)
      }
      input?.detach()
      keys?.detach()
      share?.detach()
      host.offHide(onHide)
      host.offShow(onShow)
      try {
        game.dispose?.()
      }
      finally {
        detachWheel?.()
      }
    }
  }

  try {
    audio.attach()
    host.onShow(onShow)
    host.onHide(onHide)
    input?.attach()
    share?.attach()
    if (watchResize) {
      host.onWindowResize?.(resize)
    }
    const entry = game.enter ? host.getEnterOptionsSync?.() ?? startupEntry ?? host.getLaunchOptionsSync?.() : undefined
    startupEntry = undefined
    state = 'hidden'
    activate('start', entry)
    keys?.attach()
    if (game.memoryWarning && host.onMemoryWarning && host.offMemoryWarning) {
      watchingMemory = true
      host.onMemoryWarning(onMemoryWarning)
    }
    if (wheelInput) {
      const { onWheel: register, offWheel: unregister } = host
      if (register && unregister) {
        const detach = () => unregister.call(host, onWheel)
        try {
          register.call(host, onWheel)
        }
        catch (error) {
          try {
            detach()
          }
          catch {
            // 注册可能尚未添加回调；解绑失败不替换注册错误或阻止其余清理。
          }
          throw error
        }
        detachWheel = detach
      }
    }
    if (preferredFrameRate !== undefined && clock === nativeClock) {
      host.setPreferredFramesPerSecond?.(preferredFrameRate)
    }
    return stop
  }
  catch (error) {
    try {
      stop()
    }
    catch {
      // 保留阻止启动的原始错误，而不是随后的清理错误。
    }
    throw error
  }
}
