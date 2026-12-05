import type { MiniGameNativeShareCard } from './gameShare'
import { expect, it, vi } from 'vitest'
import { createGameShare } from './gameShare'

function nativeMenu() {
  const listeners = new Set<() => MiniGameNativeShareCard>()
  const host = {
    onShareAppMessage: (listener: () => MiniGameNativeShareCard) => listeners.add(listener),
    offShareAppMessage: vi.fn((listener: () => MiniGameNativeShareCard) => listeners.delete(listener)),
  }
  return { host, listeners }
}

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
