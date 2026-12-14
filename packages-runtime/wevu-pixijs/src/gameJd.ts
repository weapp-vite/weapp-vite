import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, GameStartOptions, MiniGameHost, MiniGameWindowInfo } from './game'
import type { MiniGameAccelerometerHost } from './gameAccelerometer'
import type { FixedGameHapticsHost } from './gameHaptics'
import type { MiniGameSubpackageProgress } from './gameSubpackages'
import { checkGameStartOptions, startHostedGame } from './game'
import { withAccelerometerOwner } from './gameAccelerometer'
import { bindFixedGameHaptics } from './gameHaptics'
import { createNativeJsonStorage } from './gameSave'
import { bindPortableGameShare } from './gameShare'

type NativeReadFile = ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']
type JdReadOptions = Omit<Parameters<NativeReadFile>[0], 'encoding'>
type NativeDownload = NonNullable<MiniGameHost['downloadFile']>
type NativeSubpackage = NonNullable<MiniGameHost['loadSubpackage']>
type JdSubpackageProgress = Record<keyof MiniGameSubpackageProgress, unknown>

type NativeMethod
  = 'createImage' | 'createInnerAudioContext' | 'getEnterOptionsSync' | 'getLaunchOptionsSync'
    | 'onShow' | 'offShow' | 'onHide' | 'offHide' | 'onWindowResize' | 'offWindowResize'
    | 'onTouchStart' | 'offTouchStart' | 'onTouchMove' | 'offTouchMove'
    | 'onShareAppMessage' | 'offShareAppMessage'
    | 'onTouchEnd' | 'offTouchEnd' | 'onTouchCancel' | 'offTouchCancel' | 'removeStorageSync'

declare const jd: Pick<MiniGameHost, NativeMethod> & MiniGameAccelerometerHost & FixedGameHapticsHost & {
  createCanvas: () => CanvasTarget
  getWindowInfo?: () => MiniGameWindowInfo
  getSystemInfoSync: () => MiniGameWindowInfo
  getFileSystemManager?: () => { readFile: (options: JdReadOptions) => void }
  downloadFile?: (options: Omit<Parameters<NativeDownload>[0], 'timeout' | 'enableHttp2' | 'enableQuic'>) => ReturnType<NativeDownload>
  loadSubpackage?: (options: Parameters<NativeSubpackage>[0]) => {
    onProgressUpdate?: (listener: (progress: JdSubpackageProgress) => void) => void
  } | void
  getStorageSync?: (key: string) => unknown
  setStorageSync?: (key: string, data: string) => void
  getStorageInfoSync?: () => { keys: readonly string[] }
}

function decodeAssetText(data: ArrayBuffer): string {
  // readFile 不声明 UTF-8 编码；用 JS 内建的 UTF-8 解码，不要求宿主提供 TextDecoder。
  let escaped = ''
  for (const byte of new Uint8Array(data)) {
    escaped += byte >= 0x80 || byte === 0x25 ? `%${byte.toString(16)}` : String.fromCharCode(byte)
  }
  const text = decodeURIComponent(escaped)
  return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text
}

function progressNumber(value: unknown): number {
  if (typeof value === 'number') {
    return value
  }
  return typeof value === 'string' && value.trim() ? Number(value) : Number.NaN
}

function reportSubpackageProgress(source: JdSubpackageProgress, listener: (progress: MiniGameSubpackageProgress) => void) {
  // 京东文档将分包百分比标为字符串；玩法始终收到数字，不补造缺失的字节计数。
  const progress = progressNumber(source.progress)
  const totalBytesWritten = progressNumber(source.totalBytesWritten)
  const totalBytesExpectedToWrite = progressNumber(source.totalBytesExpectedToWrite)
  if (progress >= 0 && progress <= 100
    && Number.isFinite(totalBytesWritten) && totalBytesWritten >= 0
    && Number.isFinite(totalBytesExpectedToWrite) && totalBytesExpectedToWrite >= 0) {
    listener({ progress, totalBytesWritten, totalBytesExpectedToWrite })
  }
}

