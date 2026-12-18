import type { CanvasBudgetUsage, EChartsType } from '@wevu/echarts'
import type { EChartsDiagnostics, EChartsDiagnosticsHistory, EChartsPerformanceReport } from '@wevu/echarts/diagnostics'
import { createEChartsDiagnostics, createEChartsDiagnosticsHistory } from '@wevu/echarts/diagnostics'
import { onHide, onLoad, onShow, onUnload, shallowRef } from 'wevu'

// 视图只接收可见指标，完整精度与历史留在逻辑层供导出。
function displayReport(r: EChartsPerformanceReport) {
  return {
    frames: r.frames,
    fps: Math.round(r.fps * 10) / 10,
    frameP95Ms: r.frameP95Ms == null ? null : Math.round(r.frameP95Ms),
    maxFrameGapMs: r.maxFrameGapMs == null ? null : Math.round(r.maxFrameGapMs),
    longFrames: r.longFrames,
    averageRenderMs: r.averageRenderMs == null ? null : Math.round(r.averageRenderMs * 10) / 10,
    slowRenders: r.slowRenders,
    pixelRatio: r.pixelRatio,
    width: r.width,
    height: r.height,
    estimatedBytes: r.estimatedBytes,
    budget: r.budget,
  }
}

export type DisplayReport = ReturnType<typeof displayReport>

export interface ChartDiagnosticsSummary {
  trend: string
  errors: number
  lastError: string
}

/** 只有显式打开诊断时才监听渲染，页面切换和实例重建都不复用旧的采样窗口。 */
export function useChartDiagnostics(budget?: CanvasBudgetUsage) {
  const enabled = shallowRef(false)
  const report = shallowRef<DisplayReport | undefined>(undefined)
  const summary = shallowRef<ChartDiagnosticsSummary | undefined>(undefined)
  let monitor: EChartsDiagnostics | undefined
  let history: EChartsDiagnosticsHistory | undefined
  let visible = true

  function refreshSummary(session: EChartsDiagnosticsHistory) {
    const { reports, errors } = session.snapshot()
    summary.value = {
      trend: reports.slice(-6).map(r => r.fps.toFixed(1)).join(' → '),
      errors: errors.length,
      lastError: errors[errors.length - 1]?.kind ?? '',
    }
  }

  function recordError(error: unknown) {
    if (history) {
      history.recordError(error)
      refreshSummary(history)
    }
  }

  function copyReport() {
    if (history && summary.value) {
      wx.setClipboardData({
        data: history.exportJSON(),
        fail() {
          wx.showToast({ title: '复制失败，请重试', icon: 'none' })
        },
      })
    }
  }

  function detach() {
    monitor?.dispose()
    monitor = undefined
    report.value = undefined
  }

  function attach(chart?: EChartsType | null) {
    const session = history
    if (!session) {
      return
    }
    detach()
    if (chart) {
      monitor = createEChartsDiagnostics(chart, {
        budget,
        onReport(next) {
          // 静止期间只在尺寸、图层或同页预算改变时更新视图，不让诊断本身持续触发 setData。
          const last = report.value
          if (last?.frames === 0 && next.frames === 0
            && last.width === next.width && last.height === next.height && last.pixelRatio === next.pixelRatio
            && last.estimatedBytes === next.estimatedBytes
            && last.budget?.activeCount === next.budget?.activeCount && last.budget?.usedPixels === next.budget?.usedPixels) {
            return
          }
          session.onReport(next)
          report.value = displayReport(next)
          refreshSummary(session)
        },
      })
      if (!visible) {
        monitor.pause()
      }
    }
  }

  onLoad((query) => {
    if (query?.diagnostics === '1') {
      history = createEChartsDiagnosticsHistory()
      enabled.value = true
    }
  })
  onHide(() => {
    visible = false
    monitor?.pause()
  })
  onShow(() => {
    visible = true
    monitor?.resume()
  })
  onUnload(() => {
    detach()
    history = undefined
    summary.value = undefined
  })
  return { enabled, report, summary, attach, detach, recordError, copyReport }
}
