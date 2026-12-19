import type { EChartsOption, EChartsType, SeriesOption } from 'echarts'
import type { EChartsAppendWindow } from './types'

// 显式 id 统一为字符串，未命名系列用数字下标，避免 id 为 0 时与第一个系列混淆。
interface BatchState {
  uid: string
  baseLength: number
  count: number
}
const appended = new WeakMap<EChartsType, Map<string | number, BatchState>>()

function seriesKey(id: string | number | undefined, index: number) {
  return id == null ? index : String(id)
}

interface LiveModel {
  getSeriesByIndex: (index: number) => LiveSeries
  eachRawSeries: (visit: (series: LiveSeries, index: number) => void) => void
}

function modelOf(chart: EChartsType) {
  // ECharts 6 隐藏了 getModel 的公开类型，按追加接口本身使用的模型读取身份，不复制数据。
  const engine = chart as unknown as { getModel: () => LiveModel }
  return engine.getModel()
}

/** replaceMerge 可在原下标留下空洞，预算也应按当前实例的系列 id 定位。 */
export function getAppendSeriesId(chart: EChartsType, index: number) {
  const id = modelOf(chart).getSeriesByIndex(index)?.option.id
  return id == null ? undefined : String(id)
}

type AppendParams = Parameters<EChartsType['appendData']>[0]

/** 数字数组也可能是普通散点，等目标系列可用时才按紧凑线路格式检查并计数。 */
export function validatePackedLines(data: ArrayLike<number>) {
  let lines = 0
  for (let i = 0; i < data.length;) {
    lines++
    const count = data[i++]
    if (!Number.isSafeInteger(count) || count < 2 || count * 2 > data.length - i) {
      throw new RangeError('Invalid packed line point count.')
    }
    const end = i + count * 2
    while (i < end) {
      if (!Number.isFinite(data[i++])) {
        throw new RangeError('Invalid packed line coordinate.')
      }
    }
  }
  return lines
}

interface RawData {
  dimensions: string[]
  count: () => number
  getStore: () => { get: (dim: number, index: number) => number }
}

interface LiveSeries {
  uid: string
  option: { id?: string | number, type?: string, data?: ArrayLike<unknown> }
  getRawData: () => RawData
  getLineCoords?: (index: number, coords: number[][]) => number
}

function rowStride(model: LiveSeries, raw: RawData, typed = ArrayBuffer.isView(model.option.data)) {
  return typed && !model.getLineCoords ? raw.dimensions.length : 1
}

/** 回收画布时只保留行布局，后台收到二进制批次时不再依赖已销毁的图表。 */
export function captureAppendLayouts(chart: EChartsType) {
  const layouts: { lines: boolean, stride: number }[] = []
  modelOf(chart)?.eachRawSeries((model, index) => {
    layouts[index] = { lines: !!model.getLineCoords, stride: rowStride(model, model.getRawData()) }
  })
  return layouts
}

/** 普通数组按行切片，TypedArray 按原始维度切片；紧凑线路由点数决定行宽。 */
export function getAppendLayout(chart: EChartsType, seriesIndex: number) {
  const model = modelOf(chart).getSeriesByIndex(seriesIndex)
  const typed = ArrayBuffer.isView(model.option.data)
  return { lines: !!model.getLineCoords, stride: rowStride(model, model.getRawData(), typed), typed }
}

// 原始数据重建后重新验证顺序；连续追加只检查新样本和跨批次边界。
const orderedCounts = new WeakMap<RawData, number>()

function timestamp(item: unknown) {
  const value = item && typeof item === 'object' && 'value' in item ? item.value : item
  const first = Array.isArray(value) ? value[0] : value
  const time = first instanceof Date ? first.getTime() : first
  if (typeof time !== 'number' || !Number.isFinite(time)) {
    throw new RangeError('Append window requires finite timestamps in milliseconds.')
  }
  return time
}

// 连续采样往往只过期零到一行；时间跳跃时在已验证有序的区间内二分，保留边界上的重复值。
function firstRetainedRow(start: number, end: number, cutoff: number, timeAt: (index: number) => number) {
  if (start === end || timeAt(start) >= cutoff) {
    return start
  }
  if (timeAt(start + 1) >= cutoff) {
    return start + 1
  }
  start += 2
  while (start < end) {
    const mid = Math.floor((start + end) / 2)
    if (timeAt(mid) < cutoff) {
      start = mid + 1
    }
    else {
      end = mid
    }
  }
  return start
}

