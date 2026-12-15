import { describe, expect, it } from 'vitest'
import { getViewportContent } from './viewportContent'

describe('getViewportContent', () => {
  it('uses asymmetric logical insets without scaling for device pixels', () => {
    const viewport = { width: 420, height: 720, pixelRatio: 3, leftInset: 70, topInset: 64, rightInset: 12, bottomInset: 20 }
    expect(getViewportContent(viewport)).toEqual({ x: 70, y: 64, width: 338, height: 636 })
    const next = { ...viewport, pixelRatio: 1.25 }
    expect(getViewportContent(next)).toEqual({ x: 70, y: 64, width: 338, height: 636 })
  })

  it('rewrites a reusable rectangle when a surface changes logical size', () => {
    const out = { x: 99, y: 99, width: 0, height: 0 }
    expect(getViewportContent({ width: 120, height: 90.5, rightInset: 10, bottomInset: 0.5 }, out)).toBe(out)
    expect(out).toEqual({ x: 0, y: 0, width: 110, height: 90 })
    getViewportContent({ width: 90, height: 120 }, out)
    expect(out).toEqual({ x: 0, y: 0, width: 90, height: 120 })
  })

  it('keeps a fully consumed axis empty and its origin inside the original canvas', () => {
    expect(getViewportContent({ width: 0, height: 0 })).toEqual({ x: 0, y: 0, width: 0, height: 0 })
    expect(getViewportContent({ width: 100, height: 80, leftInset: 40, rightInset: 61, topInset: 100 }))
      .toEqual({ x: 40, y: 80, width: 0, height: 0 })
    expect(getViewportContent({ width: 100, height: 80, leftInset: 120, bottomInset: 7 }))
      .toEqual({ x: 100, y: 0, width: 0, height: 73 })
  })

  it('rejects invalid source sizes or insets without overwriting the output', () => {
    const out = { x: 1, y: 2, width: 3, height: 4 }
    expect(() => getViewportContent({ width: -1, height: 8 }, out)).toThrow(/width/)
    expect(() => getViewportContent({ width: 5, height: NaN }, out)).toThrow(/height/)
    expect(() => getViewportContent({ width: 5, height: 8, rightInset: Infinity }, out)).toThrow(/rightInset/)
    expect(() => getViewportContent({ width: 5, height: 8, bottomInset: -1 }, out)).toThrow(/bottomInset/)
    expect(() => getViewportContent({ width: 5, height: 8, bottomInset: null as unknown as number }, out)).toThrow(/bottomInset/)
    expect(out).toEqual({ x: 1, y: 2, width: 3, height: 4 })
  })

  it('rejects an output rectangle aliased to the input without shrinking the viewport', () => {
    const viewport = { x: 0, y: 0, width: 100, height: 80, leftInset: 10 }
    expect(() => getViewportContent(viewport, viewport)).toThrow(TypeError)
    expect(viewport).toEqual({ x: 0, y: 0, width: 100, height: 80, leftInset: 10 })
  })
})
