import { describe, expect, it, vi } from 'vitest'
import { adaptLegacyContext, createCanvasAdapter, createEChartsCanvasId } from './canvas'

describe('ECharts canvas adapters', () => {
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