/** 在申请画布额度前计算实际保留行数，不复制历史数据或写入图表。 */
export function prepareAppendWindow(chart: EChartsType, params: AppendParams, window?: EChartsAppendWindow) {
  const maxPoints = window?.maxPoints
  const maxAgeMs = window?.maxAgeMs
  if (maxPoints === undefined && maxAgeMs === undefined) {
    return
  }
  if ((maxPoints !== undefined && (!Number.isSafeInteger(maxPoints) || maxPoints <= 0))
    || (maxAgeMs !== undefined && (!Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0))) {
    throw new RangeError('Append window limits must be positive safe integers.')
  }
  const model = modelOf(chart).getSeriesByIndex(params.seriesIndex)
  const live = model.option.data
  const raw = model.getRawData()
  const before = raw.count()
  const data = params.data
  const lines = !!model.getLineCoords
  const packed = lines && typeof data[0] === 'number'
  const typed = ArrayBuffer.isView(live)
  const stride = rowStride(model, raw, typed)
  const incoming = packed ? validatePackedLines(data) : data.length / stride
  if (!Number.isSafeInteger(incoming) || (!lines && data.length && typed !== ArrayBuffer.isView(data))) {
    throw new RangeError('Append window requires complete rows matching the series data format.')
  }
  const total = before + incoming
  let skip = maxPoints === undefined ? 0 : Math.max(0, total - maxPoints)
  if (maxAgeMs !== undefined) {
    if (lines) {
      throw new RangeError('Use maxPoints for lines; maxAgeMs requires timestamped samples.')
    }
    const store = typed && raw.getStore()
    function timeAt(index: number) {
      return index < before
        ? timestamp(store ? store.get(0, index) : live?.[index])
        : timestamp(data[(index - before) * stride])
    }
    let latest = -Infinity
    const start = orderedCounts.get(raw) === before ? Math.max(0, before - 1) : 0
    for (let i = start; i < total; i++) {
      const time = timeAt(i)
      if (time < latest) {
        throw new RangeError('Append window timestamps must be nondecreasing.')
      }
      latest = time
    }
    skip = firstRetainedRow(skip, total, latest - maxAgeMs, timeAt)
  }
  return { count: total - skip, skip, packed, replace: skip > 0 || (lines && typed) }
}

interface NumericBuffer extends ArrayBufferView, ArrayLike<number> {
  [index: number]: number
  set: (source: ArrayLike<number>, offset: number) => void
  subarray: (start: number) => ArrayLike<number>
}

/** 已消费的历史以仓库为准，调用者仍可能复用输入缓冲区。新增尾段整块写入最终缓冲区。 */
function typedRows(raw: RawData, data: ArrayBufferView, skip: number, incoming?: NumericBuffer) {
  const size = raw.dimensions.length
  const store = raw.getStore()
  const end = raw.count()
  const TypedArray = data.constructor as new (size: number) => NumericBuffer
  const result = new TypedArray((end - skip) * size + (incoming?.length ?? 0))
  let cursor = 0
  for (let row = skip; row < end; row++) {
    for (let dim = 0; dim < size; dim++) {
      result[cursor++] = store.get(dim, row)
    }
  }
  if (incoming?.length) {
    const offset = (skip - end) * size
    result.set(offset > 0 ? incoming.subarray(offset) : incoming, cursor)
  }
  return result
}

// ECharts 6.1 合并紧凑线路时仍会加上旧坐标偏移。窗口改用标准坐标行，不修改引擎私有字段。
function appendPackedRows(rows: unknown[], data: ArrayLike<number>, skip: number) {
  for (let i = 0; i < data.length;) {
    const count = data[i++]
    if (skip-- > 0) {
      i += count * 2
      continue
    }
    const coords: number[][] = []
    for (let j = 0; j < count; j++) {
      coords.push([data[i++], data[i++]])
    }
    rows.push(coords)
  }
}

