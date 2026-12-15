import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWeappOffscreenCanvas } from './index'

afterEach(() => vi.unstubAllGlobals())

function nativeCanvas() {
  return {
    width: 1,
    height: 1,
    getContext: vi.fn(() => null),
    createImage: vi.fn(() => ({ src: '', width: 0, height: 0 })),
  }
}

describe('createWeappOffscreenCanvas', () => {
  it('defaults the Mini Program native factory to 2D and passes the component by identity', () => {
    const canvas = nativeCanvas()
    const compInst = { testComponent: true }
    const options = Object.freeze({ width: 40, height: 0, compInst })
    const host = { createOffscreenCanvas: vi.fn(() => canvas), createCanvas: vi.fn() }
    vi.stubGlobal('wx', host)
    const offscreen = createWeappOffscreenCanvas(options)
    expect(offscreen).toBe(canvas)
    expect(host.createOffscreenCanvas).toHaveBeenCalledExactlyOnceWith({ type: '2d', width: 40, height: 0, compInst })
    expect(host.createOffscreenCanvas.mock.contexts[0]).toBe(host)
    expect(offscreen?.width).toBe(40)
    expect(offscreen?.height).toBe(0)
    expect(canvas.getContext).not.toHaveBeenCalled()
    expect(host.createCanvas).not.toHaveBeenCalled()
  })

  it('preserves WebGL requests and does not rewrite a backing store already allocated at the desired size', () => {
    const writeWidth = vi.fn()
    const writeHeight = vi.fn()
    const canvas = {
      ...nativeCanvas(),
      get width() { return 40 },
      set width(value: number) { writeWidth(value) },
      get height() { return 20 },
      set height(value: number) { writeHeight(value) },
    }
    const options = { type: 'webgl', width: 40, height: 20 } as const
    const createOffscreenCanvas = vi.fn(() => canvas)
    vi.stubGlobal('wx', { createOffscreenCanvas })
    expect(createWeappOffscreenCanvas(options)).toBe(canvas)
    expect(createOffscreenCanvas).toHaveBeenCalledExactlyOnceWith(options)
    expect(writeWidth).not.toHaveBeenCalled()
    expect(writeHeight).not.toHaveBeenCalled()
    expect(canvas.getContext).not.toHaveBeenCalled()
  })

  it('does not fall back to the screen-allocating wx.createCanvas API', () => {
    vi.stubGlobal('wx', undefined)
    expect(createWeappOffscreenCanvas()).toBeUndefined()
    const fallback = vi.fn()
    vi.stubGlobal('wx', { createCanvas: fallback })
    expect(createWeappOffscreenCanvas()).toBeUndefined()
    expect(fallback).not.toHaveBeenCalled()
    vi.stubGlobal('wx', {
      createCanvas: fallback,
      createOffscreenCanvas() { throw new Error('out of backing storage') },
    })
    expect(createWeappOffscreenCanvas({ width: 1, height: 1 })).toBeUndefined()
    expect(fallback).not.toHaveBeenCalled()
  })

  it('never calls the legacy WebGL-only factory with new 2D options', () => {
    const canIUse = vi.fn(() => false)
    const createOffscreenCanvas = vi.fn((_width: number, _height: number) => nativeCanvas())
    const createCanvas = vi.fn()
    vi.stubGlobal('wx', { createOffscreenCanvas, createCanvas, canIUse })
    expect(createWeappOffscreenCanvas({ width: 10, height: 8 })).toBeUndefined()
    expect(canIUse).toHaveBeenCalledExactlyOnceWith('createOffscreenCanvas.object.type')
    expect(createOffscreenCanvas).not.toHaveBeenCalled()
    expect(createCanvas).not.toHaveBeenCalled()
  })

  it('rejects invalid requests before allocation and returns no canvas if dimensions are refused', () => {
    const createOffscreenCanvas = vi.fn(() => Object.freeze(nativeCanvas()))
    vi.stubGlobal('wx', { createOffscreenCanvas })
    expect(createWeappOffscreenCanvas({ width: -1 })).toBeUndefined()
    expect(createWeappOffscreenCanvas({ height: Number.POSITIVE_INFINITY })).toBeUndefined()
    expect(createOffscreenCanvas).not.toHaveBeenCalled()
    expect(createWeappOffscreenCanvas({ width: 8 })).toBeUndefined()
    expect(createOffscreenCanvas).toHaveBeenCalledOnce()
  })
})
