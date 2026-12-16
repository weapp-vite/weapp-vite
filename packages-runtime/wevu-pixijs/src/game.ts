import type { CanvasPath2D, CanvasTarget, OffscreenCanvasOptions } from './canvas'
import type { MiniGameAccelerometerHost, MiniGameAccelerometerOptions } from './gameAccelerometer'
import type { LoadMiniGameBytes, LoadMiniGameJson, MiniGameAssetReadOptions, MiniGameFileSystemHost, MiniGameReadAssetBytes, MiniGameReadAssetText } from './gameAssetFiles'
import type { MiniGameAssetSource } from './gameAssetSource'
import type { MiniGameAudio, MiniGameAudioInterruptionHost, PlayMiniGameSound } from './gameAudio'
import type { LoadMiniGameBundle } from './gameBundles'
import type { DownloadMiniGameAsset, MiniGameDownloadHost } from './gameDownloads'
import type { LoadMiniGameFont, MiniGameFontLoader } from './gameFonts'
import type { MiniGameGamepadHost, MiniGameGamepads, ReadMiniGameGamepads } from './gameGamepads'
import type { MiniGameHapticsHost, VibrateMiniGame } from './gameHaptics'
import type { ImageCacheOptions, MiniGameAssets, MiniGameImage, MiniGameImageLoader } from './gameImages'
import type { GameTouch, MiniGameInputPhase, MiniGameTouchDetails, MiniGameTouchFrame } from './gameInput'
import type { MiniGameKeyboardHost, MiniGameKeyEvent, MiniGameKeyPhase } from './gameKeys'
import type { MiniGameMouseHost, MiniGameMouseInput, MiniGameWheelEvent } from './gameMouse'
import type { MiniGameNetworkHost } from './gameNetwork'
import type { CreateMiniGameSave, MiniGameStorage } from './gameSave'
import type { MiniGameScreenAwakeHost } from './gameScreenAwake'
import type { MiniGameShareCard, MiniGameShareHost } from './gameShare'
import type { LoadMiniGameSubpackage, MiniGameSubpackageHost } from './gameSubpackages'
import type { MiniGameMenuButtonRect, MiniGameViewport, MiniGameWindowInfo, ResolveMiniGameLayout } from './gameViewport'
import { createElapsedTimeReader, finiteAnimationTime, frameOwnerActive } from './animationClock'
import { sizeOffscreenCanvas, validBackingSize } from './canvas'
import { createGameAccelerometer } from './gameAccelerometer'
import { createGameAssetFiles } from './gameAssetFiles'
import { createDownloadedGameAssetReader } from './gameAssetSource'
import { createGameAudio } from './gameAudio'
import { createGameBundles } from './gameBundles'
import { createGameDownloads } from './gameDownloads'
import { createGameFonts } from './gameFonts'
import { createGamepadReader } from './gameGamepads'
import { createGameHaptics } from './gameHaptics'
import { createGameImages } from './gameImages'
import { createGameInput } from './gameInput'
import { createGameKeys } from './gameKeys'
import { createGameMouse } from './gameMouse'
import { createGameNetwork } from './gameNetwork'
import { createGameSaveFactory, resolveNativeStorage } from './gameSave'
import { createGameScreenAwake } from './gameScreenAwake'
import { createGameShare } from './gameShare'
import { createGameSubpackages } from './gameSubpackages'
import { readGameLayout, sameGameInputLayout, toGameViewport } from './gameViewport'

export type { OffscreenCanvasOptions } from './canvas'
export type { CanvasBlobCaptureOptions, CanvasCaptureOptions, CanvasCaptureTarget, CanvasDataUrlCaptureOptions, CanvasFileOptions } from './canvasCapture'
export { captureCanvas } from './canvasCapture'
export type { MiniGameAcceleration, MiniGameAccelerationInterval, MiniGameAccelerometerHost, MiniGameAccelerometerOptions } from './gameAccelerometer'
export type { LoadMiniGameBytes, LoadMiniGameJson, MiniGameAssetByteRange, MiniGameAssetBytesOptions, MiniGameAssetReadOptions, MiniGameFileSystemHost, MiniGameReadAssetBytes, MiniGameReadAssetText } from './gameAssetFiles'
export type { MiniGameAssetSource } from './gameAssetSource'
export type { MiniGameAudio, MiniGameAudioInterruptionHost, MiniGameSoundOptions, PlayMiniGameSound } from './gameAudio'
export type { LoadMiniGameBundle, MiniGameBundleOptions } from './gameBundles'
export type { DownloadMiniGameAsset, MiniGameDownloadHost, MiniGameDownloadOptions, MiniGameDownloadProgress, MiniGameDownloadSignal } from './gameDownloads'
export { MiniGameDownloadHttpError } from './gameDownloads'
export type { DragGestureOptions } from './gameDrag'
export { createDragGesture } from './gameDrag'
export type { FixedStep, FixedStepOptions } from './gameFixedStep'
export { createFixedStep } from './gameFixedStep'
export type { LoadMiniGameFont, MiniGameFontLoader } from './gameFonts'
export type { MiniGameGamepad, MiniGameGamepadButton, MiniGameGamepadHost, MiniGameGamepads, ReadMiniGameGamepads } from './gameGamepads'
export type { MiniGameHapticsHost, MiniGameVibration, VibrateMiniGame } from './gameHaptics'
export type { MiniGameAssets, MiniGameImage, MiniGameImageLoader, MiniGameImageLoadOptions } from './gameImages'
export type { MiniGameInputPhase, MiniGameTouchDetails, MiniGameTouchFrame, MiniGameTouchPoint } from './gameInput'
export type { MiniGameKeyboardHost, MiniGameKeyEvent, MiniGameKeyPhase, MiniGameNativeKeyEvent } from './gameKeys'
export type { MiniGameMouseButtonEvent, MiniGameMouseHost, MiniGameMouseInput, MiniGameMouseMoveEvent, MiniGameWheelEvent } from './gameMouse'
export type { PinchGestureOptions, PinchTransformOptions } from './gamePinch'
export { createPinchGesture } from './gamePinch'
export type { CreateMiniGameSave, MiniGameSave, MiniGameSaveOptions, MiniGameStorage } from './gameSave'
export type { MiniGameNativeShareCard, MiniGameShareCard } from './gameShare'
export type { LoadMiniGameSubpackage, MiniGameSubpackageHost, MiniGameSubpackageOptions, MiniGameSubpackageProgress } from './gameSubpackages'
export type { TapGestureOptions } from './gameTap'
export { createTapGesture } from './gameTap'
export type { MiniGameLayout, MiniGameMenuButtonRect, MiniGameViewport, MiniGameWindowInfo, ResolveMiniGameLayout } from './gameViewport'

