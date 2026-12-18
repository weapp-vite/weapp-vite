import type { CanvasBudgetUsage, EChartsType } from '@wevu/echarts'
import type { EChartsPerformanceReport } from '@wevu/echarts/diagnostics'
import { createEChartsDiagnostics } from '@wevu/echarts/diagnostics'
import { onHide, onLoad, onShow, onUnload, shallowRef } from 'wevu'

/** 只有显式打开诊断时才监听渲染，页面切换和实例重建都不复用旧的采样窗口。 */
export function useChartDiagnostics(budget?: CanvasBudgetUsage) {
  const enabled = shallowRef(false)
  const report = shallowRef<EChartsPerformanceReport | undefined>(undefined)
  let monitor: ReturnType<typeof createEChartsDiagnostics> | undefined
  let visible = true

  function detach() {
    monitor?.dispose()
    monitor = undefined
    report.value = undefined
  }

  function attach(chart?: EChartsType | null) {
    if (!enabled.value) {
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
            && last.buffers === next.buffers && last.pixels === next.pixels
            && last.budget?.activeCount === next.budget?.activeCount && last.budget?.usedPixels === next.budget?.usedPixels) {
            return
          }
          report.value = next
        },
      })
      if (!visible) {
        monitor.pause()
      }
    }
  }

  onLoad((query) => {
    enabled.value = query?.diagnostics === '1'
  })
  onHide(() => {
    visible = false
    monitor?.pause()
  })
  onShow(() => {
    visible = true
    monitor?.resume()
  })
  onUnload(detach)
  return { enabled, report, attach, detach }
}