function retainedRows(model: LiveSeries, skip: number, incoming?: AppendParams['data'], packed = false) {
  const live = model.option.data
  const raw = model.getRawData()
  if (ArrayBuffer.isView(live) && !model.getLineCoords) {
    return typedRows(raw, live, skip, incoming)
  }
  const end = raw.count()
  if (skip >= end && !packed && Array.isArray(incoming)) {
    // setOption 会克隆普通数组；整批保留时无需再复制一次。
    return skip === end ? incoming : incoming.slice(skip - end)
  }
  const rows: unknown[] = []
  for (let i = skip; i < end; i++) {
    if (model.getLineCoords && ArrayBuffer.isView(live)) {
      const coords: number[][] = []
      model.getLineCoords(i, coords)
      rows.push(coords)
    }
    else {
      rows.push(live?.[i])
    }
  }
  if (incoming) {
    if (packed) {
      appendPackedRows(rows, incoming, skip - end)
    }
    else {
      for (let i = Math.max(0, skip - end); i < incoming.length; i++) {
        rows.push(incoming[i])
      }
    }
  }
  return rows
}

function replaceWindow(chart: EChartsType, params: AppendParams, skip: number, packed: boolean) {
  const series: SeriesOption[] = []
  modelOf(chart).eachRawSeries((model, index) => {
    const target = index === params.seriesIndex
    const live = model.option.data
    // setOption 也重建未指定的系列。仅补齐已被 TypedArray 提供器消费的相邻批次。
    if (!target) {
      if (!ArrayBuffer.isView(live)) {
        return
      }
      const raw = model.getRawData()
      if (live.length === raw.count() * rowStride(model, raw, true)) {
        return
      }
    }
    const data = target ? retainedRows(model, skip, params.data, packed) : retainedRows(model, 0)
    const id = model.option.id
    if (id == null) {
      while (series.length < index) {
        series.push({})
      }
    }
    series.push({ id, data } as SeriesOption)
  })
  // 原生 appendData 不支持删除。同步更新模型供下一批读取，与原生追加一样在下一帧合并绘制。
  // SSR 没有动画帧，必须同步绘制。
  chart.setOption({ series }, { silent: true, lazyUpdate: !chart.isSSR() })
}

/** 未启用窗口时走原生追加；淘汰时只提交保留的尾段，避免先追加整个批次再裁剪。 */
export function appendChartData(chart: EChartsType, params: AppendParams, window?: EChartsAppendWindow, plan = prepareAppendWindow(chart, params, window)) {
  const model = modelOf(chart).getSeriesByIndex(params.seriesIndex)
  const key = seriesKey(model.option.id, params.seriesIndex)
  const baseLength = model.option.data?.length ?? 0
  if (plan?.replace) {
    replaceWindow(chart, params, plan.skip, plan.packed)
  }
  else {
    const batch = { ...params }
    if (model.getLineCoords && typeof params.data[0] === 'number') {
      if (!plan) {
        validatePackedLines(params.data)
      }
      if (!ArrayBuffer.isView(model.option.data)) {
        batch.data = []
        appendPackedRows(batch.data, params.data, 0)
      }
    }
    // lines 会用占位数组替换 params.data，不能修改调用者传入的批次。
    chart.appendData(batch)
  }
  let tracked = appended.get(chart)
  if (!tracked) {
    tracked = new Map()
    appended.set(chart, tracked)
  }
  const batch = tracked.get(key)
  const raw = model.getRawData()
  const count = raw.count()
  if (window?.maxAgeMs !== undefined) {
    orderedCounts.set(raw, count)
  }
  if (batch?.uid === model.uid) {
    batch.count = count
  }
  else {
    tracked.set(key, { uid: model.uid, baseLength, count })
  }
}

/** 仅保留追加批次元数据，不让待恢复的页面持有旧图表。 */
export function captureAppendedData(previous: EChartsType) {
  const tracked = appended.get(previous)
  if (!tracked) {
    return
  }
  return (chart: EChartsType) => {
    const next = new Map<string | number, BatchState>()
    modelOf(chart).eachRawSeries((model, index) => {
      const key = seriesKey(model.option.id, index)
      const batch = tracked.get(key)
      if (batch) {
        next.set(key, { ...batch, uid: model.uid })
      }
    })
    if (next.size) {
      appended.set(chart, next)
    }
  }
}

