import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, GameStartOptions, MiniGameEntry, MiniGameHost, MiniGameWindowInfo } from './game'
import type { MiniGameAccelerometerHost } from './gameAccelerometer'
import type { MiniGameAudio } from './gameAudio'
import type { FixedGameHapticsHost } from './gameHaptics'
import type { GameTouch } from './gameInput'
import type { MiniGameStorage } from './gameSave'
import type { WholeGameFileSystem } from './gameWholeFileAssets'
import { checkGameStartOptions, startHostedGame } from './game'
import { withAccelerometerOwner } from './gameAccelerometer'
import { bindFixedGameHaptics } from './gameHaptics'
import { resolveNativeStorage } from './gameSave'
import { acquireNativeScreenAwake } from './gameScreenAwake'
import { createWholeFileAssetReaders } from './gameWholeFileAssets'

interface DouyinEntry {
  readonly query?: MiniGameEntry['query']
  readonly refererInfo?: MiniGameEntry['referrerInfo']
}

type DouyinShowCallback = (entry?: DouyinEntry) => void

type TouchMethod = `${'on' | 'off'}Touch${'Start' | 'Move' | 'End' | 'Cancel'}`
type GameTouchPoint = GameTouch['changedTouches'][number]
interface DouyinTouchPoint {
  identifier: number
  clientX?: number
  clientY?: number
  screenX?: number
  screenY?: number
  force?: number
}
interface DouyinTouchEvent {
  touches?: readonly DouyinTouchPoint[]
  changedTouches: readonly DouyinTouchPoint[]
  timeStamp?: number
}
type DouyinTouchListener = (event: DouyinTouchEvent) => void
type GameTouchListener = (event: GameTouch) => void

function hasWindowCoordinates(point: DouyinTouchPoint): point is GameTouchPoint {
  return Number.isFinite(point.clientX) && Number.isFinite(point.clientY)
}

function readScreenOriginY({ windowWidth, windowHeight, screenWidth, screenHeight, screenTop }: MiniGameWindowInfo) {
  if (screenWidth !== windowWidth || screenHeight === undefined || !Number.isFinite(screenHeight)) {
    return
  }
  // 文档未提供 X 原点；只有同宽且已知 Y 原点（或窗口全屏）时才换算。
  const y = screenTop ?? (screenHeight === windowHeight ? 0 : undefined)
  return typeof y === 'number' && y >= 0 && y <= screenHeight - windowHeight ? y : undefined
}

function toWindowTouches(points: readonly DouyinTouchPoint[], originY: number | undefined): readonly GameTouchPoint[] {
  if (points.every(hasWindowCoordinates)) {
    return points
  }
  return points.map((point) => {
    if (hasWindowCoordinates(point)) {
      return point
    }
    const { identifier, screenX, screenY, force } = point
    if (originY !== undefined && typeof screenX === 'number' && Number.isFinite(screenX)
      && typeof screenY === 'number' && Number.isFinite(screenY)) {
      return { identifier, clientX: screenX, clientY: screenY - originY, force }
    }
    // 保留触点 ID 以释放已开始的手势；无可换算的坐标不能开始或移动手势。
    return { identifier, clientX: NaN, clientY: NaN, force }
  })
}

type KeyMethod = `${'on' | 'off'}Key${'Down' | 'Up'}`
type MouseMethod = `${'on' | 'off'}Mouse${'Down' | 'Move' | 'Up'}`
type PcInputMethod = KeyMethod | MouseMethod | 'onWheel' | 'offWheel'

declare const tt: Pick<MiniGameHost, 'createImage' | 'downloadFile' | 'getNetworkType' | 'loadFont' | 'loadSubpackage' | 'onHide' | 'offHide' | 'onNetworkStatusChange' | 'offNetworkStatusChange' | 'setClipboardData' | PcInputMethod> & Record<TouchMethod, (listener: DouyinTouchListener) => void> & FixedGameHapticsHost & MiniGameAccelerometerHost & {
  createInnerAudioContext?: () => Omit<MiniGameAudio, 'volume'> & { readonly volume: number }
  createCanvas: () => CanvasTarget
  setKeepScreenOn?: MiniGameHost['setKeepScreenOn']
  getStorageSync?: MiniGameStorage['get']
  setStorageSync?: MiniGameStorage['set']
  removeStorageSync?: MiniGameStorage['remove']
  getSystemInfoSync: () => MiniGameWindowInfo & { appName?: string, platform?: string }
  canIUse?: (api: string) => boolean
  onDeviceOrientationChange?: (callback: () => void) => void
  offDeviceOrientationChange?: (callback: () => void) => void
  getLaunchOptionsSync?: () => DouyinEntry
  getFileSystemManager?: () => WholeGameFileSystem
  onShow: (callback: DouyinShowCallback) => void
  offShow: (callback: DouyinShowCallback) => void
}