/** 游戏入口参数。原生小游戏保留宿主字段；H5 和 App WebView 只提供页面 URL 的 query。 */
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

/** 由宿主驱动的小游戏，不包含玩法或存档约定。 */
export interface MiniGame {
  /** 默认为单主触点；开启后每个触点独立派发。 */
  multiTouch?: boolean
  /** 默认持续更新；无动画时可按需请求下一帧。 */
  frameMode?: 'continuous' | 'on-demand'
  /** 连续帧的平均频率上限（每秒至少 1 帧）；启动时读取，不修改宿主帧率。按需帧不受此限制。 */
  maxFrameRate?: number
  /** 每局画布的像素倍率上限（正有限数）；启动时读取，不改变逻辑坐标。 */
  maxPixelRatio?: number
  /** 仅在游戏前台时申请屏幕常亮；默认关闭，宿主可拒绝。 */
  keepScreenOn?: boolean
  resize: (viewport: MiniGameViewport) => void
  /** 由宿主逐个传入逻辑坐标及触点详情。 */
  input?: (kind: MiniGameInputPhase, x: number, y: number, pointerId: number, touch?: MiniGameTouchDetails) => void
  /** 一次收到整批逻辑触点，可与 input 共用同一组宿主监听；开启 multiTouch 接收多个触点。 */
  touchInput?: (frame: MiniGameTouchFrame) => void
  /** 可选实体键盘输入；失焦（宿主支持时）或切后台会取消仍按住的键。 */
  keyInput?: (kind: MiniGameKeyPhase, event: MiniGameKeyEvent) => void
  /** 可选 PC 鼠标回调，可单独监听移动、按下或松开。 */
  mouseInput?: MiniGameMouseInput
  /** 可选 PC 滚轮输入；不合成触点或决定缩放、滚动等行为。 */
  wheelInput?: (event: MiniGameWheelEvent) => void
  /** 可选三轴加速度；仅在前台采样，不自动驱动动画或合成触摸。 */
  accelerometer?: MiniGameAccelerometerOptions
  /** 在首帧前或从后台回到前台时接收进入参数；不使用时可省略。 */
  enter?: (entry: MiniGameEntry | undefined, reason: 'start' | 'resume') => void
  /** 宿主暂停本局且输入、音效和帧已停止时同步回调；可在这里保存进度。 */
  suspend?: () => void
  /** 玩家点击宿主转发菜单时生成卡片；菜单可见性由项目自行配置。 */
  share?: () => MiniGameShareCard | undefined
  /** 可在前台和后台收到；资源降级由游戏自行决定。 */
  memoryWarning?: (warning: MiniGameMemoryWarning) => void
  /** 宿主上报的连接变化，仅用于提示；不表示游戏服务器可达。 */
  networkChange?: (online: boolean) => void
  frame: (seconds: number) => void
  dispose?: () => void
}

/** 游戏实例的画布、素材、音效、触感与本地存档服务。 */
export interface MiniGameContext extends MiniGameAssets {
  /** 按需创建离屏画布；类型只传给自定义工厂。不可用、分配失败或游戏已停止时返回 undefined。 */
  createOffscreenCanvas: (options?: OffscreenCanvasOptions) => CanvasTarget | undefined
  /** 创建宿主原生路径；不支持、创建失败或游戏已停止时返回 undefined。 */
  createPath2D: () => CanvasPath2D | undefined
  downloadAsset: DownloadMiniGameAsset
  loadBundle: LoadMiniGameBundle
  loadBytes: LoadMiniGameBytes
  loadJson: LoadMiniGameJson
  /** 读取 UTF-8 文本素材；去掉开头的 BOM，保留空白和换行，不解析内容。 */
  loadText: (source: MiniGameAssetSource, options?: MiniGameAssetReadOptions) => Promise<string>
  loadFont: LoadMiniGameFont
  /** 加载并执行小游戏分包；同一名称或路径的并发请求共享结果。 */
  loadSubpackage: LoadMiniGameSubpackage
  playSound: PlayMiniGameSound
  /** 停止并释放本局通过 playSound 播放的音效；不影响之后的新请求。 */
  stopSounds: () => void
  vibrate: VibrateMiniGame
  /** 在玩家操作中复制纯文本；仅宿主确认写入时返回 true。 */
  copyText: (text: string) => Promise<boolean>
  /** 只在前台按需读取手柄；不支持时返回空数组，不注册事件或建立轮询。 */
  getGamepads: () => MiniGameGamepads
  /** 查询本局宿主的网络状态；未知、失败或停局时返回 undefined，不探测服务器。 */
  getNetworkStatus: () => Promise<boolean | undefined>
  createSave: CreateMiniGameSave
  /** 在绘制前用同一帧的秒数更新；返回 false 或调用取消函数结束，不在后台运行。 */
  onFrame: (update: (seconds: number) => false | void) => () => void
  /** 请求下一帧；一帧内多次调用只排队一次。 */
  invalidate: () => void
  /** 在下一个前台帧前重新测量布局，多次请求合并，不主动改变窗口尺寸。 */
  invalidateLayout: () => void
}