export function resetAppendedData(chart: EChartsType, previous?: EChartsType) {
  const restore = previous && captureAppendedData(previous)
  appended.delete(chart)
  restore?.(chart)
}

export function pruneAppendedData(chart: EChartsType) {
  const tracked = appended.get(chart)
  if (!tracked) {
    return
  }
  const next = new Map<string | number, BatchState>()
  modelOf(chart).eachRawSeries((model, index) => {
    const key = seriesKey(model.option.id, index)
    const batch = tracked.get(key)
    if (batch?.uid === model.uid && batch.count === model.getRawData().count()) {
      next.set(key, batch)
    }
  })
  if (next.size) {
    appended.set(chart, next)
  }
  else {
    appended.delete(chart)
  }
}

/** TypedArray 提供器会释放已消费的批次；只在重建时读取数据仓库，保留后续追加格式。 */
function snapshotBuffer(chart: EChartsType, index: number, data: ArrayBufferView) {
  const model = modelOf(chart).getSeriesByIndex(index)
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
  return typedRows(raw, data, 0)
}

// 微信跨组件传值后数组引用会变化，不能只比较引用。
function sameSample(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => sameSample(value, b[index]))
  }
  if (a && b && typeof a === 'object' && typeof b === 'object'
    && Object.getPrototypeOf(a) === Object.prototype && Object.getPrototypeOf(b) === Object.prototype) {
    const keys = Object.keys(a)
    return keys.length === Object.keys(b).length && keys.every(key =>
      Object.prototype.hasOwnProperty.call(b, key) && sameSample(Reflect.get(a, key), Reflect.get(b, key)))
  }
  return false
}

export function isDataArray(value: unknown): value is ArrayLike<unknown> {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && 'length' in value)
}

/** 自动合并时，不让换序后重复传入的原始数据截断此前追加的样本。 */
export function preserveReorderedData(chart: EChartsType, option: EChartsOption): EChartsOption {
  const tracked = appended.get(chart)
  const base = option.baseOption ?? option
  const items = base.series
  if (!tracked || !Array.isArray(items)) {
    return option
  }
  let next: SeriesOption[] | undefined
  modelOf(chart).eachRawSeries((model, index) => {
    const id = model.option.id
    if (id == null) {
      return
    }
    const batch = tracked.get(String(id))
    if (!batch || batch.uid !== model.uid) {
      return
    }
    const target = items[index]?.id === id ? index : items.findIndex(item => item?.id != null && String(item.id) === String(id))
    const item = items[target]
    if (!item || !('data' in item) || !item.data || (item.type && item.type !== model.option.type)) {
      return
    }
    const input = item.data
    if (!isDataArray(input) || input.length !== batch.baseLength) {
      return
    }
    const live = model.option.data
    if (!live) {
      return
    }
    const data = ArrayBuffer.isView(live) ? snapshotBuffer(chart, index, live) : live
    if (!isDataArray(data) || data.length <= input.length) {
      return
    }
    for (let i = 0; i < input.length; i++) {
      if (!sameSample(input[i], data[i])) {
        return
      }
    }
    next ??= items.slice()
    next[target] = { ...item, data } as SeriesOption
  })
  if (!next) {
    return option
  }
  const result = { ...base, series: next }
  return option.baseOption ? { ...option, baseOption: result } : result
}

/** 换肤或降采样时按 id 匹配；未追加的系列仍使用最新声明式配置。 */
export function restoreAppendedData(chart: EChartsType, state: EChartsOption, restored: EChartsOption): EChartsOption {
  const tracked = appended.get(chart)
  const base = restored.baseOption ?? restored
  if (!tracked || !Array.isArray(state.series) || !base.series) {
    return restored
  }
  const series = Array.isArray(base.series) ? base.series.slice() : [base.series]
  const targets = new Map<string | number, number>()
  series.forEach((item, index) => {
    if (item) {
      targets.set(seriesKey(item.id, index), index)
    }
  })
  for (let index = 0; index < state.series.length; index++) {
    const live: SeriesOption = state.series[index]
    if (!live || !('data' in live) || live.data == null) {
      continue
    }
    const key = seriesKey(live.id, index)
    const target = targets.get(key)
    const batch = tracked.get(key)
    if (target == null || !batch || batch.uid !== modelOf(chart).getSeriesByIndex(index).uid) {
      continue
    }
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
