import type { MiniGameNativeShareCard } from './gameShare'
import { afterEach, expect, it, vi } from 'vitest'
import { startBaiduGame, startJdGame } from './gameEntry'
import { createGameShare } from './gameShare'

function nativeMenu() {
  const listeners = new Set<() => MiniGameNativeShareCard>()
  const host = {
    onShareAppMessage: (listener: () => MiniGameNativeShareCard) => listeners.add(listener),
    offShareAppMessage: vi.fn((listener: () => MiniGameNativeShareCard) => listeners.delete(listener)),
  }
  return { host, listeners }
}

const starters = { swan: startBaiduGame, jd: startJdGame }

function nativeGameMenu(namespace: keyof typeof starters, canDetach = true) {
  const { host, listeners } = nativeMenu()
  let hide!: () => void
  let show!: () => void
  function ignore() {}
  const windowInfo = () => ({ windowWidth: 360, windowHeight: 720, pixelRatio: 2 })
  const sdk = {
    createCanvas: () => ({ width: 360, height: 720, getContext: () => null }),
    getWindowInfo: windowInfo,
    getSystemInfoSync: windowInfo,
    onShow(callback: () => void) { show = callback },
    offShow: ignore,
    onHide(callback: () => void) { hide = callback },
    offHide: ignore,
    onTouchStart: ignore,
    offTouchStart: ignore,
    onTouchMove: ignore,
    offTouchMove: ignore,
    onTouchEnd: ignore,
    offTouchEnd: ignore,
    onTouchCancel: ignore,
    offTouchCancel: ignore,
    onShareAppMessage: vi.fn(host.onShareAppMessage),
    offShareAppMessage: canDetach ? host.offShareAppMessage : undefined,
  }
  vi.stubGlobal(namespace, sdk)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', ignore)
  return { sdk, listeners, hide: () => hide(), show: () => show() }
}

afterEach(() => vi.unstubAllGlobals())

it('round-trips symbols and non-ASCII data without losing false, empty or zero values', () => {
  const { host, listeners } = nativeMenu()
  const bridgeKey = '桥&关卡'
  const query = Object.assign(Object.create({ inherited: 'discard' }), {
    [bridgeKey]: '庭院=夜 🌉',
    hard: false,
    from: '',
    checkpoint: 0,
    shortened: '桥🌉\uD83D',
    optional: undefined,
  })
  const menu = createGameShare(host, () => ({ title: '过桥', query, path: 'challenge', toCurrentGroup: false }))
  menu?.attach()
  const card = [...listeners][0]()
  expect(Object.fromEntries(new URLSearchParams(card.query))).toEqual({
    [bridgeKey]: '庭院=夜 🌉',
    hard: 'false',
    from: '',
    checkpoint: '0',
    shortened: '桥🌉�',
  })
  expect(card).toMatchObject({ title: '过桥', path: 'challenge', toCurrentGroup: false })
})

it('passes through native query strings and the platform promise untouched', () => {
  const { host, listeners } = nativeMenu()
  const card = { title: '候补卡片', query: 'route=%E6%A1%A5&mode=a%26b', promise: Promise.resolve({ query: 'bridge=2' }) }
  createGameShare(host, () => card)?.attach()
  expect([...listeners][0]().query).toBe(card.query)
  expect([...listeners][0]().promise).toBe(card.promise)
})

it('does not register on an incomplete host or unregister before attaching', () => {
  const { host } = nativeMenu()
  const onShareAppMessage = vi.fn()
  createGameShare({ onShareAppMessage }, () => ({}))?.attach()
  expect(onShareAppMessage).not.toHaveBeenCalled()
  createGameShare(host, () => ({}))?.detach()
  expect(host.offShareAppMessage).not.toHaveBeenCalled()
})

it.each(['swan', 'jd'] as const)('adapts live share cards and removes exactly one native %s listener', (namespace) => {
  const { sdk, listeners, hide, show } = nativeGameMenu(namespace)
  const other = () => ({ title: 'another game' })
  listeners.add(other)
  let checkpoint = 1
  let imageUrl = 'https://assets.example/bridge.png'
  const share = vi.fn(() => ({
    title: '浮阶谜径',
    imageUrl,
    query: { bridge: checkpoint, label: '夜 & 桥' },
    path: 'ignored-wechat-path',
    imageUrlId: 'ignored-wechat-image-id',
    toCurrentGroup: true,
    promise: Promise.resolve({ title: 'ignored async value' }),
  }))
  const stop = starters[namespace](() => ({ resize() {}, frame() {}, share }))
  expect(share).not.toHaveBeenCalled()
  const native = sdk.onShareAppMessage.mock.calls[0][0]
  expect(sdk.onShareAppMessage.mock.contexts[0]).toBe(sdk)
  expect(native()).toEqual({ title: '浮阶谜径', imageUrl, query: 'bridge=1&label=%E5%A4%9C%20%26%20%E6%A1%A5' })
  checkpoint = 2
  expect(native().query).toMatch(/^bridge=2&/)
  hide()
  expect(native()).toEqual({})
  expect(share).toHaveBeenCalledTimes(2)
  show()
  for (const unavailable of ['assets/local.png', 'https://', 'https://?preview', 'https://:8080/cover.png']) {
    imageUrl = unavailable
    expect(native()).toEqual(namespace === 'jd' ? {} : { title: '浮阶谜径', query: 'bridge=2&label=%E5%A4%9C%20%26%20%E6%A1%A5' })
  }
  stop()
  stop()
  expect(native()).toEqual({})
  expect(sdk.offShareAppMessage).toHaveBeenCalledExactlyOnceWith(native)
  expect(sdk.offShareAppMessage?.mock.contexts[0]).toBe(sdk)
  expect([...listeners]).toEqual([other])
})

it.each(['swan', 'jd'] as const)('does not register an unremovable %s menu handler', (namespace) => {
  const { sdk, listeners } = nativeGameMenu(namespace, false)
  const stop = starters[namespace](() => ({ resize() {}, frame() {}, share: () => ({ title: 'challenge' }) }))
  stop()
  expect(sdk.onShareAppMessage).not.toHaveBeenCalled()
  expect(listeners.size).toBe(0)
})
