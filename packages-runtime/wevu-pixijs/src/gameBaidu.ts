import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, GameStartOptions, MiniGameEntry, MiniGameHost, MiniGameWindowInfo } from './game'
import type { FixedGameHapticsHost } from './gameHaptics'
import type { GameTouch } from './gameInput'
import type { MiniGameStorage } from './gameSave'
import type { WholeGameFileSystem } from './gameWholeFileAssets'
import { checkGameStartOptions, startHostedGame } from './game'
import { bindFixedGameHaptics } from './gameHaptics'
import { createNativeJsonStorage } from './gameSave'
import { bindPortableGameShare } from './gameShare'
import { createWholeFileAssetReaders } from './gameWholeFileAssets'

type TouchPhase = 'Start' | 'Move' | 'End' | 'Cancel'
type BaiduTouch = Pick<GameTouch, 'touches' | 'changedTouches'> & { timestamp?: number }
type BaiduTouchListener = (event: BaiduTouch) => void
type BaiduEntry = Pick<MiniGameEntry, 'query' | 'scene' | 'shareTicket'> & {
  referrerInfo?: MiniGameEntry['referrerInfo'] & { appKey?: string }
}
type BaiduShowListener = (entry?: BaiduEntry) => void

declare const swan: Pick<MiniGameHost, 'createImage' | 'createInnerAudioContext' | 'downloadFile' | 'loadSubpackage' | 'onHide' | 'offHide' | 'onShareAppMessage' | 'offShareAppMessage'> & FixedGameHapticsHost & {
  createCanvas: () => CanvasTarget
  loadFont?: (path: string) => string | undefined
  getSystemInfoSync: () => MiniGameWindowInfo
  getLaunchOptionsSync?: () => BaiduEntry
  getStorageSync?: (key: string) => string | { data?: unknown } | undefined
  setStorageSync?: (key: string, value: string) => void
  removeStorageSync?: (key: string) => void
  getStorageInfoSync?: () => { keys: readonly string[] }
  getFileSystemManager?: () => WholeGameFileSystem
  onShow: (listener: BaiduShowListener) => void
  offShow: (listener: BaiduShowListener) => void
} & Record<`${'on' | 'off'}Touch${TouchPhase}`, (listener: BaiduTouchListener) => void>

function toGameEntry(entry?: BaiduEntry): MiniGameEntry | undefined {
  if (entry) {
    const { scene, query, shareTicket, referrerInfo } = entry
    // 回前台可能给出 appKey，它不是冷启动的 appId。
    return {
      ...(scene !== undefined && { scene }),
      ...(query !== undefined && { query }),
      ...(shareTicket !== undefined && { shareTicket }),
      ...(referrerInfo && {
        referrerInfo: {
          ...(referrerInfo.appId !== undefined && { appId: referrerInfo.appId }),
          ...(referrerInfo.extraData !== undefined && { extraData: referrerInfo.extraData }),
        },
      }),
    }
  }
}

function createBaiduStorage(sdk: typeof swan): MiniGameStorage | undefined {
  const get = sdk.getStorageSync?.bind(sdk)
  const set = sdk.setStorageSync?.bind(sdk)
  const remove = sdk.removeStorageSync?.bind(sdk)
  if (!get || !set || !remove) {
    return
  }
  return createNativeJsonStorage((key) => {
    const result = get(key)
    return typeof result === 'string' ? result : result?.data
  }, set, remove, sdk.getStorageInfoSync?.bind(sdk))
}

/** 在百度小游戏启动玩法；可传入已有上屏画布，返回可重复调用的停止函数。 */
export function startBaiduGame(create: CreateMiniGame, options?: GameStartOptions): () => void {
  checkGameStartOptions(options)
  if (typeof swan === 'undefined') {
    throw new Error('startBaiduGame requires the Baidu Mini Game runtime (swan)')
  }
  const sdk = swan
  const createCanvas = sdk.createCanvas.bind(sdk)
  const loadFont = sdk.loadFont?.bind(sdk)
  const getLaunchOptions = sdk.getLaunchOptionsSync?.bind(sdk)
  let show: Parameters<MiniGameHost['onShow']>[0] | undefined
  const onShow: BaiduShowListener = entry => show?.(toGameEntry(entry))

  const listeners: Partial<Record<TouchPhase, BaiduTouchListener>> = {}
  function subscribe(phase: TouchPhase, callback: (event: GameTouch) => void) {
    // 触点已相对于游戏容器，只需保留原生 changedTouches 并转接时间戳字段。
    const listener: BaiduTouchListener = ({ touches, changedTouches, timestamp }) => {
      callback({ touches, changedTouches, timeStamp: timestamp })
    }
    listeners[phase] = listener
    sdk[`onTouch${phase}`](listener)
  }
  function unsubscribe(phase: TouchPhase) {
    const listener = listeners[phase]
    if (listener) {
      delete listeners[phase]
      sdk[`offTouch${phase}`](listener)
    }
  }

  return startHostedGame(create, {
    ...createWholeFileAssetReaders(sdk.getFileSystemManager?.bind(sdk), 'Baidu'),
    canvas: options?.canvas,
    maxCachedImages: options?.maxCachedImages,
    maxCachedImageBytes: options?.maxCachedImageBytes,
    storage: createBaiduStorage(sdk),
    manageAudioInterruption: false,
    createOffscreenCanvas: createCanvas,
    host: {
      ...bindFixedGameHaptics(sdk),
      ...bindPortableGameShare(sdk),
      createCanvas,
      createImage: sdk.createImage?.bind(sdk),
      createInnerAudioContext: sdk.createInnerAudioContext?.bind(sdk),
      get downloadFile(): MiniGameHost['downloadFile'] {
        const download = sdk.downloadFile
        return download && (({ timeout, enableHttp2, enableQuic, ...request }) => {
          if (timeout !== undefined || enableHttp2 !== undefined || enableQuic !== undefined) {
            throw new TypeError('Baidu downloadAsset does not support timeout, enableHttp2 or enableQuic')
          }
          const { filePath, success } = request
          if (filePath !== undefined) {
            // 指定目标时百度成功回调可以不返回路径。
            request.success = result => success(result.filePath || result.tempFilePath ? result : { statusCode: result.statusCode, filePath })
          }
          return download.call(sdk, request)
        })
      },
      loadFont: loadFont && (path => loadFont(path) ?? null),
      loadSubpackage: sdk.loadSubpackage?.bind(sdk),
      getWindowInfo: sdk.getSystemInfoSync.bind(sdk),
      getLaunchOptionsSync: getLaunchOptions && (() => toGameEntry(getLaunchOptions())),
      onShow(listener) {
        show = listener
        sdk.onShow(onShow)
      },
      offShow() {
        show = undefined
        sdk.offShow(onShow)
      },
      onHide: sdk.onHide.bind(sdk),
      offHide: sdk.offHide.bind(sdk),
      onTouchStart: listener => subscribe('Start', listener),
      offTouchStart: () => unsubscribe('Start'),
      onTouchMove: listener => subscribe('Move', listener),
      offTouchMove: () => unsubscribe('Move'),
      onTouchEnd: listener => subscribe('End', listener),
      offTouchEnd: () => unsubscribe('End'),
      onTouchCancel: listener => subscribe('Cancel', listener),
      offTouchCancel: () => unsubscribe('Cancel'),
    },
  })
}
