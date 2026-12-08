import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, MiniGameEntry, MiniGameHost, MiniGameWindowInfo } from './game'
import { startMiniGame } from './game'

interface DouyinEntry {
  readonly query?: MiniGameEntry['query']
  readonly refererInfo?: MiniGameEntry['referrerInfo']
}

interface DouyinFileSystem {
  readFile: (options: {
    filePath: string
    encoding?: 'utf8'
    success: (result: { data: string | ArrayBuffer }) => void
    fail: (error: { errMsg: string }) => void
  }) => void
}

type DouyinShowCallback = (entry?: DouyinEntry) => void

type TouchMethod = `${'on' | 'off'}Touch${'Start' | 'Move' | 'End' | 'Cancel'}`

declare const tt: Pick<MiniGameHost, 'createImage' | 'loadFont' | 'onHide' | 'offHide' | TouchMethod> & {
  createCanvas: () => CanvasTarget
  getSystemInfoSync: () => MiniGameWindowInfo
  getLaunchOptionsSync?: () => DouyinEntry
  getFileSystemManager?: () => DouyinFileSystem
  onShow: (callback: DouyinShowCallback) => void
  offShow: (callback: DouyinShowCallback) => void
}

function toGameEntry(entry?: DouyinEntry): MiniGameEntry | undefined {
  if (entry) {
    // 抖音 scene 是平台字符串，不转成微信的数字场景值。
    return { query: entry.query, referrerInfo: entry.refererInfo }
  }
}

function readFile(files: DouyinFileSystem, filePath: string, encoding?: 'utf8'): Promise<string | ArrayBuffer> {
  return new Promise((resolve, reject) => {
    files.readFile({
      filePath,
      ...(encoding && { encoding }),
      success: ({ data }) => resolve(data),
      fail: ({ errMsg }) => reject(new Error(`Could not read Douyin game asset "${filePath}": ${errMsg}`)),
    })
  })
}

/** 在抖音小游戏入口启动玩法。若已创建上屏画布，传入该画布；返回可重复调用的停止函数。 */
export function startDouyinGame(create: CreateMiniGame, canvas?: CanvasTarget): () => void {
  if (typeof tt === 'undefined') {
    throw new Error('startDouyinGame requires the Douyin Mini Game runtime (tt)')
  }
  const sdk = tt
  const createCanvas = sdk.createCanvas.bind(sdk)
  const getFiles = sdk.getFileSystemManager?.bind(sdk)
  let show: Parameters<MiniGameHost['onShow']>[0] | undefined
  const getLaunchOptions = sdk.getLaunchOptionsSync?.bind(sdk)
  const onShow: DouyinShowCallback = entry => show?.(toGameEntry(entry))
  return startMiniGame(create, {
    canvas,
    // 两个平台都约定首个画布上屏；传入上屏画布后，后续可继续创建离屏画布。
    createOffscreenCanvas: createCanvas,
    host: {
      createCanvas,
      createImage: sdk.createImage?.bind(sdk),
      loadFont: sdk.loadFont?.bind(sdk),
      getWindowInfo: sdk.getSystemInfoSync.bind(sdk),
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
      onTouchStart: sdk.onTouchStart.bind(sdk),
      offTouchStart: sdk.offTouchStart.bind(sdk),
      onTouchMove: sdk.onTouchMove.bind(sdk),
      offTouchMove: sdk.offTouchMove.bind(sdk),
      onTouchEnd: sdk.onTouchEnd.bind(sdk),
      offTouchEnd: sdk.offTouchEnd.bind(sdk),
      onTouchCancel: sdk.onTouchCancel.bind(sdk),
      offTouchCancel: sdk.offTouchCancel.bind(sdk),
    },
    readAssetText: getFiles && (async (path) => {
      const data = await readFile(getFiles(), path, 'utf8')
      if (typeof data !== 'string') {
        throw new TypeError(`Expected UTF-8 text for game asset: ${path}`)
      }
      return data
    }),
    readAssetBytes: getFiles && (async (path, range) => {
      const data = await readFile(getFiles(), path)
      if (typeof data === 'string') {
        throw new TypeError(`Expected ArrayBuffer for game asset: ${path}`)
      }
      // 抖音的 readFile 不提供区间读取；仅在请求子区间时切片。
      const position = range?.position ?? 0
      const length = range?.length
      return position || length !== undefined
        ? data.slice(position, length === undefined ? undefined : position + length)
        : data
    }),
  })
}
