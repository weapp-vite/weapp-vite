import type { EChartsStreamWindow, ZRenderInstance } from '@wevu/echarts'
import { graphic } from '@wevu/echarts/core'
import { createEChartsStream } from '@wevu/echarts/platform'

const mint = '#52e3c1'
const muted = '#a3bfd0'
const grid = '#2b465c'
export const windowMs = 4000
const maxDepth = 80

function text(value: string, x: number, y: number, size = 12, fill = muted) {
  return new graphic.Text({
    style: { text: value, x, y, font: `${size}px sans-serif`, fill, align: 'center', verticalAlign: 'middle' },
  })
}

function chest() {
  const torso = new graphic.Group()
  const ribs = new graphic.Group({ originX: 0, originY: 66 })
  const outline = graphic.makePath('M-16,-68 Q-16,-57 -43,-52 Q-61,-49 -61,-24 L-56,5 L-45,1 L-40,64 Q0,74 40,64 L45,1 L56,5 L61,-24 Q61,-49 43,-52 Q16,-57 16,-68', {
    style: { fill: '#17394e', stroke: '#6792aa', lineWidth: 1.5 },
  }, { x: -61, y: -68, width: 122, height: 137 })
  torso.add(outline)
  torso.add(ribs)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const y = -28 + i * 12
      const width = side * (32 + Math.sin(i * Math.PI / 5) * 9)
      ribs.add(new graphic.BezierCurve({
        shape: { x1: side * 4, y1: y, cpx1: width * 0.74, cpy1: y - 16, cpx2: width, cpy2: y - 6, x2: width, y2: y + 8 },
        style: { stroke: '#80aabf', lineWidth: 3, lineCap: 'round' },
      }))
    }
  }
  ribs.add(new graphic.Rect({ shape: { x: -4, y: -34, width: 8, height: 72, r: 4 }, style: { fill: '#b1cfdb' } }))
  const marker = new graphic.Group()
  marker.add(new graphic.Circle({ shape: { r: 17 }, style: { fill: '#104939', stroke: mint, lineWidth: 2 } }))
  marker.add(new graphic.Polyline({ shape: { points: [[-7, -3], [0, 4], [7, -3]] }, style: { stroke: mint, lineWidth: 3 } }))
  torso.add(marker)
  return { torso, ribs, marker }
}

