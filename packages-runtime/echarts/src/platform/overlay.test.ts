import { graphic, init } from 'echarts'
import { expect, it, vi } from 'vitest'
import { createCanvasAdapter } from './canvas'
import { layoutEChartsTooltip } from './events'
import { hasExportMasks, withExportMasksHidden } from './export-mask'
import { createEChartsOverlay, createEChartsTooltip } from './overlay'

function createChart() {
  return init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
}

// 只替代宿主画布：用一行物理像素观察 CanvasRenderer 绘制、缓存及合成后的颜色。
function createCanvas() {
  const pixels = Array.from<string>({ length: 16 }).fill('.')
  const path: [number, number][] = []
  const stack: [number, string][] = []
  let scale = 1
  const context = {
    fillStyle: '',
    globalCompositeOperation: 'source-over',
    save() { stack.push([scale, this.globalCompositeOperation]) },
    restore() { [scale, this.globalCompositeOperation] = stack.pop()! },
    setTransform(ratio: number) { scale = ratio },
    clearRect() { pixels.fill('.') },
    beginPath() { path.length = 0 },
    rect(x: number, y: number, width: number, height: number) {
      if (y * scale <= 2 && (y + height) * scale > 2) {
        path.push([x * scale, (x + width) * scale])
      }
    },
    fill() {
      for (const [left, right] of path) {
        pixels.fill(this.globalCompositeOperation === 'destination-out' ? '.' : this.fillStyle[0]!, left, right)
      }
    },
    drawImage(source: { pixels: string[] }) {
      source.pixels.forEach((color, i) => {
        if (color !== '.') {
          pixels[i] = this.globalCompositeOperation === 'destination-out' ? '.' : color
        }
      })
    },
  }
  return { width: 8, height: 2, pixels, getContext: () => context as unknown as CanvasRenderingContext2D, toDataURL: () => pixels.join('') }
}

function createCanvasChart(useDirtyRect = false) {
  const node = createCanvas()
  const adapter = createCanvasAdapter({ id: 'overlay', width: 8, height: 2, node })
  const chart = init(adapter as unknown as HTMLCanvasElement, undefined, { ssr: true, renderer: 'canvas', devicePixelRatio: 2, useDirtyRect })
  return { chart, zr: chart.getZr(), row: node.toDataURL }
}

it('captures a clean single layer across package copies and restores it before the file promise settles', async () => {
  // 静态导入会复用组件的模块缓存，重载以模拟独立分包里的浮层控制器。
  vi.resetModules()
  const independent = await import('./overlay')
  const { chart, zr, row } = createCanvasChart(true)
  const popup = independent.createEChartsOverlay(graphic.Rect)
  try {
    zr.add(new graphic.Rect({ shape: { width: 8, height: 2 }, style: { fill: 'red' } }))
    popup.show(chart, { left: 1, top: 0, width: 3, height: 2 })
    zr.flush()
    expect(row()).toBe('rr......rrrrrrrr')
    expect(hasExportMasks(chart)).toBe(true)
    const file = withExportMasksHidden(chart, () => Promise.resolve(row()))
    expect(row()).toBe('rr......rrrrrrrr')
    expect(await file).toBe('rrrrrrrrrrrrrrrr')

    vi.stubGlobal('document', { createElement: createCanvas })
    const capture = () => chart.getDataURL({ pixelRatio: 3, backgroundColor: 'transparent' })
    expect(withExportMasksHidden(chart, capture)).toBe('rrrrrrrrrrrrrrrr')
    expect(row()).toBe('rr......rrrrrrrr')
    expect(() => withExportMasksHidden(chart, () => {
      expect(row()).toBe('rrrrrrrrrrrrrrrr')
      throw new Error('encode failed')
    })).toThrow('encode failed')
    expect(row()).toBe('rr......rrrrrrrr')
    popup.hide()
    expect(hasExportMasks(chart)).toBe(false)
  }
  finally {
    popup.dispose()
    chart.dispose()
    vi.unstubAllGlobals()
  }
})

it('keeps overlapping windows clear when a single canvas gains another zlevel and restores each vacated area', () => {
  const { chart, zr, row } = createCanvasChart()
  const first = createEChartsOverlay(graphic.Rect)
  const second = createEChartsOverlay(graphic.Rect)
  try {
    // 单层即使不在 zlevel 0，也无需 DOM 或离屏画布。
    zr.add(new graphic.Rect({ zlevel: 3, z: 2000, shape: { width: 8, height: 2 }, style: { fill: 'red' } }))
    first.show(chart, { left: 1, top: 0, width: 3, height: 2 })
    zr.flush()
    expect(row()).toBe('rr......rrrrrrrr')

    vi.stubGlobal('document', { createElement: createCanvas })
    zr.add(new graphic.Rect({ zlevel: 4, shape: { width: 6, height: 2 }, style: { fill: 'blue' } }))
    second.show(chart, { left: 3, top: 0, width: 2, height: 2 })
    zr.flush()
    expect(row()).toBe('bb........bbrrrr')
    expect(withExportMasksHidden(chart, row)).toBe('bbbbbbbbbbbbrrrr')
    expect(row()).toBe('bb........bbrrrr')
    expect(() => withExportMasksHidden(chart, () => {
      throw new Error('capture failed')
    })).toThrow('capture failed')
    expect(row()).toBe('bb........bbrrrr')

    first.show(chart, { left: 6, top: 0, width: 1, height: 2 })
    zr.flush()
    expect(row()).toBe('bbbbbb....bb..rr')
    first.dispose()
    zr.flush()
    expect(row()).toBe('bbbbbb....bbrrrr')
    second.close()
    zr.flush()
    expect(row()).toBe('bbbbbbbbbbbbrrrr')
    second.show(chart, { left: 4, top: 0, width: 3, height: 2 })
    zr.flush()
    expect(row()).toBe('bbbbbbbb......rr')
  }
  finally {
    first.dispose()
    second.dispose()
    chart.dispose()
    vi.unstubAllGlobals()
  }
})