/** 用屏幕画布以及当前游戏的服务初始化小游戏。 */
export type CreateMiniGame = (canvas: CanvasTarget, context: MiniGameContext) => MiniGame

type TouchCallback = (event: GameTouch) => void
type ShowCallback = (entry?: MiniGameEntry) => void
type MemoryWarningCallback = (warning?: MiniGameMemoryWarning) => void
type NetworkStatusCallback = (status: { readonly isConnected: boolean }) => void

/** 小游戏所需的画布、窗口和事件接口。窗口尺寸监听需要成对提供。 */
export interface MiniGameHost extends MiniGameAccelerometerHost, MiniGameAudioInterruptionHost, MiniGameDownloadHost, MiniGameFileSystemHost, MiniGameGamepadHost, MiniGameHapticsHost, MiniGameKeyboardHost, MiniGameMouseHost, MiniGameNetworkHost, MiniGameScreenAwakeHost, MiniGameShareHost, MiniGameSubpackageHost {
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
  /** 原生 loadFont 接受下载接口返回的临时路径时设置。 */
  supportsDownloadedFonts?: boolean
  /** 不使用 playSound 的宿主可省略。 */
  createInnerAudioContext?: () => MiniGameAudio
  /** 原生音量只读时设置为 false；仍可按宿主默认音量播放。 */
  supportsSoundVolume?: boolean
  /** 写入纯文本；微信、抖音式回调或 Promise 均可，宿主不支持时省略。 */
  setClipboardData?: (options: { data: string, success: () => void, fail: (error?: unknown) => void }) => void | PromiseLike<unknown>
  getStorageSync?: MiniGameStorage['get']
  setStorageSync?: MiniGameStorage['set']
  removeStorageSync?: MiniGameStorage['remove']
  getWindowInfo: () => MiniGameWindowInfo
  getMenuButtonBoundingClientRect?: () => MiniGameMenuButtonRect
  onTouchStart: (callback: TouchCallback) => void
  offTouchStart: (callback: TouchCallback) => void
  onTouchMove: (callback: TouchCallback) => void
  offTouchMove: (callback: TouchCallback) => void
  onTouchEnd: (callback: TouchCallback) => void
  offTouchEnd: (callback: TouchCallback) => void
  onTouchCancel: (callback: TouchCallback) => void
  offTouchCancel: (callback: TouchCallback) => void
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
  /** 成对提供；停局不会移除其他实例或原生业务的监听。 */
  onNetworkStatusChange?: (callback: NetworkStatusCallback) => void
  offNetworkStatusChange?: (callback: NetworkStatusCallback) => void
}

/** 毫秒时钟，以及异步、可取消的单次动画帧调度。 */
export interface MiniGameClock {
  now: () => number
  request: (callback: () => void) => number
  cancel: (id: number) => void
}

export interface GameStartOptions extends ImageCacheOptions {
  /** 复用调用方创建的屏幕画布；默认不再调用宿主的 createCanvas。 */
  canvas?: CanvasTarget
}

export interface MiniGameOptions extends GameStartOptions {
  /** 默认使用微信小游戏的 wx 接口。 */
  host?: MiniGameHost
  /** 保留无参调用的离屏画布工厂；传入 canvas 时也可单独提供。 */
  createOffscreenCanvas?: () => CanvasTarget | undefined
  /** 接收完整离屏请求的工厂。若同时提供，优先于无参工厂。 */
  offscreenCanvasFactory?: MiniGameContext['createOffscreenCanvas']
  /** 替换 loadText 和 loadJson 的本地文本来源；原生下载的临时路径也使用此读取器。 */
  readAssetText?: MiniGameReadAssetText
  /** 直接读取显式 HTTPS 文本；省略时，先用宿主下载到临时文件。 */
  readRemoteAssetText?: MiniGameReadAssetText
  /** 替换本地二进制读取，包括原生下载得到的临时路径。 */
  readAssetBytes?: MiniGameReadAssetBytes
  /** 直接读取显式 HTTPS 二进制素材；省略时，先用宿主下载到临时文件。 */
  readRemoteAssetBytes?: MiniGameReadAssetBytes
  /** 自定义手柄来源，不改变其它宿主能力。 */
  readGamepads?: ReadMiniGameGamepads
  /** 仅替换解码后的图片来源；去重、缓存与游戏生命周期不变。 */
  loadImage?: MiniGameImageLoader
  /** 直接解码显式 HTTPS 图片；省略时，由宿主先下载到临时文件。 */
  loadRemoteImage?: MiniGameImageLoader
  /** 覆盖字符串路径的字体加载；不改变显式 HTTPS 字体来源。 */
  loadFont?: MiniGameFontLoader
  /** 支持显式 HTTPS 字体的自定义加载器，返回可用于 Canvas 的字体名。 */
  loadRemoteFont?: MiniGameFontLoader
  /** 不替换其他小游戏能力，仅替换本地存档的后端。 */
  storage?: MiniGameStorage
  /** 默认使用宿主的动画帧与标准毫秒时钟，后者不可用时沿用 Date.now。 */
  clock?: MiniGameClock
  /** 使用原生时钟时向宿主请求的帧率（1–60）；默认不改动宿主。 */
  preferredFrameRate?: number
  /** 传给 frame 的秒数上限；默认 0.05，并容纳低帧率下的一帧。Infinity 表示不截断。 */
  maxFrameDelta?: number
  /** 是否自动处理 playSound 的系统音频中断。默认开启；自管音频时可关闭。 */
  manageAudioInterruption?: boolean
  /** 安全区内的最小逻辑高度，默认 480；设为 0 不放大逻辑坐标。 */
  minContentHeight?: number
  /** 默认布局中窗口到画布的像素倍率上限，须为正有限数，默认 2，不含游戏缩放。 */
  maxPixelRatio?: number
  /** 按窗口和胶囊的位置覆盖布局；不接管相机、画布原点或输入。 */
  layout?: ResolveMiniGameLayout
}