/** 两个视图共用一个采样时钟。时间为本轮训练的累计毫秒，深度为相对回弹位置的毫米数。 */
export function createCompressionMonitor(zr: ZRenderInstance, samples?: Float64Array) {
  const root = new graphic.Group({ silent: true })
  const { torso, ribs, marker } = chest()
  const trace = new graphic.Polyline({ style: { stroke: mint, lineWidth: 2, lineJoin: 'round' } })
  const cursor = new graphic.Circle({ shape: { r: 4 }, style: { fill: mint, stroke: '#102638', lineWidth: 1 } })
  const depthLabel = text('', 0, 53, 27, mint)
  const phaseLabel = text('', 0, 52, 15, mint)
  const points: number[][] = []
  let latest: EChartsStreamWindow | undefined
  let used = 0
  let currentTime = 0
  let xScale = 0
  let yScale = 0
  let depthReading = -1
  let flatSince = 0
  let flatDrawn = false
  let bucketWidth = 2
  let start = 0
  let end = 0
  let bottom = 0
  const top = 86
  zr.add(root)

  function plot(time: number, depth: number) {
    const point = points[used++] ??= [0, 0]
    point[0] = end - (currentTime - time) * xScale
    point[1] = top + depth * yScale
  }

  function paint(view: EChartsStreamWindow) {
    latest = view
    const { value: depth, previousValue } = view
    // 手动练习松手后仍需滚出历史波形。整个窗口归零后不再重绘相同的水平线。
    const flat = depth === 0 && view.time - flatSince > windowMs
    if (flat && flatDrawn) {
      return
    }
    flatDrawn = flat
    const fraction = depth / maxDepth
    if (marker.y !== fraction * 21) {
      ribs.attr({ scaleY: 1 - fraction * 0.32, scaleX: 1 + fraction * 0.05 })
      marker.attr({ y: fraction * 21, scaleX: 1 - fraction * 0.2, scaleY: 1 - fraction * 0.2 })
    }
    const state = depth < 1 ? '已回弹' : previousValue === depth ? '保持中' : previousValue != null && previousValue > depth ? '回弹中' : '按压中'
    if (phaseLabel.style.text !== state) {
      phaseLabel.setStyle({ text: state })
    }
    const reading = Math.round(depth)
    if (depthReading !== reading) {
      depthReading = reading
      depthLabel.setStyle({ text: `${reading} mm` })
    }
    used = 0
    currentTime = view.time
    // 降级只改变屏幕分桶，不丢弃原始采样、峰值和回弹谷值。
    view.forEach(plot, Math.max(1, (end - start) / bucketWidth))
    points.length = used
    trace.setShape({ points })
    const cy = top + depth * yScale
    if (cursor.shape.cx !== end || cursor.shape.cy !== cy) {
      cursor.setShape({ cx: end, cy })
    }
  }

  // 4 秒、最高每毫秒一个样本，包含窗口左右端点。
  const stream = createEChartsStream(zr, { capacity: windowMs + 1, windowMs, onFrame: paint })

  function resize(width: number, height: number) {
    root.removeAll()
    const split = Math.round(width * 0.39)
    start = split + 31
    end = width - 16
    bottom = height - 35
    xScale = (end - start) / windowMs
    yScale = (bottom - top) / maxDepth
    const scale = Math.min((split - 14) / 126, (bottom - top) / 145)
    torso.attr({ x: split / 2, y: (top + bottom) / 2, scaleX: scale, scaleY: scale })
    phaseLabel.setStyle({ x: split / 2 })
    depthLabel.setStyle({ x: (split + width) / 2 })
    root.add(text('胸廓起伏', split / 2, 21))
    root.add(text('实时按压深度', (split + width) / 2, 21))
    root.add(phaseLabel)
    root.add(depthLabel)
    root.add(torso)
    root.add(new graphic.Line({ shape: { x1: split, x2: split, y1: 16, y2: height - 16 }, style: { stroke: grid } }))
    for (let i = 0; i <= 4; i++) {
      const y = top + (bottom - top) * i / 4
      const x = start + (end - start) * i / 4
      root.add(text(String(i * 20), start - 15, y, 11))
      root.add(new graphic.Line({ shape: { x1: start, x2: end, y1: y, y2: y }, style: { stroke: grid } }))
      root.add(new graphic.Line({ shape: { x1: x, x2: x, y1: top, y2: bottom }, style: { stroke: grid } }))
    }
    root.add(new graphic.Rect({
      shape: { x: start, y: top + (bottom - top) * 50 / maxDepth, width: end - start, height: (bottom - top) * 10 / maxDepth },
      style: { fill: 'rgba(82, 227, 193, 0.16)' },
    }))
    root.add(text('4 秒前', start + 8, bottom + 18, 11))
    root.add(text('现在', end - 6, bottom + 18, 11))
    root.add(trace)
    root.add(cursor)
    if (latest) {
      flatDrawn = false
      paint(latest)
    }
  }

  function sample(time: number, depth: number) {
    if (!Number.isFinite(time) || !Number.isFinite(depth) || time < 0 || depth < 0 || depth > maxDepth) {
      return
    }
    if (stream.push(time, depth) && depth > 0) {
      flatSince = time
    }
  }

  function reset() {
    stream.clear()
    flatSince = 0
    flatDrawn = false
    sample(0, 0)
    stream.flush()
  }

  if (samples?.length) {
    for (let i = 0; i < samples.length; i += 2) {
      sample(samples[i]!, samples[i + 1]!)
    }
    stream.flush()
  }
  else {
    reset()
  }

  return {
    // 只在换画布时复制当前原始窗口，避免保留旧图元、定时器或按像素降采样后的曲线。
    snapshot() {
      if (!latest?.size) {
        return
      }
      const result = new Float64Array(latest.size * 2)
      let index = 0
      latest.forEach((time, depth) => {
        result[index++] = time
        result[index++] = depth
      })
      return result
    },
    setReducedDetail(reduced: boolean) {
      bucketWidth = reduced ? 3 : 2
    },
    sample,
    reset,
    resize,
    flush: stream.flush,
    dispose() {
      stream.dispose()
      zr.remove(root)
    },
  }
}
