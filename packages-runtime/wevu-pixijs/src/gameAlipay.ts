import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, GameStartOptions, MiniGameEntry, MiniGameFileSystemHost, MiniGameHost, MiniGameVibration, MiniGameWindowInfo } from './game'
import type { MiniGameAccelerometerHost } from './gameAccelerometer'
import type { VibrationCallbacks, VibrationCompletion } from './gameHaptics'
import type { GameTouch } from './gameInput'
import type { MiniGameStorage } from './gameSave'
import { checkGameStartOptions, startHostedGame } from './game'
import { withAccelerometerOwner } from './gameAccelerometer'
import { MiniGameDownloadHttpError } from './gameDownloads'
import { acquireNativeScreenAwake } from './gameScreenAwake'

type TouchPhase = 'Start' | 'Move' | 'End' | 'Cancel'
type AlipayTouch = Pick<GameTouch, 'touches' | 'timeStamp'>
type AlipayTouchListener = (event: AlipayTouch) => void
type GameTouchListener = (event: GameTouch) => void
type AlipayEntry = Pick<MiniGameEntry, 'query' | 'referrerInfo'> & { scene?: string }
type ShowListener = (entry?: AlipayEntry) => void
type GameShowListener = (entry?: MiniGameEntry) => void

interface AlipayFileSystem {
  readFile: (options: {
    filePath: string
    encoding?: 'utf8'
    position?: number
    length?: number
    success: (result: { data: string | ArrayBuffer }) => void
    fail: (error: { error: number, errorMessage: string }) => void
  }) => void
}

interface AlipayStorageResult {
  data?: unknown
  success?: boolean
  error?: number
  errorMessage?: string
}

type NativeDownload = NonNullable<MiniGameHost['downloadFile']>
type AlipayDownload = (options: Omit<Parameters<NativeDownload>[0], 'enableHttp2' | 'enableQuic' | 'success' | 'fail'> & {
  success: (result: { apFilePath?: string, tempFilePath?: string, filePath?: string, statusCode?: number }) => void
  fail: (result: { error: number, errorMessage: string, statusCode?: number }) => void
}) => ReturnType<NativeDownload>

type AlipayLoadSubpackage = (options: Pick<Parameters<NonNullable<MiniGameHost['loadSubpackage']>>[0], 'name' | 'success' | 'fail'>) => void

declare const my: Pick<MiniGameHost, 'createImage' | 'getNetworkType' | 'loadFont' | 'onHide' | 'offHide' | 'onMemoryWarning' | 'offMemoryWarning' | 'onNetworkStatusChange' | 'offNetworkStatusChange' | 'vibrateLong'> & MiniGameAccelerometerHost & {
  createCanvas: () => CanvasTarget
  setKeepScreenOn?: MiniGameHost['setKeepScreenOn']
  downloadFile?: AlipayDownload
  loadSubpackage?: AlipayLoadSubpackage
  setClipboard?: (options: { text: string, success: () => void, fail: (error: { error: number, errorMessage: string }) => void }) => void
  canIUse?: (schema: string) => boolean
  vibrateShort?: (options: VibrationCallbacks & { type?: Exclude<MiniGameVibration, 'long'> }) => VibrationCompletion
  getSystemInfoSync: () => MiniGameWindowInfo
  getWindowInfo?: () => MiniGameWindowInfo
  getEnterOptionsSync?: () => AlipayEntry
  getLaunchOptionsSync?: () => AlipayEntry
  getStorageSync?: (options: { key: string }) => AlipayStorageResult
  setStorageSync?: (options: { key: string, data: unknown }) => AlipayStorageResult
  removeStorageSync?: (options: { key: string }) => AlipayStorageResult | undefined
  getFileSystemManager?: () => AlipayFileSystem
  onShow: (listener: ShowListener) => void
  offShow: (listener: ShowListener) => void
} & Record<`${'on' | 'off'}Touch${TouchPhase}`, (listener: AlipayTouchListener) => void>

function toGameEntry(entry?: AlipayEntry): MiniGameEntry | undefined {
  // 支付宝的场景是字符串，不透传为微信的数字场景类型。
  return entry && { query: entry.query, referrerInfo: entry.referrerInfo }
}