/** 在京东小游戏启动玩法；可传入已有上屏画布，返回可重复调用的停止函数。 */
export function startJdGame(create: CreateMiniGame, options?: GameStartOptions): () => void {
  checkGameStartOptions(options)
  if (typeof jd === 'undefined') {
    throw new Error('startJdGame requires the JD Mini Game runtime (jd)')
  }
  const sdk = jd
  const createCanvas = sdk.createCanvas.bind(sdk)
  const files = sdk.getFileSystemManager?.bind(sdk)
  const getSave = sdk.getStorageSync?.bind(sdk)
  const setSave = sdk.setStorageSync?.bind(sdk)
  const removeSave = sdk.removeStorageSync?.bind(sdk)
  const download = sdk.downloadFile?.bind(sdk)
  const loadSubpackage = sdk.loadSubpackage?.bind(sdk)
  const haptics = bindFixedGameHaptics(sdk)
  return startHostedGame(create, {
    canvas: options?.canvas,
    maxCachedImages: options?.maxCachedImages,
    maxCachedImageBytes: options?.maxCachedImageBytes,
    createOffscreenCanvas: createCanvas,
    storage: getSave && setSave && removeSave ? createNativeJsonStorage(getSave, setSave, removeSave, sdk.getStorageInfoSync?.bind(sdk)) : undefined,
    readAssetText: files && (async (filePath) => {
      const data = await new Promise<string | ArrayBuffer>((resolve, reject) => {
        files().readFile({ filePath, success: result => resolve(result.data), fail: reject })
      })
      if (typeof data === 'string') {
        throw new TypeError(`Expected UTF-8 bytes for JD game asset: ${filePath}`)
      }
      return decodeAssetText(data)
    }),
    host: withAccelerometerOwner(sdk, {
      createCanvas,
      ...bindPortableGameShare(sdk, { requireImage: true }),
      createImage: sdk.createImage?.bind(sdk),
      createInnerAudioContext: sdk.createInnerAudioContext?.bind(sdk),
      getFileSystemManager: files,
      downloadFile: download && (({ timeout, enableHttp2, enableQuic, ...request }) => {
        if (timeout !== undefined || enableHttp2 !== undefined || enableQuic !== undefined) {
          throw new Error('JD mini-game downloadFile does not support timeout, enableHttp2 or enableQuic')
        }
        return download(request)
      }),
      loadSubpackage: loadSubpackage && ((request) => {
        const task = loadSubpackage(request)
        return task && {
          onProgressUpdate(listener) {
            task.onProgressUpdate?.(progress => reportSubpackageProgress(progress, listener))
          },
        }
      }),
      getWindowInfo: (sdk.getWindowInfo ?? sdk.getSystemInfoSync).bind(sdk),
      getEnterOptionsSync: sdk.getEnterOptionsSync?.bind(sdk),
      getLaunchOptionsSync: sdk.getLaunchOptionsSync?.bind(sdk),
      ...haptics,
      get startAccelerometer() { return sdk.startAccelerometer?.bind(sdk) },
      get stopAccelerometer() { return sdk.stopAccelerometer?.bind(sdk) },
      get onAccelerometerChange() { return sdk.onAccelerometerChange?.bind(sdk) },
      get offAccelerometerChange() { return sdk.offAccelerometerChange?.bind(sdk) },
      onShow: sdk.onShow.bind(sdk),
      offShow: sdk.offShow.bind(sdk),
      onHide: sdk.onHide.bind(sdk),
      offHide: sdk.offHide.bind(sdk),
      onWindowResize: sdk.onWindowResize?.bind(sdk),
      offWindowResize: sdk.offWindowResize?.bind(sdk),
      onTouchStart: sdk.onTouchStart.bind(sdk),
      offTouchStart: sdk.offTouchStart.bind(sdk),
      onTouchMove: sdk.onTouchMove.bind(sdk),
      offTouchMove: sdk.offTouchMove.bind(sdk),
      onTouchEnd: sdk.onTouchEnd.bind(sdk),
      offTouchEnd: sdk.offTouchEnd.bind(sdk),
      onTouchCancel: sdk.onTouchCancel.bind(sdk),
      offTouchCancel: sdk.offTouchCancel.bind(sdk),
    }),
  })
}
