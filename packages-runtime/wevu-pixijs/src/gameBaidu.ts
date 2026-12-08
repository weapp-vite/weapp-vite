import type { CanvasTarget } from './canvas'
import type { CreateMiniGame, MiniGameEntry, MiniGameHost, MiniGameWindowInfo } from './game'
import type { GameTouch } from './gameInput'
import type { WholeGameFileSystem } from './gameWholeFileAssets'
import { startMiniGame } from './game'
import { createWholeFileAssetReaders } from './gameWholeFileAssets'

type TouchPhase = 'Start' | 'Move' | 'End' | 'Cancel'
type BaiduTouch = Pick<GameTouch, 'touches' | 'changedTouches'> & { timestamp?: number }
type BaiduTouchListener = (event: BaiduTouch) => void
type BaiduEntry = Pick<MiniGameEntry, 'query' | 'scene' | 'shareTicket'> & {
  referrerInfo?: MiniGameEntry['referrerInfo'] & { appKey?: string }
}
type BaiduShowListener = (entry?: BaiduEntry) => void

declare const swan: Pick<MiniGameHost, 'createImage' | 'onHide' | 'offHide'> & {
  createCanvas: () => CanvasTarget
  loadFont?: (path: string) => string | undefined
  getSystemInfoSync: () => MiniGameWindowInfo
  getLaunchOptionsSync?: () => BaiduEntry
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

/** 在百度小游戏启动玩法；可传入已有上屏画布，返回可重复调用的停止函数。 */
export function startBaiduGame(create: CreateMiniGame, canvas?: CanvasTarget): () => void {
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

  return startMiniGame(create, {
    ...createWholeFileAssetReaders(sdk.getFileSystemManager?.bind(sdk), 'Baidu'),
    canvas,
    createOffscreenCanvas: createCanvas,
    host: {
      createCanvas,
      createImage: sdk.createImage?.bind(sdk),
      loadFont: loadFont && (path => loadFont(path) ?? null),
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
