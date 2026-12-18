import type { EChartsType } from 'echarts'
import type { CanvasBudgetUsage } from './platform/budget'
import type { EChartsAppendStats } from './types'

export interface EChartsPerformanceReport {
  durationMs: number
  frames: number
  /** 每秒完成的绘制次数，不是设备刷新率或输入采样率。 */
  fps: number
  /** 按结束帧归入窗口，包含跨窗口间隔；无有效间隔时为 null。 */
  frameP95Ms: number | null
  maxFrameGapMs: number | null
  /** 达到长帧阈值但未进入长空闲的帧间隔数，与单次绘制耗时分开统计。 */
  longFrames: number
  averageRenderMs: number | null
  maxRenderMs: number | null
  slowRenders: number
  pixelRatio: number
  /** 主画布的物理宽高，非 Canvas 渲染器为零。 */
  width: number
  height: number
  buffers: number
  pixels: number
  /** 按每像素 4 字节估算，不代表进程内存。 */
  estimatedBytes: number
  /** 提供者作用域内的预留量，包含未释放的隐藏实例。 */
  budget?: CanvasBudgetUsage
  /** 仅在提供 getAppendStats 时统计；速率按当前窗口的实际时长折算为批/秒。 */
  append?: {
    receivedPerSecond: number
    consumedPerSecond: number
    droppedPerSecond: number
    /** 窗口结束时仍在排队的批数。 */
    pending: number
    /** 追加队列自上次重置以来的最大等待毫秒数，不是窗口内的增量。 */
    maxWaitMs: number
  }
}

export interface EChartsDiagnosticsOptions {
  /** 默认每秒报告一次，最短 250 毫秒。 */
  interval?: number
  /** 单次绘制耗时超过该值时计入慢绘制，默认约 16.7 毫秒。 */
  renderBudgetMs?: number
  /** 两次绘制的间隔达到该值时计入长帧，默认 50 毫秒。 */
  longFrameMs?: number
  /** 达到该间隔时视为长空闲，不计入帧间隔统计，默认 1000 毫秒。 */
  idleGapMs?: number
  budget?: CanvasBudgetUsage
  /** 启动、恢复及每个窗口结束时读取累计批数，不逐帧采样。 */
  getAppendStats?: () => EChartsAppendStats
  onReport: (report: EChartsPerformanceReport) => void
}

export interface EChartsDiagnostics {
  pause: () => void
  resume: () => void
  dispose: () => void
}

export interface EChartsDiagnosticsSnapshot {
  version: 1
  reports: Readonly<EChartsPerformanceReport & { atMs: number }>[]
  errors: Readonly<{ atMs: number, kind: 'TypeError' | 'RangeError' | 'SyntaxError' | 'Error' | 'unknown' }>[]
}

export interface EChartsDiagnosticsHistory {
  onReport: (report: EChartsPerformanceReport) => void
  recordError: (error: unknown) => void
  snapshot: () => EChartsDiagnosticsSnapshot
  exportJSON: () => string
}

function createClock() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return () => performance.now()
  }
  return Date.now
}

function metric<T extends number | null>(value: T): T {
  if (value !== null && !Number.isFinite(value)) {
    throw new TypeError('Expected a finite diagnostics metric.')
  }
  return value
}

/** 只投影诊断数值，避免回调附加的业务数据或自定义序列化函数进入历史。 */
function sample(report: EChartsPerformanceReport, atMs: number) {
  const { append, budget } = report
  return Object.freeze({
    atMs,
    durationMs: metric(report.durationMs),
    frames: metric(report.frames),
    fps: metric(report.fps),
    frameP95Ms: metric(report.frameP95Ms),
    maxFrameGapMs: metric(report.maxFrameGapMs),
    longFrames: metric(report.longFrames),
    averageRenderMs: metric(report.averageRenderMs),
    maxRenderMs: metric(report.maxRenderMs),
    slowRenders: metric(report.slowRenders),
    pixelRatio: metric(report.pixelRatio),
    width: metric(report.width),
    height: metric(report.height),
    buffers: metric(report.buffers),
    pixels: metric(report.pixels),
    estimatedBytes: metric(report.estimatedBytes),
    ...(budget && { budget: Object.freeze({ activeCount: metric(budget.activeCount), usedPixels: metric(budget.usedPixels) }) }),
    ...(append && {
      append: Object.freeze({
        receivedPerSecond: metric(append.receivedPerSecond),
        consumedPerSecond: metric(append.consumedPerSecond),
        droppedPerSecond: metric(append.droppedPerSecond),
        pending: metric(append.pending),
        maxWaitMs: metric(append.maxWaitMs),
      }),
    }),
  })
}

