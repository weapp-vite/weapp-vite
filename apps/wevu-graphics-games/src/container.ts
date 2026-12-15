import type { CreateMiniGame, MiniGameHost } from '@wevu/pixijs/game'
import { startMiniGame } from '@wevu/pixijs/game'

type TouchEventName = `Touch${'Start' | 'Move' | 'End' | 'Cancel'}`
interface Contact { identifier: number, x: number, y: number }
type Listener = (event: { touches: Contact[], changedTouches: Contact[], timestampMs?: number }) => void
type Handler = Parameters<MiniGameHost['onTouchStart']>[0]

declare const wx: Pick<MiniGameHost, 'getWindowInfo' | 'onShow' | 'offShow' | 'onHide' | 'offHide' | 'onWindowResize' | 'offWindowResize' | 'onKeyDown' | 'offKeyDown' | 'onKeyUp' | 'offKeyUp'>
  & Required<Pick<MiniGameHost, 'createCanvas'>>
  & Record<`on${TouchEventName}` | `off${TouchEventName}`, (listener: Listener) => void>

function point({ identifier, x, y }: Contact) {
  return { identifier, clientX: x, clientY: y }
}

/** 把 game.event 的窗口坐标交给小游戏输入层。缩放和多指跟踪仍只由游戏运行时处理。 */
export function startContainerGame(create: CreateMiniGame) {
  const listeners = new Map<Handler, Listener>()
  function on(name: TouchEventName, callback: Handler) {
    const listener: Listener = event => callback({
      touches: event.touches.map(point),
      changedTouches: event.changedTouches.map(point),
      timeStamp: event.timestampMs,
    })
    listeners.set(callback, listener)
    wx[`on${name}`](listener)
  }
  function off(name: TouchEventName, callback: Handler) {
    const listener = listeners.get(callback)
    if (listener) {
      listeners.delete(callback)
      wx[`off${name}`](listener)
    }
  }
  return startMiniGame(create, {
    canvas: wx.createCanvas(),
    host: {
      getWindowInfo: () => wx.getWindowInfo(),
      onShow: wx.onShow,
      offShow: wx.offShow,
      onHide: wx.onHide,
      offHide: wx.offHide,
      onWindowResize: wx.onWindowResize,
      offWindowResize: wx.offWindowResize,
      onKeyDown: wx.onKeyDown,
      offKeyDown: wx.offKeyDown,
      onKeyUp: wx.onKeyUp,
      offKeyUp: wx.offKeyUp,
      onTouchStart: callback => on('TouchStart', callback),
      offTouchStart: callback => off('TouchStart', callback),
      onTouchMove: callback => on('TouchMove', callback),
      offTouchMove: callback => off('TouchMove', callback),
      onTouchEnd: callback => on('TouchEnd', callback),
      offTouchEnd: callback => off('TouchEnd', callback),
      onTouchCancel: callback => on('TouchCancel', callback),
      offTouchCancel: callback => off('TouchCancel', callback),
    },
  })
}