it('reapplies the window after each progressive composition and preserves the completed source on hide', () => {
  vi.useFakeTimers({ now: 0 })
  vi.stubGlobal('document', { createElement: createCanvas })
  const { chart, zr, row } = createCanvasChart()
  const popup = createEChartsOverlay(graphic.Rect)
  try {
    zr.add(new graphic.Rect({ shape: { width: 8, height: 2 }, style: { fill: 'blue' } }))
    const left = new graphic.Rect({ shape: { width: 4, height: 2 }, style: { fill: 'red' } })
    const right = new graphic.Rect({ shape: { x: 4, width: 4, height: 2 }, style: { fill: 'green' } })
    left.incremental = true
    right.incremental = true
    // 超过 ZRender 的单帧绘制时限，让右半边在下一帧才参与合成。
    left.afterBrush = () => vi.setSystemTime(20)
    zr.add(left)
    zr.add(right)
    popup.show(chart, { left: 2, top: 0, width: 4, height: 2 })
    zr.flush()
    expect(row()).toBe('rrrr........bbbb')
    expect(withExportMasksHidden(chart, row)).toBe('rrrrrrrrbbbbbbbb')
    expect(row()).toBe('rrrr........bbbb')
    vi.advanceTimersByTime(16)
    expect(row()).toBe('rrrr........gggg')
    popup.hide()
    zr.flush()
    expect(row()).toBe('rrrrrrrrgggggggg')
  }
  finally {
    popup.dispose()
    chart.dispose()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it('keeps a single transparent window aligned with the native tooltip and only leaves on active close', () => {
  const chart = createChart()
  try {
    const tooltip = createEChartsTooltip(graphic.Rect, 10)
    const zr = chart.getZr()
    const out = vi.fn()
    zr.on('globalout', out)
    expect(tooltip.show(chart, { x: 0, y: 0 }, 100, 80)).toEqual({ left: 12, top: 6, width: 100, height: 80 })
    const [mask] = zr.storage.getDisplayList(true)
    expect(mask).toMatchObject({ silent: true, style: { blend: 'destination-out' }, shape: { x: 12, y: 6, width: 100, height: 80, r: 10 } })
    expect(tooltip.show(chart, { x: 320, y: 200 }, 140, 90)).toEqual({ left: 168, top: 104, width: 140, height: 90 })
    expect(zr.storage.getDisplayList(true)).toHaveLength(1)
    expect(zr.storage.getDisplayList()[0]).toBe(mask)
    expect(mask).toMatchObject({ shape: { x: 168, y: 104, width: 140, height: 90 } })
    tooltip.hide()
    expect(zr.storage.getDisplayList(true)).toHaveLength(0)
    expect(out).not.toHaveBeenCalled()
    tooltip.show(chart, {})
    tooltip.close()
    tooltip.close()
    expect(out).toHaveBeenCalledTimes(1)
    expect(zr.storage.getDisplayList(true)).toHaveLength(0)
  }
  finally {
    chart.dispose()
  }
})

it('moves a viewport popup across the canvas edge without shifting its rounded corners or removing other overlays', () => {
  const chart = createChart()
  try {
    const popup = createEChartsOverlay(graphic.Rect, 8)
    const tip = createEChartsOverlay(graphic.Rect)
    const storage = chart.getZr().storage
    tip.show(chart, layoutEChartsTooltip(chart, { x: 0, y: 0 }))
    const [tipMask] = storage.getDisplayList(true)
    const origin = { left: 20, top: 50 }
    const box = { left: 10, top: 110, width: 140, height: 100 }
    expect(popup.show(chart, box, origin)).toEqual({ left: -10, top: 60, width: 140, height: 100 })
    expect(storage.getDisplayList(true)).toContainEqual(expect.objectContaining({ shape: expect.objectContaining({ x: -10, y: 60, width: 140, height: 100, r: 8 }) }))
    expect(popup.show(chart, { ...box, top: 250 }, origin)).toBeUndefined()
    expect(storage.getDisplayList(true)).toHaveLength(1)
    expect(storage.getDisplayList()[0]).toBe(tipMask)
    tip.dispose()
    expect(storage.getDisplayList(true)).toHaveLength(0)
  }
  finally {
    chart.dispose()
  }
})

it('detaches from the original chart on replacement, clears stale layouts and ignores events after disposal', () => {
  const first = createChart()
  const next = createChart()
  try {
    const tip = createEChartsTooltip(graphic.Rect)
    tip.show(first, {})
    tip.show(next, {})
    expect(first.getZr().storage.getDisplayList(true)).toHaveLength(0)
    expect(next.getZr().storage.getDisplayList(true)).toHaveLength(1)
    expect(tip.show(next, {}, 0, 100)).toBeUndefined()
    expect(next.getZr().storage.getDisplayList(true)).toHaveLength(0)
    tip.show(first, {})
    first.dispose()
    expect(tip.show(first, {})).toBeUndefined()
    tip.show(next, {})
    tip.dispose()
    expect(tip.show(next, {})).toBeUndefined()
    expect(next.getZr().storage.getDisplayList(true)).toHaveLength(0)
  }
  finally {
    if (!first.isDisposed()) {
      first.dispose()
    }
    next.dispose()
  }
})