function errorKind(error: unknown): EChartsDiagnosticsSnapshot['errors'][number]['kind'] {
  if (error instanceof TypeError) {
    return 'TypeError'
  }
  if (error instanceof RangeError) {
    return 'RangeError'
  }
  if (error instanceof SyntaxError) {
    return 'SyntaxError'
  }
  return error instanceof Error ? 'Error' : 'unknown'
}

/** 独立于图表生命周期，窗口与异常各保留最近 limit 条。只记录相对毫秒数、指标和异常类别。 */
export function createEChartsDiagnosticsHistory(limit = 60): EChartsDiagnosticsHistory {
  if (!Number.isInteger(limit) || limit < 1 || limit > 600) {
    throw new RangeError('Diagnostics history limit must be an integer between 1 and 600.')
  }
  const now = createClock()
  const start = now()
  const data: EChartsDiagnosticsSnapshot = { version: 1, reports: [], errors: [] }

  function append<T>(items: T[], item: T) {
    if (items.length === limit) {
      items.shift()
    }
    items.push(item)
  }

  function onReport(report: EChartsPerformanceReport) {
    append(data.reports, sample(report, now() - start))
  }

  function recordError(error: unknown) {
    append(data.errors, Object.freeze({ atMs: now() - start, kind: errorKind(error) }))
  }

  function snapshot() {
    return { version: data.version, reports: data.reports.slice(), errors: data.errors.slice() }
  }

  function exportJSON() {
    return JSON.stringify(data)
  }

  return { onReport, recordError, snapshot, exportJSON }
}

interface BufferSize {
  width: number
  height: number
}

function readBuffers(chart: EChartsType) {
  const painter = chart.getZr().painter
  let width = 0
  let height = 0
  let pixels = 0
  let buffers = 0
  if ('eachBuiltinLayer' in painter && typeof painter.eachBuiltinLayer === 'function') {
    painter.eachBuiltinLayer((layer: { dom: BufferSize, domBack?: BufferSize, virtual?: boolean }) => {
      const { dom, domBack } = layer
      if (!layer.virtual) {
        width = dom.width
        height = dom.height
      }
      pixels += dom.width * dom.height
      buffers++
      if (domBack) {
        pixels += domBack.width * domBack.height
        buffers++
      }
    })
  }
  return { width, height, buffers, pixels, estimatedBytes: pixels * 4 }
}

