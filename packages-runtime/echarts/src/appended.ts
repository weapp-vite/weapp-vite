import type { EChartsOption, EChartsType, SeriesOption } from 'echarts'

// 只记追加过的系列，不在逻辑层额外保留每一批大数组。
const appended = new WeakMap<EChartsType, Set<number>>()

export function appendChartData(chart: EChartsType, params: Parameters<EChartsType['appendData']>[0]) {
  // lines 会用占位数组替换 params.data，不能修改调用者传入的批次。
  chart.appendData({ ...params })
  let indices = appended.get(chart)
  if (!indices) {
    indices = new Set()
    appended.set(chart, indices)
  }
  indices.add(params.seriesIndex)
}

export function resetAppendedData(chart: EChartsType, previous?: EChartsType) {
  const indices = previous && appended.get(previous)
  if (indices) {
    appended.set(chart, indices)
    appended.delete(previous)
  }
  else {
    appended.delete(chart)
  }
}

interface LiveSeries {
  getRawData: () => { count: () => number, getRawDataItem: (index: number) => number[] }
  getLineCoords?: (index: number, coords: number[][]) => number
}

/** TypedArray 提供器会释放已消费的批次；只在重建时读取数据仓库，保留后续追加格式。 */
function snapshotBuffer(chart: EChartsType, index: number, data: ArrayBufferView) {
  // ECharts 公开类型隐藏了模型读取接口，运行时追加本身也使用此接口。
  const engine = chart as unknown as { getModel: () => { getSeriesByIndex: (i: number) => LiveSeries } }
  const model = engine.getModel().getSeriesByIndex(index)
  const raw = model.getRawData()
  const count = raw.count()
  if (!count) {
    return data
  }
  if (model.getLineCoords) {
    const coords: number[][] = []
    const flat: number[] = []
    for (let i = 0; i < count; i++) {
      const length = model.getLineCoords(i, coords)
      flat.push(length)
      for (let j = 0; j < length; j++) {
        flat.push(coords[j][0], coords[j][1])
      }
    }
    return new Float64Array(flat)
  }
  const first = raw.getRawDataItem(0)
  const TypedArray = data.constructor as new (size: number) => { set: (row: number[], offset: number) => void }
  const buffer = new TypedArray(count * first.length)
  buffer.set(first, 0)
  for (let i = 1; i < count; i++) {
    buffer.set(raw.getRawDataItem(i), i * first.length)
  }
  return buffer
}

/** 换肤或降采样时按 id 匹配；未追加的系列仍使用最新声明式配置。 */
export function restoreAppendedData(chart: EChartsType, state: EChartsOption, restored: EChartsOption): EChartsOption {
  const indices = appended.get(chart)
  const base = restored.baseOption ?? restored
  if (!indices || !Array.isArray(state.series) || !base.series) {
    return restored
  }
  const series = Array.isArray(base.series) ? base.series.slice() : [base.series]
  for (const index of indices) {
    const live: SeriesOption = state.series[index]
    if (!live || !('data' in live) || live.data == null) {
      continue
    }
    const target = live.id == null ? index : series.findIndex(item => item?.id != null && String(item.id) === String(live.id))
    const original = series[target]
    if (!original || (original.type && original.type !== live.type)) {
      continue
    }
    const data = ArrayBuffer.isView(live.data) ? snapshotBuffer(chart, index, live.data) : live.data
    series[target] = { ...original, data } as typeof original
  }
  const next = { ...base, series }
  return restored.baseOption ? { ...restored, baseOption: next } : next
}