function toGameEntry(entry?: DouyinEntry): MiniGameEntry | undefined {
  if (entry) {
    // 抖音 scene 是平台字符串，不转成微信的数字场景值。
    return { query: entry.query, referrerInfo: entry.refererInfo }
  }
}

/** 在抖音小游戏入口启动玩法。若已创建上屏画布，传入该画布；返回可重复调用的停止函数。 */
export function startDouyinGame(create: CreateMiniGame, options?: GameStartOptions): () => void {
  checkGameStartOptions(options)
  if (typeof tt === 'undefined') {
    throw new Error('startDouyinGame requires the Douyin Mini Game runtime (tt)')
  }
  const sdk = tt
  const createCanvas = sdk.createCanvas.bind(sdk)
  const loadSubpackage = sdk.loadSubpackage?.bind(sdk)
  let show: Parameters<MiniGameHost['onShow']>[0] | undefined
  const getLaunchOptions = sdk.getLaunchOptionsSync?.bind(sdk)
  const onShow: DouyinShowCallback = entry => show?.(toGameEntry(entry))
  const haptics = bindFixedGameHaptics(sdk)
  const { onDeviceOrientationChange, offDeviceOrientationChange } = sdk
  const canWatchOrientation = onDeviceOrientationChange && offDeviceOrientationChange
    && sdk.canIUse?.('onDeviceOrientationChange') !== false
    && sdk.canIUse?.('offDeviceOrientationChange') !== false
  let isPcHost: boolean | undefined
  let originY: number | undefined
  function bindTouch(on: TouchMethod, off: TouchMethod) {
    let listener: DouyinTouchListener | undefined
    return {
      subscribe(callback: GameTouchListener) {
        listener = ({ touches, changedTouches, timeStamp }) => {
          const origin = originY
          const changed = toWindowTouches(changedTouches, origin)
          callback({
            get touches() { return touches === changedTouches ? changed : touches ? toWindowTouches(touches, origin) : [] },
            changedTouches: changed,
            timeStamp,
          })
        }
        sdk[on](listener)
      },
      unsubscribe() {
        if (listener) {
          const owned = listener
          listener = undefined
          sdk[off](owned)
        }
      },
    }
  }
  const touchStart = bindTouch('onTouchStart', 'offTouchStart')
  const touchMove = bindTouch('onTouchMove', 'offTouchMove')
  const touchEnd = bindTouch('onTouchEnd', 'offTouchEnd')
  const touchCancel = bindTouch('onTouchCancel', 'offTouchCancel')
  function bindPcInput<Event>(native: ((listener: (event: Event) => void) => void) | undefined) {
    return native && ((callback: (event: Event) => void) => {
      // 初始布局先读取系统信息；移动端即使暴露同名方法也不能调用。
      if (isPcHost) {
        native.call(sdk, callback)
      }
    })
  }
  return startHostedGame(create, {
    commitTouchOrigin(window) {
      const next = readScreenOriginY(window)
      if (next !== originY) {
        originY = next
        return true
      }
      return false
    },
    ...createWholeFileAssetReaders(sdk.getFileSystemManager?.bind(sdk), 'Douyin'),
    canvas: options?.canvas,
    maxCachedImages: options?.maxCachedImages,
    maxCachedImageBytes: options?.maxCachedImageBytes,
    // 抖音旧客户端收到的是整包，素材已随主包部署，不必先执行分包入口。
    bundleSubpackages: loadSubpackage ? 'native' : 'direct',
    storage: resolveNativeStorage(sdk),
    // 两个平台都约定首个画布上屏；传入上屏画布后，后续可继续创建离屏画布。
    createOffscreenCanvas: createCanvas,
    host: withAccelerometerOwner(sdk, {
      createCanvas,
      acquireScreenAwake: () => acquireNativeScreenAwake(sdk),
      createImage: sdk.createImage?.bind(sdk),
      createInnerAudioContext: sdk.createInnerAudioContext?.bind(sdk),
      supportsSoundVolume: false,
      get downloadFile(): MiniGameHost['downloadFile'] {
        const download = sdk.downloadFile
        return download && (({ filePath, enableHttp2, enableQuic, ...request }) => {
          if (filePath !== undefined || enableHttp2 !== undefined || enableQuic !== undefined) {
            throw new TypeError('Douyin downloadAsset does not support filePath, enableHttp2 or enableQuic')
          }
          return download.call(sdk, request)
        })
      },
      loadFont: sdk.loadFont?.bind(sdk),
      supportsDownloadedFonts: true,
      loadSubpackage,
      get setClipboardData() {
        return sdk.setClipboardData?.bind(sdk)
      },
      getWindowInfo() {
        const info = sdk.getSystemInfoSync()
        isPcHost ??= info.appName === 'douyin_web' || info.platform === 'windows'
        return info
      },
      // 转屏回调只作通知；视口仍取 getSystemInfoSync 的逻辑尺寸，而非事件中的方向。
      onWindowResize: canWatchOrientation ? onDeviceOrientationChange.bind(sdk) : undefined,
      offWindowResize: canWatchOrientation ? offDeviceOrientationChange.bind(sdk) : undefined,
      get vibrateShort() {
        return isPcHost ? undefined : haptics?.vibrateShort
      },
      get vibrateLong() {
        return isPcHost ? undefined : haptics?.vibrateLong
      },
      onKeyDown: bindPcInput(sdk.onKeyDown),
      offKeyDown: bindPcInput(sdk.offKeyDown),
      onKeyUp: bindPcInput(sdk.onKeyUp),
      offKeyUp: bindPcInput(sdk.offKeyUp),
      onMouseMove: bindPcInput(sdk.onMouseMove),
      offMouseMove: bindPcInput(sdk.offMouseMove),
      onMouseDown: bindPcInput(sdk.onMouseDown),
      offMouseDown: bindPcInput(sdk.offMouseDown),
      onMouseUp: bindPcInput(sdk.onMouseUp),
      offMouseUp: bindPcInput(sdk.offMouseUp),
      onWheel: bindPcInput(sdk.onWheel),
      offWheel: bindPcInput(sdk.offWheel),
      get startAccelerometer(): MiniGameAccelerometerHost['startAccelerometer'] {
        const start = sdk.startAccelerometer
        return start && (({ success, fail }) => {
          if (isPcHost) {
            fail()
            return
          }
          // 抖音使用固定采样频率，启动接口不接受 interval。
          start.call(sdk, { success, fail })
        })
      },
      get stopAccelerometer() { return sdk.stopAccelerometer?.bind(sdk) },
      get onAccelerometerChange() { return sdk.onAccelerometerChange?.bind(sdk) },
      get offAccelerometerChange() { return sdk.offAccelerometerChange?.bind(sdk) },
      getLaunchOptionsSync: getLaunchOptions && (() => toGameEntry(getLaunchOptions())),
      onShow(callback) {
        show = callback
        sdk.onShow(onShow)
      },
      offShow() {
        show = undefined
        sdk.offShow(onShow)
      },
      onHide: sdk.onHide.bind(sdk),
      offHide: sdk.offHide.bind(sdk),
      get getNetworkType() { return sdk.getNetworkType?.bind(sdk) },
      get onNetworkStatusChange() { return sdk.onNetworkStatusChange?.bind(sdk) },
      get offNetworkStatusChange() { return sdk.offNetworkStatusChange?.bind(sdk) },
      onTouchStart: touchStart.subscribe,
      offTouchStart: touchStart.unsubscribe,
      onTouchMove: touchMove.subscribe,
      offTouchMove: touchMove.unsubscribe,
      onTouchEnd: touchEnd.subscribe,
      offTouchEnd: touchEnd.unsubscribe,
      onTouchCancel: touchCancel.subscribe,
      offTouchCancel: touchCancel.unsubscribe,
    }),
  })
}