function createAlipayStorage(sdk: typeof my): MiniGameStorage | undefined {
  const get = sdk.getStorageSync?.bind(sdk)
  const set = sdk.setStorageSync?.bind(sdk)
  const remove = sdk.removeStorageSync?.bind(sdk)
  if (!get || !set || !remove) {
    return
  }
  function unwrap(result?: AlipayStorageResult) {
    if (result?.success === false || result?.error) {
      throw Object.defineProperty(new Error(result.errorMessage || 'Alipay synchronous storage failed'), 'cause', {
        value: result,
        writable: true,
        configurable: true,
      })
    }
    return result?.data
  }
  return {
    get: key => unwrap(get({ key })),
    set(key, data) { unwrap(set({ key, data })) },
    remove(key) { unwrap(remove({ key })) },
  }
}

/** 在支付宝小游戏启动玩法；可传入已有上屏画布，返回可重复调用的停止函数。 */
export function startAlipayGame(create: CreateMiniGame, options?: GameStartOptions): () => void {
  checkGameStartOptions(options)
  if (typeof my === 'undefined') {
    throw new Error('startAlipayGame requires the Alipay Mini Game runtime (my)')
  }
  const sdk = my
  const createCanvas = sdk.createCanvas.bind(sdk)
  const readWindow = (sdk.getWindowInfo ?? sdk.getSystemInfoSync).bind(sdk)
  const getEnterOptions = sdk.getEnterOptionsSync?.bind(sdk)
  const getLaunchOptions = sdk.getLaunchOptionsSync?.bind(sdk)
  const getFiles = sdk.getFileSystemManager?.bind(sdk)
  const setClipboard = sdk.setClipboard
  const vibrateShort = sdk.vibrateShort
  const files: ReturnType<NonNullable<MiniGameFileSystemHost['getFileSystemManager']>> | undefined = getFiles && {
    readFile({ filePath, fail, ...request }) {
      getFiles().readFile({
        ...request,
        filePath: filePath.startsWith('./') ? filePath.slice(2) : filePath,
        fail: ({ error, errorMessage }) => fail(new Error(`Could not read Alipay game asset "${filePath}" (${error}): ${errorMessage}`)),
      })
    },
  }

  let screenTop = 0
  let originRevision = 0
  let previousTouches: GameTouch['touches'] = []
  let foreground = true
  let move: GameTouchListener | undefined
  const touchListeners: Partial<Record<TouchPhase, AlipayTouchListener>> = {}
  function subscribe(phase: TouchPhase, callback: GameTouchListener) {
    const listener: AlipayTouchListener = ({ touches: screenTouches, timeStamp }) => {
      if (!foreground) {
        return
      }
      const revision = originRevision
      const touches = screenTop === 0
        ? screenTouches
        : screenTouches.map(point => ({ ...point, clientY: point.clientY - screenTop }))
      // 支付宝只承诺返回仍在屏幕上的触点。抬起、取消使用上一次已知位置。
      const before = previousTouches
      previousTouches = touches
      if (before.length && touches.length) {
        const moved = touches.filter(point => before.some(last => last.identifier === point.identifier
          && (last.clientX !== point.clientX || last.clientY !== point.clientY)))
        if (moved.length) {
          // 同一个快照里仍按住的手指也可能移动，先更新它们，再派发按下或抬起。
          move?.({ touches, changedTouches: moved, timeStamp })
        }
      }
      if (phase === 'Move' || previousTouches !== touches || revision !== originRevision) {
        return
      }
      const changedTouches = phase === 'Start'
        ? (before.length ? touches.filter(point => !before.some(last => last.identifier === point.identifier)) : touches)
        : (touches.length ? before.filter(point => !touches.some(next => next.identifier === point.identifier)) : before)
      if (changedTouches.length) {
        callback({ touches, changedTouches, timeStamp })
      }
    }
    if (phase === 'Move') {
      move = callback
    }
    touchListeners[phase] = listener
    sdk[`onTouch${phase}`](listener)
  }
  function unsubscribe(phase: TouchPhase) {
    const listener = touchListeners[phase]
    if (phase === 'Move') {
      move = undefined
    }
    if (listener) {
      delete touchListeners[phase]
      sdk[`offTouch${phase}`](listener)
    }
  }

  let show: GameShowListener | undefined
  let hide: (() => void) | undefined
  const onShow: ShowListener = (entry) => {
    foreground = true
    show?.(toGameEntry(entry))
  }
  function onHide() {
    foreground = false
    previousTouches = []
    hide?.()
  }

  return startHostedGame(create, {
    commitTouchOrigin(window) {
      const next = window.screenTop ?? 0
      if (next !== screenTop) {
        screenTop = next
        originRevision++
        return true
      }
      return false
    },
    canvas: options?.canvas,
    maxCachedImages: options?.maxCachedImages,
    maxCachedImageBytes: options?.maxCachedImageBytes,
    storage: createAlipayStorage(sdk),
    createOffscreenCanvas: createCanvas,
    host: withAccelerometerOwner(sdk, {
      createCanvas,
      acquireScreenAwake: () => acquireNativeScreenAwake(sdk),
      createImage: sdk.createImage?.bind(sdk),
      get downloadFile(): MiniGameHost['downloadFile'] {
        const download = sdk.downloadFile
        return download && (({ enableHttp2, enableQuic, success, fail, ...request }) => {
          if (enableHttp2 !== undefined || enableQuic !== undefined) {
            throw new TypeError('Alipay downloadAsset does not support enableHttp2 or enableQuic')
          }
          return download.call(sdk, {
            ...request,
            success({ apFilePath, tempFilePath, filePath, statusCode }) {
              // 官方约定只有 HTTP 200 走 success；旧基础库可能不返回 statusCode。
              success({ statusCode: statusCode ?? 200, filePath, tempFilePath: tempFilePath || apFilePath })
            },
            fail(result) {
              const { statusCode } = result
              if (typeof statusCode === 'number' && ((statusCode >= 100 && statusCode < 200) || (statusCode >= 300 && statusCode < 600))) {
                fail(new MiniGameDownloadHttpError(statusCode, result))
              }
              else {
                fail(result)
              }
            },
          })
        })
      },
      loadFont: sdk.loadFont?.bind(sdk),
      setClipboardData: setClipboard && (({ data, success, fail }) => {
        setClipboard.call(sdk, { text: data, success, fail })
      }),
      get loadSubpackage(): MiniGameHost['loadSubpackage'] {
        const load = sdk.loadSubpackage
        return load && (({ name, success, fail }) => {
          // 支付宝只承诺加载结果，不返回进度任务；不能用只下载不执行的预加载替代。
          load.call(sdk, { name, success, fail })
        })
      },
      vibrateShort: vibrateShort && (({ type, success, fail }) => {
        // 旧版支持默认短振，但不一定识别强度参数。
        if (type === 'light') {
          return vibrateShort.call(sdk, { success, fail })
        }
        if (sdk.canIUse?.('vibrateShort.object.type')) {
          return vibrateShort.call(sdk, { type, success, fail })
        }
        fail(undefined)
      }),
      vibrateLong: sdk.vibrateLong?.bind(sdk),
      onMemoryWarning: sdk.onMemoryWarning?.bind(sdk),
      offMemoryWarning: sdk.offMemoryWarning?.bind(sdk),
      get getNetworkType() { return sdk.getNetworkType?.bind(sdk) },
      get onNetworkStatusChange() { return sdk.onNetworkStatusChange?.bind(sdk) },
      get offNetworkStatusChange() { return sdk.offNetworkStatusChange?.bind(sdk) },
      get startAccelerometer() { return sdk.startAccelerometer?.bind(sdk) },
      get stopAccelerometer() { return sdk.stopAccelerometer?.bind(sdk) },
      get onAccelerometerChange() { return sdk.onAccelerometerChange?.bind(sdk) },
      get offAccelerometerChange() { return sdk.offAccelerometerChange?.bind(sdk) },
      getWindowInfo: readWindow,
      getEnterOptionsSync: getEnterOptions && (() => toGameEntry(getEnterOptions())),
      getLaunchOptionsSync: getLaunchOptions && (() => toGameEntry(getLaunchOptions())),
      getFileSystemManager: files && (() => files),
      onShow(listener) {
        show = listener
        sdk.onShow(onShow)
      },
      offShow() {
        show = undefined
        sdk.offShow(onShow)
      },
      onHide(listener) {
        hide = listener
        sdk.onHide(onHide)
      },
      offHide() {
        hide = undefined
        foreground = false
        previousTouches = []
        sdk.offHide(onHide)
      },
      onTouchStart: listener => subscribe('Start', listener),
      offTouchStart: () => unsubscribe('Start'),
      onTouchMove: listener => subscribe('Move', listener),
      offTouchMove: () => unsubscribe('Move'),
      onTouchEnd: listener => subscribe('End', listener),
      offTouchEnd: () => unsubscribe('End'),
      onTouchCancel: listener => subscribe('Cancel', listener),
      offTouchCancel: () => unsubscribe('Cancel'),
    }),
  })
}
