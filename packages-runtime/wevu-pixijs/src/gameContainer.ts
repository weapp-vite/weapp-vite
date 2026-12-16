import type { CreateMiniGame, GameStartOptions, MiniGameHost } from './game'
import type { GameTouch } from './gameInput'
import { checkGameStartOptions, startHostedGame } from './game'

type Phase = 'Start' | 'Move' | 'End' | 'Cancel'
interface Contact { identifier: number, x: number, y: number }
type Listener = (event: { touches: Contact[], changedTouches: Contact[], timestampMs?: number }) => void

declare const wx: Pick<MiniGameHost, 'getWindowInfo' | 'createImage' | 'getStorageSync' | 'setStorageSync' | 'removeStorageSync'
| 'onShow' | 'offShow' | 'onHide' | 'offHide' | 'onWindowResize' | 'offWindowResize'
| 'onKeyDown' | 'offKeyDown' | 'onKeyUp' | 'offKeyUp' | 'onMemoryWarning' | 'offMemoryWarning'>
& Required<Pick<MiniGameHost, 'createCanvas'>>
& Record<`${'on' | 'off'}Touch${Phase}`, (listener: Listener) => void>

function point({ identifier, x, y }: Contact) {
  return { identifier, clientX: x, clientY: y }
}

export interface ContainerGameOptions extends GameStartOptions {
  /** 将玩法使用的本地图片名映射到构建器内联的图片地址；缓存和清除仍使用原名。 */
  imageSources?: Readonly<Record<string, string>>
}

/** 启动 weapp-container 小游戏，将 game.event 的窗口坐标和毫秒时间戳交给输入层。 */
export function startContainerGame(create: CreateMiniGame, options?: ContainerGameOptions): () => void {
  checkGameStartOptions(options)
  if (typeof wx === 'undefined') {
    throw new Error('startContainerGame requires the weapp-container game runtime (wx)')
  }
  const sdk = wx
  const listeners: Partial<Record<Phase, Listener>> = {}
  function on(phase: Phase, callback: (event: GameTouch) => void) {
    const listener: Listener = event => callback({
      touches: event.touches.map(point),
      changedTouches: event.changedTouches.map(point),
      timeStamp: event.timestampMs,
    })
    listeners[phase] = listener
    sdk[`onTouch${phase}`](listener)
  }
  function off(phase: Phase) {
    const listener = listeners[phase]
    if (listener) {
      delete listeners[phase]
      sdk[`offTouch${phase}`](listener)
    }
  }
  return startHostedGame(create, {
    // 容器的 createCanvas 始终返回同一屏幕，不能再把它当作离屏画布工厂。
    canvas: options?.canvas ?? sdk.createCanvas(),
    maxCachedImages: options?.maxCachedImages,
    maxCachedImageBytes: options?.maxCachedImageBytes,
    imageSources: options?.imageSources,
    host: {
      getWindowInfo: () => sdk.getWindowInfo(),
      createImage: sdk.createImage?.bind(sdk),
      getStorageSync: sdk.getStorageSync?.bind(sdk),
      setStorageSync: sdk.setStorageSync?.bind(sdk),
      removeStorageSync: sdk.removeStorageSync?.bind(sdk),
      onShow: sdk.onShow.bind(sdk),
      offShow: sdk.offShow.bind(sdk),
      onHide: sdk.onHide.bind(sdk),
      offHide: sdk.offHide.bind(sdk),
      onWindowResize: sdk.onWindowResize?.bind(sdk),
      offWindowResize: sdk.offWindowResize?.bind(sdk),
      onKeyDown: sdk.onKeyDown?.bind(sdk),
      offKeyDown: sdk.offKeyDown?.bind(sdk),
      onKeyUp: sdk.onKeyUp?.bind(sdk),
      offKeyUp: sdk.offKeyUp?.bind(sdk),
      onMemoryWarning: sdk.onMemoryWarning?.bind(sdk),
      offMemoryWarning: sdk.offMemoryWarning?.bind(sdk),
      onTouchStart: callback => on('Start', callback),
      offTouchStart: () => off('Start'),
      onTouchMove: callback => on('Move', callback),
      offTouchMove: () => off('Move'),
      onTouchEnd: callback => on('End', callback),
      offTouchEnd: () => off('End'),
      onTouchCancel: callback => on('Cancel', callback),
      offTouchCancel: () => off('Cancel'),
    },
  })
}