type RuntimeHost = Omit<MiniGameHost, 'getWindowInfo'> & { getWindowInfo?: MiniGameHost['getWindowInfo'] }

declare const wx: RuntimeHost & {
  getSystemInfoSync?: MiniGameHost['getWindowInfo']
  getDeviceInfo?: () => { platform: string }
  canIUse?: (schema: string) => boolean
  onFoldStateChange?: (listener: () => void) => void
  offFoldStateChange?: (listener: () => void) => void
}

function getDefaultWeChatHost() {
  if (typeof wx === 'undefined') {
    throw new Error('startMiniGame requires the WeChat mini-game host or options.host; use startWebGame in a browser or WebView')
  }
  return wx
}

const requestingFrame = Symbol('requestingFrame')

const nativeFrames: Pick<MiniGameClock, 'request' | 'cancel'> = {
  request: callback => requestAnimationFrame(callback),
  cancel: id => cancelAnimationFrame(id),
}

function releaseAll(cleanup: (release: (operation: () => void) => void) => void) {
  let failure: { error: unknown } | undefined
  cleanup((operation) => {
    try {
      operation()
    }
    catch (error) {
      failure ??= { error }
    }
  })
  if (failure) {
    throw failure.error
  }
}

interface StartupCompatibility {
  readonly legacyWindowInfo?: MiniGameHost['getWindowInfo']
  readonly defaultDownloadedFonts: boolean
  readonly foldLayout?: { on: (listener: () => void) => void, off: (listener: () => void) => void }
  createPath2D: MiniGameContext['createPath2D']
}

type GameRuntimeOptions = MiniGameOptions & {
  imageSources?: Readonly<Record<string, string>>
  bundleSubpackages?: 'native' | 'direct'
  /** 提交宿主触点原点；返回 true 时即使画布尺寸不变也取消旧手势。 */
  commitTouchOrigin?: (window: MiniGameWindowInfo) => boolean
}

function checkMaxPixelRatio(maxPixelRatio: number | undefined) {
  if (maxPixelRatio !== undefined && (!Number.isFinite(maxPixelRatio) || maxPixelRatio <= 0)) {
    throw new RangeError('maxPixelRatio must be positive and finite')
  }
}

