import { describe, expect, it, vi } from 'vitest'
import { adaptLegacyContext, createCanvasAdapter, createEChartsCanvasId, resolveCanvas2D, resolveCanvasPixelRatio } from './canvas'

describe('ECharts canvas adapters', () => {
  it('reuses the native context without acquiring it twice', () => {
    const context = {} as CanvasRenderingContext2D
    const node = { width: 100, height: 60, getContext: vi.fn(() => context) }
    const context2D = resolveCanvas2D(node, true)
    const adapter = createCanvasAdapter({ width: 100, height: 60, id: 'native', node, context2D })
    expect(adapter.getContext('2d')).toBe(context)
    expect(node.getContext).toHaveBeenCalledExactlyOnceWith('2d')
  })

  it('falls back only for unavailable 2D contexts and preserves errors without a legacy API', () => {
    const unavailable = new Error('2D context unavailable')
    const node = {
      getContext() {
        throw unavailable
      },
    }
    expect(resolveCanvas2D(undefined, true)).toBeUndefined()
    expect(resolveCanvas2D({}, true)).toBeUndefined()
    expect(resolveCanvas2D({ getContext: () => null }, true)).toBeUndefined()
    expect(resolveCanvas2D(node, true)).toBeUndefined()
    expect(() => resolveCanvas2D(node, false)).toThrow(unavailable)
  })

  it('caps the device ratio without upscaling smaller canvases', () => {
    expect(resolveCanvasPixelRatio(false, undefined, 2, () => 3)).toBe(2)
    expect(resolveCanvasPixelRatio(false, undefined, 2, () => 1.5)).toBe(1.5)
    expect(resolveCanvasPixelRatio(false, undefined, undefined, () => 3)).toBe(3)
    expect(resolveCanvasPixelRatio(false, 0, 0, () => 2)).toBe(2)
  })

  it('preserves legacy logical pixels and avoids device queries for fixed ratios', () => {
    const readRatio = vi.fn(() => 3)
    expect(resolveCanvasPixelRatio(true, 3, 2, readRatio)).toBe(1)
    expect(resolveCanvasPixelRatio(false, 3, 2, readRatio)).toBe(2)
    expect(resolveCanvasPixelRatio(false, 1.5, 2, readRatio)).toBe(1.5)
    expect(readRatio).not.toHaveBeenCalled()
  })

  it('maps canvas style setters onto legacy context setters', () => {
    const setFillStyle = vi.fn()
    const setFontSize = vi.fn()
    const context = adaptLegacyContext({ setFillStyle, setFontSize })

    context.fillStyle = '#336699'
    context.font = 'bold 18px sans-serif'

    expect(setFillStyle).toHaveBeenCalledWith('#336699')
    expect(setFontSize).toHaveBeenCalledWith(18)
  })

  it('preserves native legacy linear gradients', () => {
    const gradient = { addColorStop: vi.fn() }
    const createLinearGradient = vi.fn(() => gradient)
    const context = adaptLegacyContext({ createLinearGradient })

    expect(context.createLinearGradient(0, 0, 20, 20)).toBe(gradient)
    expect(createLinearGradient).toHaveBeenCalledWith(0, 0, 20, 20)
  })

  it('keeps canvas IDs distinct across independent copies of the adapter', async () => {
    const first = createEChartsCanvasId()
    // 静态导入会共享模块缓存，重载以模拟独立分包。
    vi.resetModules()
    const independent = await import('./canvas')
    const second = independent.createEChartsCanvasId()
    expect(second).not.toBe(first)
    expect(createEChartsCanvasId()).not.toBe(second)
  })

  it('does not schedule uncancellable frames on a partial canvas API', () => {
    const node = {
      width: 300,
      height: 150,
      getContext: () => ({} as CanvasRenderingContext2D),
      requestAnimationFrame: vi.fn(() => 0),
    }
    const adapter = createCanvasAdapter({ id: 'chart', width: 300, height: 150, node })
    vi.useFakeTimers()
    try {
      const callback = vi.fn()
      adapter.cancelAnimationFrame(adapter.requestAnimationFrame(callback))
      vi.runAllTimers()
      expect(callback).not.toHaveBeenCalled()
      expect(node.requestAnimationFrame).not.toHaveBeenCalled()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('keeps a 2D canvas node dimensions synchronized', () => {
    const context = {} as CanvasRenderingContext2D
    const node = {
      width: 1,
      height: 1,
      getContext: () => context,
    }
    const adapter = createCanvasAdapter({ id: 'chart-1', width: 300, height: 150, node })

    adapter.width = 720
    adapter.height = 360

    expect(node.width).toBe(720)
    expect(node.height).toBe(360)
    expect(adapter.getAttribute('id')).toBe('chart-1')
  })
})
