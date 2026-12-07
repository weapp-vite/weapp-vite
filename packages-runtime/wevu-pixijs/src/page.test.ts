import type { SceneSize } from './page'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphicsPage } from './page'

function fixture() {
  const lifecycle = new Map<string, () => void>()
  const listen = (name: string) => (callback: () => void) => {
    lifecycle.set(name, callback)
  }
  const fire = (name: string) => lifecycle.get(name)!()
  const queries: ((result: unknown) => void)[] = []
  const node = { width: 300, height: 150, getContext: () => null }
  const page = createGraphicsPage({
    onReady: listen('ready'),
    onShow: listen('show'),
    onHide: listen('hide'),
    onUnload: listen('unload'),
    onResize: listen('resize'),
  }, {
    host: {
      getWindowInfo: () => ({ pixelRatio: 3 }),
      createSelectorQuery: () => ({
        select: () => ({ fields: (_fields, callback) => ({ exec() { queries.push(callback) } }) }),
      }),
    },
  })
  async function answer(index: number, layout = {}) {
    queries[index]!({ node, width: 120, height: 80, left: 30, top: 20, ...layout })
    await Promise.resolve()
  }
  return { page, fire, answer }
}

afterEach(() => vi.useRealTimers())

describe('createGraphicsPage', () => {
  it('keeps one renderer per canvas and only applies current visible layout measurements', async () => {
    const { page, fire, answer } = fixture()
    const sizes: SceneSize[] = []
    const create = vi.fn(() => ({ resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }))
    const touch = page.mount('#ticket', create, () => size => sizes.push(size))

    fire('show')
    fire('ready')
    fire('resize')
    await answer(1, { width: 180 })
    await answer(0)
    expect(sizes).toEqual([{ width: 180, height: 80, pixelRatio: 2 }])
    expect(touch.point({ changedTouches: [{ clientX: 44, clientY: 27 }] })).toEqual({ x: 14, y: 7 })

    fire('resize')
    fire('hide')
    await answer(2, { width: 200 })
    expect(touch.point({ changedTouches: [{ x: 8, y: 7 }] })).toBeUndefined()
    fire('show')
    await answer(3, { width: 100 })
    expect(create).toHaveBeenCalledTimes(1)
    expect(sizes.at(-1)).toEqual({ width: 100, height: 80, pixelRatio: 2 })
    expect(touch.point({ changedTouches: [{ x: 8, y: 7 }] })).toEqual({ x: 8, y: 7 })
    fire('unload')
    expect(create.mock.results[0]!.value.dispose).toHaveBeenCalledOnce()
  })

  it('defers a collapsed canvas until it has a drawable layout', async () => {
    const { page, fire, answer } = fixture()
    const renderer = { resize: vi.fn(), render: vi.fn() }
    const create = vi.fn(() => renderer)
    const onError = vi.fn()
    const surface = page.mount('#collapsed', create, () => {}, onError)

    fire('ready')
    await answer(0, { width: 0 })
    expect(create).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()

    page.refresh()
    await answer(1)
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(120, 80, 2)
    expect(renderer.render).toHaveBeenCalledOnce()
    expect(surface.point({ changedTouches: [{ clientX: 44, clientY: 27 }] })).toEqual({ x: 14, y: 7 })
    fire('unload')
  })

  it('skips a collapsed layer without disturbing siblings and resumes it without resetting its bitmap', async () => {
    const { page, fire, answer } = fixture()
    const renderer = { resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }
    const create = vi.fn(() => renderer)
    const layout = vi.fn()
    const surface = page.mount('#folding', create, () => layout)
    const sibling = vi.fn()
    page.mount('#fixed', () => ({ resize() {}, render: sibling }), () => {})
    fire('ready')
    await answer(0)
    await answer(1)

    fire('resize')
    await answer(2, { height: 0 })
    await answer(3)
    page.update(() => {})
    expect(renderer.render).toHaveBeenCalledOnce()
    expect(sibling).toHaveBeenCalledTimes(3)
    expect(renderer.dispose).not.toHaveBeenCalled()
    expect(surface.point({ changedTouches: [{ x: 14, y: 7 }] })).toBeUndefined()

    page.refresh()
    fire('resize')
    await answer(6, { left: 42, top: 25 })
    await answer(7)
    await answer(4, { width: 0 })
    await answer(5)
    expect(create).toHaveBeenCalledOnce()
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(120, 80, 2)
    expect(layout).toHaveBeenCalledOnce()
    expect(renderer.render).toHaveBeenCalledTimes(2)
    expect(surface.point({ changedTouches: [{ clientX: 44, clientY: 27 }] })).toEqual({ x: 2, y: 2 })
    fire('unload')
    expect(renderer.dispose).toHaveBeenCalledOnce()
  })

  it.each([{ node: null, width: 0 }, { height: -1, width: 0 }, { height: Number.NaN, width: 0 }])(
    'reports an invalid query even when a measured dimension is zero (%j)',
    async (invalidLayout) => {
      const { page, fire, answer } = fixture()
      const create = vi.fn(() => ({ resize: vi.fn(), render: vi.fn() }))
      const onError = vi.fn()
      page.mount('#invalid', create, () => {}, onError)

      fire('ready')
      await answer(0, invalidLayout)
      expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: expect.stringContaining('#invalid') }))
      expect(create).not.toHaveBeenCalled()
      fire('unload')
    },
  )

  it('disposes a failed layer without affecting siblings and never mounts after unload', async () => {
    const { page, fire, answer } = fixture()
    const dispose = vi.fn()
    const error = new Error('bad mesh')
    const onError = vi.fn()
    const render = vi.fn()
    page.mount('#3d', () => ({ resize() {}, render, dispose }), () => {
      throw error
    }, onError)
    page.mount('#2d', () => ({ resize() {}, render }), () => {})
    const late = vi.fn(() => ({ resize() {}, render }))
    page.mount('#late', late, () => {})

    fire('ready')
    await answer(0)
    expect(dispose).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledWith(error)
    await answer(1)
    expect(render).toHaveBeenCalledOnce()
    fire('unload')
    await answer(2)
    expect(late).not.toHaveBeenCalled()
  })

  it('releases a layer that fails during a redraw and continues to draw the other layer', async () => {
    const { page, fire, answer } = fixture()
    const lost = new Error('context lost')
    const dispose = vi.fn()
    const error = vi.fn()
    const render = vi.fn().mockImplementationOnce(() => {}).mockImplementation(() => {
      throw lost
    })
    const sibling = vi.fn()
    page.mount('#3d', () => ({ resize() {}, render, dispose }), () => {}, error)
    page.mount('#2d', () => ({ resize() {}, render: sibling }), () => {})
    fire('ready')
    await answer(0)
    await answer(1)
    page.update(() => {})
    page.update(() => {})
    expect(dispose).toHaveBeenCalledOnce()
    expect(error).toHaveBeenCalledWith(lost)
    expect(sibling).toHaveBeenCalledTimes(3)
  })

  it('pauses both layers, honors each animation start time, and stops idle rendering', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const drawn: number[] = []
    let first = 0
    let second = 0
    page.mount('#canvas', () => ({ resize() {}, render: () => drawn.push(first + second) }), () => {})
    fire('ready')
    await answer(0)
    const complete = vi.fn()
    page.animate(64, (progress) => {
      first = progress
    }, complete)
    vi.advanceTimersByTime(8)
    const stopSecond = page.animate(32, (progress) => {
      second = progress
    })
    vi.advanceTimersByTime(8)
    expect(drawn.at(-1)).toBe(0.5)
    fire('hide')
    vi.advanceTimersByTime(200)
    expect(drawn.at(-1)).toBe(0.5)
    stopSecond()
    fire('show')
    await answer(1)
    vi.advanceTimersByTime(48)
    expect(drawn.at(-1)).toBe(1.25)
    expect(complete).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    page.animate(0, (progress) => {
      first = 2 * progress
    })
    expect(drawn.at(-1)).toBe(2.25)
    fire('unload')
  })

  it('wraps progress on the page clock, resumes from the same phase, and stops without another frame', () => {
    vi.useFakeTimers()
    const { page, fire } = fixture()
    const samples: number[] = []
    fire('ready')
    const stop = page.loop(48, progress => samples.push(progress))
    vi.advanceTimersByTime(48)
    expect(samples).toEqual([0, 1 / 3, 2 / 3, 0])
    vi.advanceTimersByTime(16)
    fire('hide')
    vi.advanceTimersByTime(1000)
    expect(samples.at(-1)).toBe(1 / 3)
    expect(vi.getTimerCount()).toBe(0)
    fire('show')
    vi.advanceTimersByTime(16)
    expect(samples.at(-1)).toBe(2 / 3)
    stop()
    stop()
    expect(vi.getTimerCount()).toBe(0)
    page.loop(48, progress => samples.push(progress))
    fire('unload')
    vi.advanceTimersByTime(96)
    expect(samples.at(-1)).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([0, -1, Infinity, Number.NaN])('rejects an invalid loop period (%s) without scheduling work', (period) => {
    vi.useFakeTimers()
    const { page, fire } = fixture()
    fire('ready')
    expect(() => page.loop(period, () => {})).toThrow(RangeError)
    expect(vi.getTimerCount()).toBe(0)
  })
})
