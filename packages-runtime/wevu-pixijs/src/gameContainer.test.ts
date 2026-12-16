import type { MiniGameContext, MiniGameImage } from './game'
import { afterEach, expect, it, vi } from 'vitest'
import { startContainerGame } from './gameEntry'

function container() {
  const screen = { width: 360, height: 696, getContext: () => null }
  const listeners = new Map<string, (event: unknown) => void>()
  const storage = new Map<string, unknown>()
  const image: MiniGameImage = { width: 48, height: 64, src: '' }
  const sdk = {
    createCanvas: vi.fn(() => screen),
    createImage: () => image,
    getWindowInfo: () => ({ windowWidth: 360, windowHeight: 696, pixelRatio: 2 }),
    getStorageSync: storage.get.bind(storage),
    setStorageSync: storage.set.bind(storage),
    removeStorageSync: storage.delete.bind(storage),
  }
  for (const event of ['Show', 'Hide', 'TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel']) {
    Object.assign(sdk, {
      [`on${event}`]: (fn: (event: unknown) => void) => listeners.set(event, fn),
      [`off${event}`]: (fn: (event: unknown) => void) => listeners.get(event) === fn && listeners.delete(event),
    })
  }
  vi.stubGlobal('wx', sdk)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  return { sdk, screen, image, listeners, storage }
}

afterEach(() => vi.unstubAllGlobals())

it('retains simultaneous game.event contacts, the release position and hide cancellation', () => {
  const { listeners, screen, sdk } = container()
  const input = vi.fn()
  const stop = startContainerGame(() => ({ resize() {}, frame() {}, input, multiTouch: true }), { canvas: screen })
  const a = { x: 32, y: 55, identifier: 4 }
  const b = { x: 200, y: 400, identifier: 9 }
  listeners.get('TouchStart')!({ touches: [a, b], changedTouches: [a, b], timestampMs: 8 })
  listeners.get('TouchEnd')!({ touches: [a], changedTouches: [{ ...b, y: 375 }], timestampMs: 90 })
  listeners.get('Hide')!(undefined)
  stop()
  stop()
  expect(input.mock.calls.map(([phase, x, y, id, point]) => [phase, x, y, id, point.timeStamp])).toEqual([
    ['start', 32, 55, 4, 8],
    ['start', 200, 400, 9, 8],
    ['end', 200, 375, 9, 90],
    ['cancel', 32, 55, 4, undefined],
  ])
  expect(sdk.createCanvas).not.toHaveBeenCalled()
  expect(listeners.size).toBe(0)
})

it('loads a packaged image, persists progress and never resizes the sole screen as an offscreen', async () => {
  const { sdk, image, screen, storage } = container()
  let context!: MiniGameContext
  const stop = startContainerGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  }, { imageSources: { 'assets/ship.png': 'data:image/png;base64,iVBORw0KGgo=' } })
  try {
    expect(context.createOffscreenCanvas({ width: 42, height: 24 })).toBeUndefined()
    expect([screen.width, screen.height]).toEqual([360, 696])
    expect(sdk.createCanvas).toHaveBeenCalledTimes(1)
    const sprite = context.loadImage('assets/ship.png')
    expect(image.src).toBe('data:image/png;base64,iVBORw0KGgo=')
    image.onload!()
    expect(await sprite).toBe(image)
    expect(context.clearImageCache('assets/ship.png')).toBe(1)
    const original = context.loadImage('assets/unlisted.png')
    expect(image.src).toBe('assets/unlisted.png')
    image.onload!()
    expect(await original).toBe(image)
    const progress = context.createSave('ports', { decode: value => typeof value === 'number' ? value : undefined })
    expect(progress.write(37)).toBe(true)
    expect(storage.get('ports')).toBe(37)
    expect(progress.read()).toBe(37)
    expect(progress.remove()).toBe(true)
    expect(progress.read()).toBeUndefined()
  }
  finally {
    stop()
  }
})
