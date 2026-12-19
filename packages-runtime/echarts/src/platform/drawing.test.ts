import type { EChartsEngine } from '../types'
import { describe, expect, it, vi } from 'vitest'
import { adaptLegacyContext, createCanvasAdapter, createCompositeCanvas } from './canvas'
import { installEChartsCanvasPlatform } from './echarts'

function nativeContext(host: object) {
  return createCanvasAdapter({ id: 'drawing', width: 100, height: 80, context2D: host as CanvasRenderingContext2D }).getContext('2d') as CanvasRenderingContext2D
}

describe('canvas drawing compatibility', () => {
  it('keeps complete native contexts and methods intact', () => {
    const host = Object.freeze({
      createLinearGradient: vi.fn(),
      createRadialGradient: vi.fn(),
      roundRect: vi.fn(),
      measureText: vi.fn(),
      fill: vi.fn(),
      clip: vi.fn(),
      isPointInPath: vi.fn(),
      font: '12px sans-serif',
    })
    const context = nativeContext(host)
    expect(context).toBe(host)
    context.fill('evenodd')
    expect(host.fill).toHaveBeenCalledExactlyOnceWith('evenodd')
    expect(host.fill.mock.contexts).toEqual([host])
  })

  it('prefers six-argument radial gradients and maps the outer circle on older hosts', () => {
    const gradient = { addColorStop: vi.fn() }
    const createCircularGradient = vi.fn(() => gradient)
    const host = { createRadialGradient: vi.fn(() => gradient), createCircularGradient }
    const legacy = adaptLegacyContext(host)
    expect(legacy.createRadialGradient(5, 8, 2, 20, 30, 10)).toBe(gradient)
    expect(host.createRadialGradient.mock.contexts).toEqual([host])
    expect(host.createRadialGradient).toHaveBeenCalledExactlyOnceWith(5, 8, 2, 20, 30, 10)
    expect(createCircularGradient).not.toHaveBeenCalled()
    for (const context of [adaptLegacyContext({ createCircularGradient }), nativeContext({ createCircularGradient })]) {
      context.createRadialGradient(1, 2, 0, 20, 30, 10).addColorStop(0.5, '#fff')
    }
    expect(createCircularGradient.mock.calls).toEqual([[20, 30, 10], [20, 30, 10]])
    expect(gradient.addColorStop.mock.calls).toEqual([[0.5, '#fff'], [0.5, '#fff']])
  })

  it('uses independent starting colors for unsupported gradients on legacy and offscreen hosts', () => {
    const setFillStyle = vi.fn()
    const setStrokeStyle = vi.fn()
    const legacy = adaptLegacyContext({ setFillStyle, setStrokeStyle })
    class Host {
      get fillStyle() { return setFillStyle.mock.lastCall?.[0] }
      set fillStyle(value: unknown) { setFillStyle(value) }
      get strokeStyle() { return setStrokeStyle.mock.lastCall?.[0] }
      set strokeStyle(value: unknown) { setStrokeStyle(value) }
    }
    const host = new Host()
    const node = createCompositeCanvas({ width: 10, height: 10, getContext: () => host as CanvasRenderingContext2D })
    for (const context of [legacy, node.getContext('2d')]) {
      const linear = context.createLinearGradient(0, 0, 10, 20)
      const radial = context.createRadialGradient(5, 5, 0, 5, 5, 5)
      linear.addColorStop(1, 'blue')
      radial.addColorStop(0, 'green')
      linear.addColorStop(0, 'red')
      context.fillStyle = linear
      context.strokeStyle = radial
      context.fillStyle = '#000'
    }
    expect(setFillStyle.mock.calls).toEqual([['red'], ['#000'], ['red'], ['#000']])
    expect(setStrokeStyle.mock.calls).toEqual([['green'], ['green']])
  })

  it('appends proportionally clamped corners without restarting the path or reversing its winding', () => {
    const host = { moveTo: vi.fn(), lineTo: vi.fn(), arcTo: vi.fn(), closePath: vi.fn(), beginPath: vi.fn() }
    const context = nativeContext(host)
    context.roundRect(20, 5, -12, 12, [8, 16])
    expect(host.moveTo.mock.calls).toEqual([[16, 5], [20, 5]])
    expect(host.arcTo.mock.calls).toEqual([[8, 5, 8, 13, 8], [8, 17, 12, 17, 4], [20, 17, 20, 9, 8], [20, 5, 16, 5, 4]])
    expect(host.closePath).toHaveBeenCalledOnce()
    expect(host.beginPath).not.toHaveBeenCalled()
  })

  it('draws elliptical corners on a legacy path with no arcTo and rejects invalid radii before drawing', () => {
    const host = { moveTo: vi.fn(), lineTo: vi.fn(), quadraticCurveTo: vi.fn(), closePath: vi.fn() }
    const context = adaptLegacyContext(host)
    expect(() => context.roundRect(0, 0, 20, 10, [1, -2])).toThrow(RangeError)
    expect(host.moveTo).not.toHaveBeenCalled()
    context.roundRect(0, 0, 20, 10, { x: 4, y: 2 })
    expect(host.quadraticCurveTo.mock.calls).toEqual([[20, 0, 20, 2], [20, 10, 16, 10], [0, 10, 0, 8], [0, 0, 4, 0]])
  })

  it('preserves CSS fonts and uses the current size for fallback widths on setter-only hosts', () => {
    const css = {
      font: '10px sans-serif',
      setFontSize: vi.fn(),
      measureText() { return { width: this.font.startsWith('bold') ? 28 : 12 } },
    }
    const styled = adaptLegacyContext(css)
    styled.font = 'bold 14px serif'
    expect(styled.measureText('AB').width).toBe(28)
    expect(css.setFontSize).not.toHaveBeenCalled()
    for (const adapt of [adaptLegacyContext, nativeContext]) {
      const setFontSize = vi.fn()
      const context = adapt({ setFontSize, save: vi.fn(), restore: vi.fn() })
      context.font = 'italic 700 12pt/1.5 serif'
      expect(context.measureText('中A').width).toBeCloseTo(16 * 1.55)
      context.save()
      context.font = 'bold 18.5px sans-serif'
      expect(context.measureText('𠮷').width).toBe(18.5)
      context.restore()
      expect(context.measureText('𠮷').width).toBe(16)
      expect(setFontSize.mock.calls).toEqual([[16], [18.5]])
    }
  })

  it('keeps valid host metrics and recovers from invalid or throwing offscreen measurements', () => {
    const context = {
      font: '',
      measureText: vi.fn().mockReturnValueOnce({ width: Number.NaN }).mockImplementationOnce(() => {
        throw new Error('unavailable')
      }).mockReturnValue({ width: 31 }),
    }
    vi.stubEnv('IS_MINIPROGRAM', 'true')
    vi.stubGlobal('wx', { createOffscreenCanvas: () => ({ getContext: () => context }) })
    try {
      const setPlatformAPI = vi.fn<EChartsEngine['setPlatformAPI']>()
      installEChartsCanvasPlatform({ setPlatformAPI, init: vi.fn<EChartsEngine['init']>() })
      const measure = setPlatformAPI.mock.calls[0]![0].measureText!
      expect(measure('国', 'bold 15px sans-serif').width).toBe(15)
      expect(measure('国').width).toBe(12)
      expect(measure('国').width).toBe(31)
    }
    finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })

  it('retries only rejected rule overloads, retains paths, and propagates drawing errors', () => {
    for (const adapt of [adaptLegacyContext, nativeContext]) {
      const path = {} as Path2D
      const fill = vi.fn((...args: unknown[]) => {
        if (args.includes('evenodd')) {
          throw new TypeError('unsupported overload')
        }
      })
      const error = new Error('lost context')
      const clip = vi.fn(() => {
        throw error
      })
      const host = { fill, clip }
      const context = adapt(host)
      context.fill(path, 'evenodd')
      context.fill('evenodd')
      expect(fill.mock.calls).toEqual([[path, 'evenodd'], [path], []])
      expect(fill.mock.contexts).toEqual([host, host, host])
      expect(() => context.clip('evenodd')).toThrow(error)
      expect(clip).toHaveBeenCalledExactlyOnceWith('evenodd')
    }
  })
})