function runGame(create: CreateMiniGame, host: RuntimeHost, {
  canvas,
  maxCachedImages,
  maxCachedImageBytes,
  createOffscreenCanvas,
  offscreenCanvasFactory,
  readAssetText,
  readRemoteAssetText,
  readAssetBytes,
  readRemoteAssetBytes,
  readGamepads,
  loadImage,
  imageSources,
  loadRemoteImage,
  loadFont,
  loadRemoteFont,
  storage,
  clock,
  bundleSubpackages = 'native',
  preferredFrameRate,
  maxFrameDelta,
  manageAudioInterruption = true,
  minContentHeight = 480,
  maxPixelRatio = 2,
  layout,
  commitTouchOrigin,
}: GameRuntimeOptions, compatibility?: StartupCompatibility): () => void {
  if (canvas !== undefined && typeof canvas?.getContext !== 'function') {
    throw new TypeError('options.canvas must be a canvas object, not a selector')
  }
  checkMaxPixelRatio(maxPixelRatio)
  if (preferredFrameRate !== undefined && !(preferredFrameRate >= 1 && preferredFrameRate <= 60)) {
    throw new RangeError('preferredFrameRate must be between 1 and 60')
  }
  const frameInterval = preferredFrameRate === undefined ? 0 : Math.ceil(1000 / preferredFrameRate) / 1000
  const deltaLimit = maxFrameDelta ?? Math.max(0.05, frameInterval)
  if (!(deltaLimit > 0)) {
    throw new RangeError('maxFrameDelta must be positive')
  }
  const frameClock = clock === undefined ? { ...nativeFrames, now: createElapsedTimeReader() } : clock
  let state: 'starting' | 'hidden' | 'running' | 'stopped' = 'starting'
  const isStopped = () => state === 'stopped'
  const network = createGameNetwork(host, isStopped)
  const subpackages = createGameSubpackages(host)
  const bundles = createGameBundles(subpackages, isStopped, bundleSubpackages === 'native')
  const downloads = createGameDownloads(host, isStopped)
  const readDownloadedAsset = createDownloadedGameAssetReader(downloads.downloadAsset, isStopped)
  function nativeImageFactory(src: string) {
    const createImage = host.createImage
    if (!createImage) {
      throw new Error(`Mini-game host does not provide createImage: ${src}`)
    }
    return createImage
  }
  const images = createGameImages(src => nativeImageFactory(src).call(host), loadImage, {
    imageSources,
    maxCachedImages,
    maxCachedImageBytes,
    loadRemoteImage,
    readDownloadedAsset(url, readLocal) {
      if (!loadImage) {
        nativeImageFactory(url)
      }
      return readDownloadedAsset(url, readLocal)
    },
  })
  const files = createGameAssetFiles(host, isStopped, readDownloadedAsset, {
    readAssetText,
    readRemoteAssetText,
    readAssetBytes,
    readRemoteAssetBytes,
  })
  const remoteFont = loadRemoteFont ?? (compatibility?.defaultDownloadedFonts || host.supportsDownloadedFonts
    ? (url: string) => {
        const loadNativeFont = host.loadFont
        return loadNativeFont && host.downloadFile ? readDownloadedAsset(url, path => loadNativeFont.call(host, path)) : null
      }
    : undefined)
  const fonts = createGameFonts(loadFont ?? host.loadFont?.bind(host), remoteFont)
  let frameUpdates: Map<number, Parameters<MiniGameContext['onFrame']>[0]> | undefined
  let nextFrameUpdateId = 0
  function disposeServices(release: (operation: () => void) => void) {
    frameUpdates?.clear()
    release(bundles.dispose)
    release(files.dispose)
    release(fonts.dispose)
    release(subpackages.dispose)
    release(images.dispose)
    release(downloads.dispose)
    release(network.dispose)
  }
  let startupEntry: MiniGameEntry | undefined
  let startupHasResume = false
  let startupTransitions: (() => void)[] | undefined
  let registeringLifecycle = true
  let bootstrapping = true
  let foregroundCycle = 0
  let frameId: number | typeof requestingFrame | undefined
  let frameCallback: (() => void) | undefined
  let drawingFrame: typeof frameCallback
  let lastFrame: number | undefined
  let nextFrameAt: number | undefined
  let minFrameInterval = 0
  let continuousDeltaLimit = deltaLimit
  let gamePixelRatioLimit: number | undefined
  let layoutPending = false
  let explicitFrame = false
  const audio = createGameAudio(
    () => host.createInnerAudioContext?.(),
    () => state === 'running',
    manageAudioInterruption && host.createInnerAudioContext ? host : undefined,
    host.supportsSoundVolume,
  )
  const createSave = createGameSaveFactory(() => storage ??= resolveNativeStorage(host))
  let game: MiniGame
  let screenAwake: ReturnType<typeof createGameScreenAwake> | undefined

  function syncScreenAwake() {
    if (state === 'running') {
      screenAwake?.resume()
    }
  }

  function cancelRetiredFrame(id: number) {
    // 宿主可能在旧请求返回前复用已出队的句柄。
    if (id !== frameId) {
      frameClock.cancel(id)
    }
  }

  // undefined 表示尚未到下一绘制节拍；异常时钟仍允许画面以零时间差刷新。
  function frameDelta(now: number | undefined, capped: boolean): number | undefined {
    if (now === undefined) {
      lastFrame = nextFrameAt = undefined
      return 0
    }
    if (capped) {
      const due = nextFrameAt === undefined || (lastFrame !== undefined && now < lastFrame) ? now : nextFrameAt
      // 时钟以毫秒计：容忍 1 纳秒浮点误差，不改变传给玩法的实测时间。
      const checkedTime = now + 1e-6
      const elapsed = checkedTime - due
      if (elapsed < 0) {
        return
      }
      // 以原截止点为基准跳到下一个节拍；主线程阻塞后不补历史帧。
      nextFrameAt = checkedTime - (elapsed % minFrameInterval) + minFrameInterval
    }
    else {
      nextFrameAt = undefined
    }
    const limit = capped ? continuousDeltaLimit : deltaLimit
    const seconds = lastFrame === undefined ? 0 : Math.max(0, Math.min(limit, (now - lastFrame) / 1000))
    lastFrame = now
    return seconds
  }

  const frames = {
    invalidate() {
      explicitFrame = true
      frames.request()
    },
    request() {
      if (bootstrapping || state !== 'running' || frameId !== undefined) {
        return
      }
      // 每轮复用同一回调，取消后晚到的回调不能接管下一轮。
      const callback = frameCallback ??= function onFrame() {
        frames.tick(onFrame)
      }
      frameId = requestingFrame
      try {
        const id = frameClock.request(callback)
        if (frameCallback === callback) {
          frameId = id
        }
        else {
          cancelRetiredFrame(id)
        }
      }
      catch (error) {
        if (frameCallback === callback) {
          frames.cancel()
        }
        throw error
      }
    },
    tick(callback: () => void) {
      if (frameCallback !== callback || state !== 'running' || frameId === undefined || frameId === requestingFrame) {
        return
      }
      frameId = undefined
      const requestedDraw = explicitFrame
      explicitFrame = false
      drawingFrame = callback
      try {
        const now = finiteAnimationTime(frameClock.now())
        if (frameCallback !== callback) {
          return
        }
        if (layoutPending) {
          // eslint-disable-next-line ts/no-use-before-define -- 帧调度在布局监听状态初始化前创建，但在初始化后才运行。
          resize(false)
          if (frameCallback !== callback) {
            return
          }
        }
        const capped = now !== undefined && minFrameInterval > 0 && game.frameMode !== 'on-demand'
        if (frameCallback !== callback) {
          return
        }
        const seconds = frameDelta(now, capped)
        if (seconds === undefined) {
          // 限帧命中的只是宿主回调，没有消耗这次显式刷新。
          explicitFrame ||= requestedDraw
          frames.request()
          return
        }
        if (frameUpdates?.size) {
          const lastId = nextFrameUpdateId
          for (const [id, update] of frameUpdates) {
            if (id > lastId) {
              break
            }
            try {
              if (update(seconds) === false) {
                frameUpdates.delete(id)
              }
            }
            catch (error) {
              frameUpdates.delete(id)
              throw error
            }
            // 更新可以同步触发停局或前后台切换；旧帧不得接着更新或绘制。
            if (frameCallback !== callback) {
              return
            }
          }
        }
        game.frame(seconds)
      }
      catch (error) {
        if (frameCallback === callback) {
          frames.cancel()
        }
        throw error
      }
      finally {
        drawingFrame = undefined
      }
      if (frameCallback !== callback) {
        return
      }
      if (game.frameMode !== 'on-demand' || frameUpdates?.size) {
        frames.request()
      }
      if (frameId === undefined) {
        lastFrame = undefined
        nextFrameAt = undefined
      }
    },
    cancel() {
      const id = frameId
      frameId = undefined
      explicitFrame = false
      frameCallback = undefined
      lastFrame = undefined
      nextFrameAt = undefined
      if (id !== undefined && id !== requestingFrame) {
        frameClock.cancel(id)
      }
    },
  }

  function invalidateLayout() {
    if (!isStopped()) {
      layoutPending = true
      frames.invalidate()
    }
  }

  try {
    const screenCanvas = canvas ?? host.createCanvas?.()
    if (!screenCanvas) {
      throw new Error('Mini-game requires a screen canvas; supply one or provide host.createCanvas')
    }
    const context: MiniGameContext & { readonly [frameOwnerActive]: () => boolean } = {
      [frameOwnerActive]: () => !isStopped(),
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
      createPath2D() {
        if (isStopped()) {
          return
        }
        try {
          return compatibility ? compatibility.createPath2D() : host.createPath2D?.()
        }
        catch {
          return undefined
        }
      },
      ...images.assets,
      downloadAsset: downloads.downloadAsset,
      loadBundle: bundles.loadBundle,
      loadBytes: files.loadBytes,
      loadJson: files.loadJson,
      loadText: files.loadText,
      loadFont: fonts.loadFont,
      loadSubpackage: subpackages.loadSubpackage,
      playSound: audio.playSound,
      stopSounds: () => audio.stopAll(),
      vibrate: createGameHaptics(host, () => state === 'running'),
      async copyText(text) {
        if (state !== 'running') {
          return false
        }
        try {
          const write = host.setClipboardData
          if (!write || state !== 'running') {
            return false
          }
          return await new Promise<boolean>((resolve) => {
            const success = () => resolve(true)
            const fail = () => resolve(false)
            const result = write.call(host, { data: text, success, fail })
            if (typeof result?.then === 'function') {
              void Promise.resolve(result).then(success, fail)
            }
          })
        }
        catch {
          return false
        }
      },
      getGamepads: createGamepadReader(() => state === 'running', host, readGamepads),
      getNetworkStatus: network.getNetworkStatus,
      createSave,
      invalidate: frames.invalidate,
      onFrame(update) {
        if (isStopped()) {
          return () => {}
        }
        const updates = frameUpdates ??= new Map()
        const id = ++nextFrameUpdateId
        updates.set(id, update)
        // 当前帧结束后会检查仍有效的订阅；显式 invalidate() 不受影响。
        if (drawingFrame === undefined || drawingFrame !== frameCallback) {
          try {
            frames.request()
          }
          catch (error) {
            updates.delete(id)
            throw error
          }
        }
        return () => {
          if (!updates.delete(id) || updates.size || frameId === undefined) {
            return
          }
          if (game.frameMode === 'on-demand' && frameId !== undefined && !updates.size && !explicitFrame && !layoutPending) {
            frames.cancel()
          }
        }
      },
      invalidateLayout,
    }
    game = create(screenCanvas, context)
  }
  catch (error) {
    state = 'stopped'
    try {
      releaseAll(disposeServices)
    }
    catch {
      // 清理失败不替换创建游戏时的原始错误。
    }
    throw error
  }
  const watchResize = Boolean(host.onWindowResize && host.offWindowResize)
  const foldLayout = compatibility?.foldLayout
  let watchingFoldLayout = false
  let viewport: ReturnType<typeof readGameLayout> | undefined
  let resizing = false
  let resizeQueued = false
  const canDeliverPosition = () => state === 'running' && !resizing
  const getScale = () => viewport?.scale ?? 1
  let suspensionDepth = 0
  let suspensionPending = false
  let suspensionBatchFailed = false
  // 等已开始的输入批次和嵌套暂停清理退出，才通知最终仍处于后台的玩法。
  const suspension = game.suspend && {
    begin() {
      suspensionDepth++
    },
    end(completed = true) {
      // 外层清理仍会继续，但不能保存一个有失败输入批次的中间状态。
      suspensionBatchFailed ||= !completed
      if (--suspensionDepth !== 0) {
        return
      }
      const notify = suspensionPending && !suspensionBatchFailed && state === 'hidden'
      suspensionPending = false
      suspensionBatchFailed = false
      if (notify) {
        game.suspend?.()
      }
    },
  }
  const input = game.input || game.touchInput
    ? createGameInput({
        host,
        multiTouch: game.multiTouch ?? false,
        isRunning: canDeliverPosition,
        getScale,
        emit: game.input?.bind(game),
        emitTouch: game.touchInput?.bind(game),
        batchObserver: suspension,
      })
    : undefined
  const keys = game.keyInput && createGameKeys(host, () => state === 'running', game.keyInput.bind(game), suspension)
  const accelerometer = game.accelerometer && createGameAccelerometer(host, game.accelerometer)
  const share = game.share && createGameShare(host, () => state === 'running' ? game.share?.() : undefined)
  const mouse = (game.mouseInput || game.wheelInput)
    && createGameMouse(host, game.mouseInput, game.wheelInput?.bind(game), canDeliverPosition, getScale)

  function syncAccelerometer() {
    accelerometer?.setActive(state === 'running')
  }

  let detachMemoryWarning: (() => void) | undefined
  function onMemoryWarning(warning?: MiniGameMemoryWarning) {
    if (state === 'running' || state === 'hidden') {
      images.releaseImageCacheOnWarning()
      game.memoryWarning?.(warning ?? {})
    }
  }

  let detachNetwork: (() => void) | undefined
  function attachNetwork() {
    if (!game.networkChange) {
      return
    }
    const { onNetworkStatusChange, offNetworkStatusChange } = host
    if (!onNetworkStatusChange || !offNetworkStatusChange) {
      return
    }
    let online: boolean | undefined
    const notify: NetworkStatusCallback = (status) => {
      if (state === 'running' || state === 'hidden') {
        const next = status?.isConnected
        if (typeof next === 'boolean' && next !== online) {
          online = next
          game.networkChange?.(next)
        }
      }
    }
    // 注册期间宿主可能立即通知；失败后仍须能用原方法移除本局回调。
    detachNetwork = () => offNetworkStatusChange.call(host, notify)
    onNetworkStatusChange.call(host, notify)
  }

  function applyLayout(requestFrame: boolean) {
    const readWindowInfo = host.getWindowInfo ?? compatibility?.legacyWindowInfo
    if (!readWindowInfo) {
      throw new TypeError(`Mini-game host must provide getWindowInfo${compatibility ? ' (WeChat can also use getSystemInfoSync)' : ''}`)
    }
    const window = readWindowInfo.call(host)
    const next = readGameLayout(window, host.getMenuButtonBoundingClientRect?.(), minContentHeight, maxPixelRatio, layout)
    if (gamePixelRatioLimit !== undefined) {
      next.pixelRatio = Math.min(next.pixelRatio, gamePixelRatioLimit)
    }
    const previous = viewport
    const sameInput = previous !== undefined && sameGameInputLayout(previous, next)
    if (isStopped()) {
      return
    }
    const resized = !sameInput || previous.pixelRatio !== next.pixelRatio
    if (resized) {
      // 改变 backing store 可能清空画布，下一宿主帧先补画。
      nextFrameAt = undefined
      game.resize(toGameViewport(next, layout !== undefined))
      if (isStopped()) {
        return
      }
      viewport = next
    }
    const originChanged = commitTouchOrigin?.(window)
    if (!sameInput || originChanged) {
      // 旧触点的取消仍使用原位置；只改变画布像素密度时继续原手势。
      input?.cancel()
    }
    if (requestFrame && (resized || originChanged)) {
      frames.invalidate()
    }
  }

  function resize(requestFrame: boolean) {
    if (isStopped()) {
      return
    }
    if (resizing) {
      resizeQueued = true
      return
    }
    layoutPending = false
    resizing = true
    try {
      do {
        resizeQueued = false
        applyLayout(requestFrame)
      } while (resizeQueued && !isStopped())
    }
    finally {
      resizing = false
    }
  }

  function onWindowResize() {
    resize(true)
  }

  function activate(reason: 'start' | 'resume', entry?: MiniGameEntry) {
    if (state !== 'hidden') {
      return
    }
    const cycle = ++foregroundCycle
    state = 'running'
    try {
      resize(true)
    }
    catch (error) {
      if (state === 'running' && cycle === foregroundCycle) {
        state = 'hidden'
        frames.cancel()
      }
      throw error
    }
    if (state !== 'running' || cycle !== foregroundCycle) {
      return
    }
    game.enter?.(entry, reason)
    if (!bootstrapping) {
      syncAccelerometer()
      syncScreenAwake()
    }
    frames.invalidate()
  }

  function onShow(entry?: MiniGameEntry) {
    // 注册期间，只有首次隐藏前的显示事件可作为冷启动参数。
    if (state === 'starting' && startupTransitions === undefined) {
      startupEntry = entry ?? startupEntry
    }
    else if (bootstrapping && !isStopped()) {
      if (state === 'starting') {
        startupHasResume = true
      }
      (startupTransitions ??= []).push(() => activate('resume', entry))
    }
    else {
      activate('resume', entry)
    }
  }

  function hide() {
    if (state === 'running') {
      state = 'hidden'
      if (suspension) {
        suspensionPending = true
        suspension.begin()
      }
      releaseAll((release) => {
        release(() => accelerometer?.setActive(false))
        release(frames.cancel)
        release(audio.stopAll)
        release(() => input?.cancel())
        release(() => keys?.cancel())
        release(() => {
          if (state !== 'running') {
            screenAwake?.pause()
          }
        })
        if (suspension) {
          release(suspension.end)
        }
      })
    }
  }

  function onHide() {
    if (bootstrapping && !isStopped()) {
      const firstHide = startupTransitions === undefined
      startupTransitions ??= []
      startupTransitions.push(hide)
      if (registeringLifecycle && firstHide && game.enter && !startupEntry && !host.getLaunchOptionsSync) {
        // 没有独立冷启动查询时，保留首次离开前的入口。宿主可能在返回时修改原对象。
        const current = host.getEnterOptionsSync?.()
        if (current && !startupHasResume) {
          const entry = { ...current }
          if (entry.query) {
            entry.query = { ...entry.query }
          }
          if (entry.referrerInfo) {
            entry.referrerInfo = { ...entry.referrerInfo }
          }
          startupEntry = entry
        }
      }
    }
    else {
      hide()
    }
  }

  function stop() {
    if (state === 'stopped') {
      return
    }
    state = 'stopped'
    let mouseFailure: { error: unknown } | undefined
    try {
      // 在游戏关闭自定义宿主前解绑鼠标，但保留游戏主体的清理错误。
      mouse?.detach()
    }
    catch (error) {
      mouseFailure = { error }
    }
    releaseAll((release) => {
      disposeServices(release)
      release(() => accelerometer?.dispose())
      release(frames.cancel)
      release(audio.dispose)
      release(() => screenAwake?.pause())
      if (watchResize) {
        release(() => host.offWindowResize?.(onWindowResize))
      }
      if (watchingFoldLayout && foldLayout) {
        release(() => foldLayout.off(invalidateLayout))
      }
      if (detachMemoryWarning) {
        release(detachMemoryWarning)
      }
      if (detachNetwork) {
        release(detachNetwork)
        detachNetwork = undefined
      }
      input?.detach(release)
      keys?.detach(release)
      release(() => share?.detach())
      release(() => host.offHide(onHide))
      release(() => host.offShow(onShow))
      release(() => game.dispose?.())
    })
    if (mouseFailure) {
      throw mouseFailure.error
    }
  }

  try {
    const { maxFrameRate } = game
    if (maxFrameRate !== undefined) {
      if (!Number.isFinite(maxFrameRate) || maxFrameRate < 1) {
        throw new RangeError('maxFrameRate must be a finite number of at least 1')
      }
      minFrameInterval = 1000 / maxFrameRate
      continuousDeltaLimit = maxFrameDelta ?? Math.max(deltaLimit, Math.ceil(minFrameInterval) / 1000)
    }
    gamePixelRatioLimit = game.maxPixelRatio
    checkMaxPixelRatio(gamePixelRatioLimit)
    if (game.keepScreenOn === true) {
      screenAwake = createGameScreenAwake(host)
    }
    audio.attach()
    host.onShow(onShow)
    host.onHide(onHide)
    input?.attach()
    share?.attach()
    if (watchResize) {
      host.onWindowResize?.(onWindowResize)
    }
    if (foldLayout) {
      watchingFoldLayout = true
      foldLayout.on(invalidateLayout)
    }
    registeringLifecycle = false
    let entry: MiniGameEntry | undefined
    if (game.enter) {
      const latest = startupHasResume ? undefined : host.getEnterOptionsSync?.()
      // 同步查询也可能派发回前台事件；最新入口不能覆盖此前的冷启动。
      entry = (startupHasResume ? undefined : latest) ?? startupEntry ?? host.getLaunchOptionsSync?.()
    }
    startupEntry = undefined
    state = 'hidden'
    try {
      activate('start', entry)
      // 冷启动入口先于注册监听和首次布局期间同步派发的前后台事件。
      if (startupTransitions) {
        for (const transition of startupTransitions) {
          transition()
        }
      }
    }
    finally {
      startupTransitions = undefined
    }
    // 初始化布局和入口处理完成后，才允许宿主接收首帧请求。
    bootstrapping = false
    syncAccelerometer()
    syncScreenAwake()
    frames.invalidate()
    keys?.attach()
    if ((maxCachedImages !== 0 && maxCachedImageBytes !== 0) || game.memoryWarning) {
      const { onMemoryWarning: subscribeMemoryWarning, offMemoryWarning } = host
      if (subscribeMemoryWarning && offMemoryWarning) {
        detachMemoryWarning = () => offMemoryWarning.call(host, onMemoryWarning)
        subscribeMemoryWarning.call(host, onMemoryWarning)
      }
    }
    attachNetwork()
    mouse?.attach()
    if (preferredFrameRate !== undefined && clock === undefined) {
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

/** 拒绝把裸画布认成空选项，避免在小游戏中误创建另一张画布。 */
export function checkGameStartOptions(options: object | undefined) {
  if (options !== undefined && (options === null || typeof options !== 'object' || 'getContext' in options)) {
    throw new TypeError('Game starters take an options object; pass an existing canvas as { canvas }')
  }
}

/** 创建屏幕画布并启动小游戏；切到后台会暂停，返回的停止函数可重复调用。 */
export function startMiniGame(create: CreateMiniGame, options: MiniGameOptions = {}): () => void {
  checkGameStartOptions(options)
  const suppliedHost = options.host
  const host: typeof wx = suppliedHost ?? getDefaultWeChatHost()
  const onFold = suppliedHost === undefined ? host.onFoldStateChange : undefined
  const offFold = onFold && host.offFoldStateChange
  const foldLayout = onFold && offFold && host.canIUse?.('onFoldStateChange') !== false
    ? { on: onFold.bind(host), off: offFold.bind(host) }
    : undefined
  let useSimulatorPath: boolean | undefined
  return runGame(create, host, options, {
    get legacyWindowInfo() {
      return suppliedHost === undefined && 'getSystemInfoSync' in host ? host.getSystemInfoSync : undefined
    },
    defaultDownloadedFonts: suppliedHost === undefined,
    foldLayout,
    createPath2D() {
      // 微信模拟器的原生工厂可能报错；2D 上下文可直接绘制全局 Path2D。
      useSimulatorPath ??= typeof wx !== 'undefined' && host === wx && wx.getDeviceInfo?.().platform === 'devtools'
      if (useSimulatorPath) {
        return typeof Path2D === 'function' ? new Path2D() : undefined
      }
      return host.createPath2D?.()
    },
  })
}

export function startHostedGame(create: CreateMiniGame, options: GameRuntimeOptions & { host: MiniGameHost }): () => void {
  return runGame(create, options.host, options)
}
