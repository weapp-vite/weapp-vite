import type { EChartsType } from 'echarts'
import type { CanvasBudgetUsage } from './platform/budget'

export interface EChartsPerformanceReport {
  durationMs: number
  frames: number
  /** 每秒完成的绘制次数，不是设备刷新率或输入采样率。 */
  fps: number
  /** 窗口内不足两帧时没有间隔。 */
  frameP95Ms: number | null
  maxFrameGapMs: number | null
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
}

export interface EChartsDiagnosticsOptions {
  /** 默认每秒报告一次，最短 250 毫秒。 */
  interval?: number
  /** 单次绘制耗时超过该值时计入慢绘制，默认约 16.7 毫秒。 */
  renderBudgetMs?: number
  budget?: CanvasBudgetUsage
  onReport: (report: EChartsPerformanceReport) => void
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
export function createEChartsDiagnostics(chart: EChartsType, options: EChartsDiagnosticsOptions) {
  const { interval = 1000, renderBudgetMs = 1000 / 60, onReport, budget } = options
  if (!Number.isFinite(interval) || interval < 250 || interval > 2147483647 || !Number.isFinite(renderBudgetMs) || renderBudgetMs <= 0) {
    throw new RangeError('Invalid diagnostics interval or render budget.')
  }
  if (chart.isDisposed()) {
    throw new Error('Cannot observe a disposed chart.')
  }
  const zr = chart.getZr()
  const now = typeof performance !== 'undefined' && typeof performance.now === 'function' ? () => performance.now() : Date.now
  // 仅保留最近 256 个间隔，排序只在生成报告时发生。每帧不创建样本对象。
  const gaps = new Float64Array(256)
  let timer: ReturnType<typeof setInterval> | undefined
  let disposed = false
  let started = 0
  let last = 0
  let frames = 0
  let elapsed = 0
  let maxRender = 0
  let maxGap = 0
  let slow = 0

  function reset(time: number) {
    started = time
    frames = elapsed = maxRender = maxGap = slow = 0
  }

  function rendered({ elapsedTime }: { elapsedTime: number }) {
    const time = now()
    if (frames) {
      const gap = Math.max(0, time - last)
      gaps[(frames - 1) % gaps.length] = gap
      maxGap = Math.max(maxGap, gap)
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
      reset(time)
      return
    }
    const count = Math.min(frames - 1, gaps.length)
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
      maxFrameGapMs: frames > 1 ? maxGap : null,
      averageRenderMs: frames ? elapsed / frames : null,
      maxRenderMs: frames ? maxRender : null,
      slowRenders: slow,
      pixelRatio: chart.getDevicePixelRatio(),
      ...readBuffers(chart),
      ...(budget && { budget: { activeCount: budget.activeCount, usedPixels: budget.usedPixels } }),
    }
    reset(time)
    onReport(result)
  }

  function resume() {
    if (!disposed && !chart.isDisposed() && timer === undefined) {
      reset(now())
      zr.on('rendered', rendered)
      timer = setInterval(report, interval)
    }
  }

  resume()
  return { pause, resume, dispose }
}
