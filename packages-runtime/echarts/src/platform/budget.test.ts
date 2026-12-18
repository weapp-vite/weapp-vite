import { describe, expect, it } from 'vitest'
import { createCanvasBudget, fitCanvas } from './budget'

const request = { width: 400, height: 300, ratio: 3, legacy: false }

describe('canvas memory limits', () => {
  it('caps the backing store without increasing a lower device ratio', () => {
    expect(fitCanvas({ ...request, maxPixels: 480000 })).toEqual({ ratio: 2, pixels: 480000 })
    expect(fitCanvas({ ...request, ratio: 1.5, maxPixels: 480000 })).toEqual({ ratio: 1.5, pixels: 270000 })
    expect(fitCanvas({ ...request, height: 8192, maxSide: 4096 })).toEqual({ ratio: 0.5, pixels: 819200 })
    expect(fitCanvas({ ...request, maxPixels: 0, maxSide: 0 }).ratio).toBe(3)
  })

  it('bounds both physical dimensions on fractional layouts and rejects unrenderable sizes', () => {
    const size = { ...request, width: 358.25, height: 395.5, maxPixels: 320000, maxSide: 600 }
    const { ratio, pixels } = fitCanvas(size)
    expect(pixels).toBe(Math.floor(size.width * ratio) * Math.floor(size.height * ratio))
    expect(pixels).toBeLessThanOrEqual(size.maxPixels)
    expect(ratio * size.height).toBeLessThanOrEqual(size.maxSide)
    expect(() => fitCanvas({ ...request, width: 0 })).toThrow(RangeError)
    expect(() => fitCanvas({ ...request, width: Infinity })).toThrow(RangeError)
    expect(() => fitCanvas({ ...request, width: 1, height: 10000, maxSide: 4096 })).toThrow(RangeError)
  })

  it('replaces the same allocation on resize and makes released pixels reusable exactly once', () => {
    const pool = createCanvasBudget({ maxPixels: 1200000 })
    pool.reserve('trend', request)
    expect(pool.reserve('orders', request).ratio).toBe(1)
    expect(pool.usage.usedPixels).toBe(1200000)
    pool.reserve('trend', { ...request, ratio: 2 })
    expect(pool.usage.usedPixels).toBe(600000)
    pool.release('trend')
    pool.release('trend')
    expect(pool.usage).toMatchObject({ activeCount: 1, usedPixels: 120000 })
    expect(pool.reserve('extra', request).ratio).toBe(3)
  })

  it('reserves usable pixels for later charts and redistributes unused capacity', () => {
    const pool = createCanvasBudget({ maxPixels: 1920000, maxInstances: 4 })
    for (const id of ['one', 'two', 'three', 'four']) {
      expect(pool.reserve(id, request)).toEqual({ ratio: 2, pixels: 480000 })
    }
    expect(() => pool.reserve('five', request)).toThrow('instance limit')
    expect(pool.usage.activeCount).toBe(4)
    pool.reserve('one', { ...request, ratio: 1 })
    pool.release('two')
    expect(pool.reserve('five', request).pixels).toBeGreaterThan(480000)
    expect(pool.usage.usedPixels).toBeLessThanOrEqual(1920000)
    expect(pool.reserve('four', { ...request, ratio: 2 }).ratio).toBe(2)
  })

  it('keeps a failed reservation atomic and never downscales a legacy canvas', () => {
    const pool = createCanvasBudget({ maxPixels: 120000 })
    const legacy = { ...request, legacy: true, ratio: 1 }
    pool.reserve('legacy', legacy)
    expect(() => pool.reserve('legacy', { ...legacy, height: 301 })).toThrow('pixel budget')
    expect(() => pool.reserve('another', request)).toThrow('pixel budget')
    expect(pool.usage).toMatchObject({ activeCount: 1, usedPixels: 120000 })
    pool.release('legacy')
    expect(pool.usage.usedPixels).toBe(0)
  })

  it.each([0, -1, 1.5, Infinity, Number.NaN])('rejects invalid shared limits: %s', (value) => {
    expect(() => createCanvasBudget({ maxPixels: value })).toThrow(RangeError)
    expect(() => createCanvasBudget({ maxPixels: 1000, maxInstances: value })).toThrow(RangeError)
  })
})
