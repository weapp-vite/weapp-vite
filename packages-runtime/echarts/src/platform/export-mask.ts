import type { EChartsType } from 'echarts'

// 组件源码与业务分包里的浮层控制器可能来自不同模块副本，只在同一图表上共享状态。
export const exportMask = Symbol.for('@wevu/echarts/export-mask')

export interface ExportMask {
  hidden: boolean
  repaint: () => void
}

type Chart = EChartsType & { [exportMask]?: ExportMask }

export function hasExportMasks(chart: Chart) {
  return !!chart[exportMask]
}

/** 仅在同步取像期间暂停挖孔，不等待异步编码或写文件完成。 */
export function withExportMasksHidden<T>(chart: Chart, capture: () => T): T {
  const mask = chart[exportMask]
  if (!mask || mask.hidden) {
    return capture()
  }
  mask.hidden = true
  try {
    mask.repaint()
    return capture()
  }
  finally {
    mask.hidden = false
    if (!chart.isDisposed()) {
      mask.repaint()
    }
  }
}
