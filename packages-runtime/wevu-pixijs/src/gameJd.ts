import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, MiniGameHost, MiniGameWindowInfo } from './game'
import { startMiniGame } from './game'
import { stringifySaveValue } from './gameSave'

type NativeReadFile = ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']
type JdReadOptions = Omit<Parameters<NativeReadFile>[0], 'encoding'>

type NativeMethod
  = 'createImage' | 'createInnerAudioContext' | 'getEnterOptionsSync' | 'getLaunchOptionsSync'
    | 'onShow' | 'offShow' | 'onHide' | 'offHide' | 'onWindowResize' | 'offWindowResize'
    | 'onTouchStart' | 'offTouchStart' | 'onTouchMove' | 'offTouchMove'
    | 'onTouchEnd' | 'offTouchEnd' | 'onTouchCancel' | 'offTouchCancel' | 'removeStorageSync'

declare const jd: Pick<MiniGameHost, NativeMethod> & {
  createCanvas: () => CanvasTarget
  getWindowInfo?: () => MiniGameWindowInfo
  getSystemInfoSync: () => MiniGameWindowInfo
  getFileSystemManager?: () => { readFile: (options: JdReadOptions) => void }
  getStorageSync?: (key: string) => string | undefined
  setStorageSync?: (key: string, data: string) => void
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

/** 在京东小游戏启动玩法；可传入已有上屏画布，返回可重复调用的停止函数。 */
export function startJdGame(create: CreateMiniGame, canvas?: CanvasTarget): () => void {
  if (typeof jd === 'undefined') {
    throw new Error('startJdGame requires the JD Mini Game runtime (jd)')
  }
  const sdk = jd
  const createCanvas = sdk.createCanvas.bind(sdk)
  const files = sdk.getFileSystemManager?.bind(sdk)
  const getSave = sdk.getStorageSync?.bind(sdk)
  const setSave = sdk.setStorageSync?.bind(sdk)
  return startMiniGame(create, {
    canvas,
    createOffscreenCanvas: createCanvas,
    readAssetText: files && (async (filePath) => {
      const data = await new Promise<string | ArrayBuffer>((resolve, reject) => {
        files().readFile({ filePath, success: result => resolve(result.data), fail: reject })
      })
      if (typeof data === 'string') {
        throw new TypeError(`Expected UTF-8 bytes for JD game asset: ${filePath}`)
      }
      return decodeAssetText(data)
    }),
    host: {
      createCanvas,
      createImage: sdk.createImage?.bind(sdk),
      createInnerAudioContext: sdk.createInnerAudioContext?.bind(sdk),
      getFileSystemManager: files,
      getWindowInfo: (sdk.getWindowInfo ?? sdk.getSystemInfoSync).bind(sdk),
      getEnterOptionsSync: sdk.getEnterOptionsSync?.bind(sdk),
      getLaunchOptionsSync: sdk.getLaunchOptionsSync?.bind(sdk),
      getStorageSync: getSave && ((key) => {
        const text = getSave(key)
        return text ? JSON.parse(text) : undefined
      }),
      setStorageSync: setSave && ((key, value) => setSave(key, stringifySaveValue(value))),
      removeStorageSync: sdk.removeStorageSync?.bind(sdk),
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
    },
  })
}