/** 监听已有的 ZRender 渲染结果，不驱动新帧，也不读取图表数据。 */
export function createEChartsDiagnostics(chart: EChartsType, options: EChartsDiagnosticsOptions): EChartsDiagnostics {
  const { interval = 1000, renderBudgetMs = 1000 / 60, longFrameMs = 50, idleGapMs = 1000, onReport, budget, getAppendStats } = options
  if (!Number.isFinite(interval) || interval < 250 || interval > 2147483647 || !Number.isFinite(renderBudgetMs) || renderBudgetMs <= 0) {
    throw new RangeError('Invalid diagnostics interval or render budget.')
  }
  if (!Number.isFinite(longFrameMs) || longFrameMs <= 0 || !Number.isFinite(idleGapMs) || idleGapMs <= longFrameMs) {
    throw new RangeError('Invalid diagnostics long frame or idle gap threshold.')
  }
  if (chart.isDisposed()) {
    throw new Error('Cannot observe a disposed chart.')
  }
  const zr = chart.getZr()
  const now = createClock()
  // 仅保留最近 256 个间隔，排序只在生成报告时发生。每帧不创建样本对象。
  const gaps = new Float64Array(256)
  let timer: ReturnType<typeof setInterval> | undefined
  let disposed = false
  let started = 0
  let last: number | undefined
  let frames = 0
  let gapCount = 0
  let longFrames = 0
  let elapsed = 0
  let maxRender = 0
  let maxGap = 0
  let slow = 0
  let previousReceived = 0
  let previousConsumed = 0
  let previousDropped = 0

  function reset(time: number, stats = getAppendStats?.()) {
    started = time
    frames = elapsed = maxRender = maxGap = slow = gapCount = longFrames = 0
    if (stats) {
      // 提供方可能复用同一对象，只保留窗口起点的计数。
      previousReceived = stats.received
      previousConsumed = stats.consumed
      previousDropped = stats.dropped
    }
  }

  function rendered({ elapsedTime }: { elapsedTime: number }) {
    const time = now()
    if (last !== undefined) {
      const gap = time - last
      if (gap >= 0 && gap < idleGapMs) {
        gaps[gapCount++ % gaps.length] = gap
        maxGap = Math.max(maxGap, gap)
        if (gap >= longFrameMs) {
          longFrames++
        }
      }
    }
    last = time
    frames++
    elapsed += elapsedTime
    maxRender = Math.max(maxRender, elapsedTime)
    if (elapsedTime > renderBudgetMs) {
      slow++
    }
  }

  function pause() {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
      if (!chart.isDisposed()) {
        zr.off('rendered', rendered)
      }
    }
  }

  function dispose() {
    disposed = true
    pause()
  }

  function report() {
    if (chart.isDisposed()) {
      dispose()
      return
    }
    const time = now()
    const durationMs = time - started
    if (durationMs <= 0) {
      last = undefined
      reset(time)
      return
    }
    const count = Math.min(gapCount, gaps.length)
    let frameP95Ms: number | null = null
    if (count > 0) {
      const intervals = count === gaps.length ? gaps : gaps.subarray(0, count)
      frameP95Ms = intervals.sort()[Math.ceil(count * 0.95) - 1]
    }
    const result: EChartsPerformanceReport = {
      durationMs,
      frames,
      fps: frames * 1000 / durationMs,
      frameP95Ms,
      maxFrameGapMs: gapCount ? maxGap : null,
      longFrames,
      averageRenderMs: frames ? elapsed / frames : null,
      maxRenderMs: frames ? maxRender : null,
      slowRenders: slow,
      pixelRatio: chart.getDevicePixelRatio(),
      ...readBuffers(chart),
      ...(budget && { budget: { activeCount: budget.activeCount, usedPixels: budget.usedPixels } }),
    }
    const stats = getAppendStats?.()
    if (stats) {
      const { received, consumed, dropped, pending, maxWaitMs } = stats
      // 任一累计值回退表示队列已重置，三项都从零开始计算。
      const restarted = received < previousReceived || consumed < previousConsumed || dropped < previousDropped
      result.append = {
        receivedPerSecond: (received - (restarted ? 0 : previousReceived)) * 1000 / durationMs,
        consumedPerSecond: (consumed - (restarted ? 0 : previousConsumed)) * 1000 / durationMs,
        droppedPerSecond: (dropped - (restarted ? 0 : previousDropped)) * 1000 / durationMs,
        pending: metric(pending),
        maxWaitMs: metric(maxWaitMs),
      }
    }
    reset(time, stats)
    onReport(result)
  }

  function resume() {
    if (!disposed && !chart.isDisposed() && timer === undefined) {
      last = undefined
      reset(now())
      zr.on('rendered', rendered)
      timer = setInterval(report, interval)
    }
  }

  resume()
  return { pause, resume, dispose }
}
