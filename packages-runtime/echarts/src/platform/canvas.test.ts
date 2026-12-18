import { describe, expect, it, vi } from 'vitest'
import { adaptLegacyContext, canvasTapPoint, createCanvasAdapter, createCanvasPreview, createEChartsCanvasId, imageBase64, needsCanvasPreview, resolveCanvas2D, resolveCanvasPixelRatio } from './canvas'

describe('ECharts canvas adapters', () => {
  it('only selects the preview bridge for Skyline hosts missing native 2D', () => {
    const host = { createOffscreenCanvas: vi.fn(), canIUse: () => false }
    expect(needsCanvasPreview('skyline', host)).toBe(true)
    expect(needsCanvasPreview('webview', host)).toBe(false)
    expect(needsCanvasPreview('skyline', { ...host, canIUse: () => true })).toBe(false)
    expect(needsCanvasPreview('skyline', {})).toBe(false)
  })

  it('coalesces Skyline paints, cancels deferred encoding and stops after an encoding error', () => {
    vi.useFakeTimers()
    try {
      const node = { width: 10, height: 10, getContext: () => ({} as CanvasRenderingContext2D), toDataURL: vi.fn(() => 'data:image/png;base64,YQ==') }
      const publish = vi.fn()
      const report = vi.fn()
      const preview = createCanvasPreview(node, publish, report)
      preview.schedule()
      preview.schedule()
      vi.advanceTimersByTime(100)
      expect(publish).toHaveBeenCalledExactlyOnceWith('data:image/png;base64,YQ==')
      preview.schedule()
      preview.dispose()
      vi.advanceTimersByTime(100)
      expect(node.toDataURL).toHaveBeenCalledTimes(1)
      const failed = createCanvasPreview(node, publish, report)
      node.toDataURL.mockReturnValue('data:,')
      failed.schedule()
      vi.advanceTimersByTime(100)
      failed.schedule()
      vi.advanceTimersByTime(100)
      expect(report).toHaveBeenCalledTimes(1)
      expect(publish).toHaveBeenCalledTimes(1)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('defers only dirty Skyline previews while hidden and backs off for slow encoders', () => {
    vi.useFakeTimers()
    try {
      const node = {
        width: 20,
        height: 10,
        getContext: () => ({} as CanvasRenderingContext2D),
        toDataURL: vi.fn(() => 'data:image/png;base64,AA=='),
      }
      const publish = vi.fn()
      const preview = createCanvasPreview(node, publish, vi.fn())
      preview.schedule()
      preview.suspend()
      preview.schedule()
      vi.advanceTimersByTime(1000)
      expect(node.toDataURL).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
      node.toDataURL.mockImplementationOnce(() => {
        vi.setSystemTime(Date.now() + 30)
        return 'data:image/png;base64,AA=='
      })
      preview.resume()
      vi.advanceTimersByTime(100)
      expect(publish).toHaveBeenCalledOnce()
      preview.schedule()
      vi.advanceTimersByTime(299)
      expect(node.toDataURL).toHaveBeenCalledOnce()
      vi.advanceTimersByTime(1)
      expect(node.toDataURL).toHaveBeenCalledTimes(2)
      expect(publish).toHaveBeenCalledOnce()
      preview.suspend()
      preview.resume()
      vi.advanceTimersByTime(500)
      expect(node.toDataURL).toHaveBeenCalledTimes(2)
      node.toDataURL.mockReturnValue('data:image/png;base64,AQ==')
      preview.schedule()
      vi.advanceTimersByTime(100)
      expect(publish).toHaveBeenLastCalledWith('data:image/png;base64,AQ==')
      preview.dispose()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('reports current logical bounds for connected exports regardless of backing resolution', () => {
    let layout = { left: 12, top: -36, width: 320, height: 200 }
    const node = { width: 320, height: 200, getContext: () => ({} as CanvasRenderingContext2D) }
    const canvas = createCanvasAdapter({ id: 'group', ...layout, node, getLayout: () => layout })
    canvas.width = 960
    canvas.height = 600
    expect(canvas.getBoundingClientRect()).toEqual({ ...layout, right: 332, bottom: 164 })
    layout = { left: 8.5, top: 120, width: 280, height: 300 }
    expect(canvas.getBoundingClientRect()).toEqual({ ...layout, right: 288.5, bottom: 420 })
  })

  it('encodes the current native canvas with its original receiver and preserves zero quality', async () => {
    const node = {
      width: 16,
      height: 8,
      getContext: () => ({} as CanvasRenderingContext2D),
      toDataURL(type: string, quality: number) {
        expect(this).toBe(node)
        expect(quality).toBe(type === 'image/png' ? 0.92 : 0)
        return `data:${type};base64,AA+/AQ==`
      },
    }
    const canvas = createCanvasAdapter({ id: 'export', width: 16, height: 8, node })
    expect(canvas.toDataURL()).toBe('data:image/png;base64,AA+/AQ==')
    const jpeg = canvas.toDataURL('image/jpeg', 0)
    expect(jpeg).toBe('data:image/jpeg;base64,AA+/AQ==')
    await expect(imageBase64(jpeg)).resolves.toBe('AA+/AQ==')
    node.toDataURL = () => 'data:,'
    expect(() => canvas.toDataURL()).toThrow('empty image')
  })

  it('reads legacy image files using the host Base64 encoding and rejects failed or empty exports', async () => {
    const canvas = createCanvasAdapter({ id: 'legacy', width: 16, height: 8, legacyContext: {} })
    expect(() => canvas.toDataURL()).toThrow('toBase64')
    const path = 'wxfile://tmp/chart.png'
    await expect(imageBase64(path, {
      readFile({ filePath, encoding, success }) {
        expect(filePath).toBe(path)
        expect(encoding).toBe('base64')
        success({ data: 'iVBORw==' })
      },
    })).resolves.toBe('iVBORw==')
    const denied = new Error('denied')
    await expect(imageBase64(path, { readFile: ({ fail }) => fail(denied) })).rejects.toBe(denied)
    await expect(imageBase64(path, { readFile: ({ success }) => success({ data: '' }) })).rejects.toThrow('empty')
    await expect(imageBase64(path)).rejects.toThrow('cannot read')
    await expect(imageBase64('data:image/png;base64,')).rejects.toThrow('Base64 image')
    await expect(imageBase64('data:text/plain;base64,QQ==')).rejects.toThrow('Base64 image')
  })

  it('reuses the native context without acquiring it twice', () => {
    const context = { clearRect: vi.fn(), setTransform: vi.fn() } as unknown as CanvasRenderingContext2D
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
    const commandQueue = { getContext: () => ({ clearRect: vi.fn() } as unknown as CanvasRenderingContext2D) }
    expect(resolveCanvas2D(commandQueue, true)).toBeUndefined()
    expect(() => resolveCanvas2D(node, false)).toThrow(unavailable)
  })

  it('routes tap-only hosts to local chart coordinates once without replaying touch events', () => {
    const rect = { left: 8, top: -40 }
    expect(canvasTapPoint({ x: 8, y: 15 }, rect, Infinity)).toEqual({ x: 0, y: 55 })
    expect(canvasTapPoint({ x: 8, y: 15 }, rect, 20)).toBeUndefined()
    expect(canvasTapPoint({ y: 20 }, rect, 500)).toBeUndefined()
    expect(canvasTapPoint({ x: 15, y: Number.NaN }, rect, 500)).toBeUndefined()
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
