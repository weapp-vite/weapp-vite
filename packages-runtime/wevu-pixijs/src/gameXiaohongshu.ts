import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, GameStartOptions, MiniGameEntry, MiniGameHost } from './game'
import type { MiniGameHapticsHost } from './gameHaptics'
import { checkGameStartOptions, startHostedGame } from './game'
import { createNativeJsonStorage } from './gameSave'
import { bindPortableGameShare } from './gameShare'

type TouchMethod = `${'on' | 'off'}Touch${'Start' | 'Move' | 'End' | 'Cancel'}`
type XiaohongshuEntry = Pick<MiniGameEntry, 'path' | 'query'> & { scene?: string | number }
type XiaohongshuShowListener = (entry?: XiaohongshuEntry) => void
type XiaohongshuDownloadRequest = Omit<Parameters<NonNullable<MiniGameHost['downloadFile']>>[0], 'enableHttp2' | 'enableQuic'>
type NativeSubpackage = NonNullable<MiniGameHost['loadSubpackage']>

interface XiaohongshuStorageInfo {
  keys: readonly string[]
}

type NativeMethod
  = TouchMethod | 'onHide' | 'offHide'
    | 'createImage' | 'createInnerAudioContext' | 'onShareAppMessage' | 'offShareAppMessage'

declare const xhs: Pick<MiniGameHost, NativeMethod> & MiniGameHapticsHost & {
  createCanvas: () => CanvasTarget
  downloadFile?: (request: XiaohongshuDownloadRequest) => void
  loadSubpackage?: (options: Omit<Parameters<NativeSubpackage>[0], 'complete'>) => ReturnType<NativeSubpackage>
  getSystemInfoSync: MiniGameHost['getWindowInfo']
  getEnterOptionsSync?: () => XiaohongshuEntry | undefined
  getLaunchOptionsSync?: () => XiaohongshuEntry | undefined
  onShow: (listener: XiaohongshuShowListener) => void
  offShow: (listener: XiaohongshuShowListener) => void
  getStorageSync?: (key: string) => { data?: unknown } | undefined
  setStorageSync?: (key: string, data: string) => void
  getStorageInfoSync?: () => XiaohongshuStorageInfo | { data?: XiaohongshuStorageInfo } | undefined
}

function nativeEntry(entry?: XiaohongshuEntry): MiniGameEntry | undefined {
  if (entry) {
    const { path, query, scene } = entry
    // 数字场景原样保留，不把宿主字符串强转成数字。
    return { path, query, ...(typeof scene === 'number' && { scene }) }
  }
}

function createXiaohongshuStorage(sdk: typeof xhs) {
  const { getStorageSync, setStorageSync, getStorageInfoSync } = sdk
  if (!getStorageSync || !setStorageSync) {
    return
  }
  // 小红书小游戏公开了同步读写示例，但未给出同步删除的调用契约。
  return createNativeJsonStorage(
    key => getStorageSync.call(sdk, key)?.data,
    setStorageSync.bind(sdk),
    undefined,
    getStorageInfoSync && (() => {
      const result = getStorageInfoSync.call(sdk)
      // Android 把信息放在 data 里，iOS 直接返回。
      const info = result && 'keys' in result ? result : result?.data
      if (!info || !Array.isArray(info.keys)) {
        throw new TypeError('Xiaohongshu storage info did not return keys')
      }
      for (const key of info.keys) {
        if (typeof key !== 'string') {
          throw new TypeError('Xiaohongshu storage info returned a non-string key')
        }
      }
      return info
    }),
  )
}

/** 在已有小红书小游戏宿主中启动玩法；可复用已创建的上屏画布，返回可重复调用的停止函数。 */
export function startXiaohongshuGame(create: CreateMiniGame, options?: GameStartOptions): () => void {
  checkGameStartOptions(options)
  if (typeof xhs === 'undefined') {
    throw new Error('startXiaohongshuGame requires the Xiaohongshu Mini Game runtime (xhs)')
  }
  const sdk = xhs
  const createCanvas = sdk.createCanvas.bind(sdk)
  const downloadFile = sdk.downloadFile
  const loadSubpackage = sdk.loadSubpackage
  const getEnterOptions = sdk.getEnterOptionsSync?.bind(sdk)
  const getLaunchOptions = sdk.getLaunchOptionsSync?.bind(sdk)
  let show: Parameters<MiniGameHost['onShow']>[0] | undefined
  const onShow: XiaohongshuShowListener = entry => show?.(nativeEntry(entry))
  return startHostedGame(create, {
    canvas: options?.canvas,
    maxCachedImages: options?.maxCachedImages,
    maxCachedImageBytes: options?.maxCachedImageBytes,
    storage: createXiaohongshuStorage(sdk),
    createOffscreenCanvas: createCanvas,
    host: {
      createCanvas,
      ...bindPortableGameShare(sdk),
      createImage: sdk.createImage?.bind(sdk),
      createInnerAudioContext: sdk.createInnerAudioContext?.bind(sdk),
      downloadFile: downloadFile && (({ enableHttp2, enableQuic, ...request }) => {
        if (enableHttp2 !== undefined || enableQuic !== undefined) {
          throw new TypeError('Xiaohongshu downloadAsset does not support enableHttp2 or enableQuic')
        }
        // 官方只提供回调结果，不承诺返回可取消或监听进度的任务。
        downloadFile.call(sdk, request)
      }),
      loadSubpackage: loadSubpackage && (({ name, success, fail }) => loadSubpackage.call(sdk, { name, success, fail })),
      vibrateShort: sdk.vibrateShort?.bind(sdk),
      vibrateLong: sdk.vibrateLong?.bind(sdk),
      getWindowInfo: sdk.getSystemInfoSync.bind(sdk),
      getEnterOptionsSync: getEnterOptions && (() => nativeEntry(getEnterOptions())),
      getLaunchOptionsSync: getLaunchOptions && (() => nativeEntry(getLaunchOptions())),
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
      onTouchStart: sdk.onTouchStart.bind(sdk),
      offTouchStart: sdk.offTouchStart.bind(sdk),
      onTouchMove: sdk.onTouchMove.bind(sdk),
      offTouchMove: sdk.offTouchMove.bind(sdk),
      onTouchEnd: sdk.onTouchEnd.bind(sdk),
      offTouchEnd: sdk.offTouchEnd.bind(sdk),
      onTouchCancel: sdk.onTouchCancel.bind(sdk),
      offTouchCancel: sdk.offTouchCancel.bind(sdk),
    },
  })
}
