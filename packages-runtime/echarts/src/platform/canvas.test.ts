import { describe, expect, it, vi } from 'vitest'
import { adaptLegacyContext, createCanvasAdapter, createEChartsCanvasId, resolveCanvasPixelRatio } from './canvas'

describe('ECharts canvas adapters', () => {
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
