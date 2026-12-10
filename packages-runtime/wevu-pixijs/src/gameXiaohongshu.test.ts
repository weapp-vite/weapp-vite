import type { MiniGameContext, MiniGameEntry } from './game'
import type { GameTouch } from './gameInput'
import { afterEach, expect, it, vi } from 'vitest'
import { startXiaohongshuGame } from './gameEntry'

function fakeXiaohongshu() {
  const show = new Set<(entry?: MiniGameEntry) => void>()
  const hide = new Set<() => void>()
  const start = new Set<(event: GameTouch) => void>()
  const sdk = {
    createCanvas: vi.fn(function (this: unknown) {
      expect(this).toBe(sdk)
      return { width: 1, height: 1, getContext: () => null }
    }),
    getSystemInfoSync() {
      expect(this).toBe(sdk)
      return { windowWidth: 360, windowHeight: 720, pixelRatio: 3, safeArea: { top: 64, bottom: 690 } }
    },
    getLaunchOptionsSync: () => ({ path: 'game.js', query: { bridge: '2' }, scene: '0042' }),
    onShow: (callback: Parameters<typeof show.add>[0]) => show.add(callback),
    offShow: (callback: Parameters<typeof show.add>[0]) => show.delete(callback),
    onHide: (callback: () => void) => hide.add(callback),
    offHide: (callback: () => void) => hide.delete(callback),
    onTouchStart: (callback: Parameters<typeof start.add>[0]) => start.add(callback),
    offTouchStart: (callback: Parameters<typeof start.add>[0]) => start.delete(callback),
    onTouchMove() {},
    offTouchMove() {},
    onTouchEnd() {},
    offTouchEnd() {},
    onTouchCancel() {},
    offTouchCancel() {},
  }
  vi.stubGlobal('xhs', sdk)
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 41))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  return { sdk, show, hide, start }
}

afterEach(() => vi.unstubAllGlobals())

it('promotes only the documented launch fields, ignores touches while hidden and releases only this game’s callbacks', () => {
  const { sdk, show, hide, start } = fakeXiaohongshu()
  const enter = vi.fn()
  const resumeOutside = vi.fn()
  const resize = vi.fn()
  const input = vi.fn()
  const dispose = vi.fn()
  show.add(resumeOutside)
  const stop = startXiaohongshuGame(() => ({ enter, input, resize, frame() {}, dispose }))
  try {
    const point = { identifier: 7, clientX: 88, clientY: 122, pageX: 10, pageY: 15, force: 0.3 }
    const touch = { touches: [point], changedTouches: [point], timeStamp: 21 }
    expect(resize).toHaveBeenCalledExactlyOnceWith({ width: 360, height: 720, pixelRatio: 2, topInset: 64, bottomInset: 30 })
    expect(enter).toHaveBeenCalledExactlyOnceWith({ path: 'game.js', query: { bridge: '2' } }, 'start')
    expect(sdk.createCanvas).toHaveBeenCalledOnce()
    start.forEach(listener => listener(touch))
    expect(input).toHaveBeenCalledExactlyOnceWith('start', 88, 122, 7, expect.objectContaining({ timeStamp: 21, force: 0.3 }))
    hide.forEach(listener => listener())
    start.forEach(listener => listener(touch))
    expect(input.mock.calls.map(([phase]) => phase)).toEqual(['start', 'cancel'])
    show.forEach(listener => listener({ query: { bridge: '1' }, scene: 42 }))
    expect(enter).toHaveBeenLastCalledWith({ query: { bridge: '1' }, scene: 42 }, 'resume')
    stop()
    show.forEach(listener => listener())
    start.forEach(listener => listener(touch))
    expect(enter).toHaveBeenCalledTimes(2)
    expect(resumeOutside).toHaveBeenCalledTimes(2)
    expect(input).toHaveBeenCalledTimes(2)
  }
  finally {
    stop()
  }
  expect(dispose).toHaveBeenCalledOnce()
})

it('uses current entry options and keeps the supplied screen separate from an offscreen canvas', () => {
  const { sdk } = fakeXiaohongshu()
  const open = { path: 'game.js', query: { bridge: '1' } }
  Object.assign(sdk, { getEnterOptionsSync: () => open })
  const screen = { width: 2, height: 2, getContext: () => null }
  const enter = vi.fn()
  const create = vi.fn((_: unknown, context: MiniGameContext) => {
    expect(context.createOffscreenCanvas({ width: 53, height: 31 })).toMatchObject({ width: 53, height: 31 })
    return { resize() {}, frame() {}, enter }
  })
  const stop = startXiaohongshuGame(create, screen)
  try {
    expect(create).toHaveBeenCalledExactlyOnceWith(screen, expect.any(Object))
    expect(sdk.createCanvas).toHaveBeenCalledOnce()
    expect(enter).toHaveBeenCalledExactlyOnceWith(open, 'start')
    expect(screen).toMatchObject({ width: 2, height: 2 })
  }
  finally {
    stop()
  }
})
