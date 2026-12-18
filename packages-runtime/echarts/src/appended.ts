import type { EChartsOption, EChartsType, SeriesOption } from 'echarts'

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

// 数字数组也可能是普通散点，等目标系列可用时才按紧凑线路格式检查。
function validatePackedLines(data: ArrayLike<number>) {
  for (let i = 0; i < data.length;) {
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
}

export function appendChartData(chart: EChartsType, params: AppendParams) {
  const model = modelOf(chart).getSeriesByIndex(params.seriesIndex)
  if (model.getLineCoords && typeof params.data[0] === 'number') {
    validatePackedLines(params.data)
  }
  const key = seriesKey(model.option.id, params.seriesIndex)
  const baseLength = model.option.data?.length ?? 0
  // lines 会用占位数组替换 params.data，不能修改调用者传入的批次。
  chart.appendData({ ...params })
  let tracked = appended.get(chart)
  if (!tracked) {
    tracked = new Map()
    appended.set(chart, tracked)
  }
  const batch = tracked.get(key)
  const count = model.getRawData().count()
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

interface LiveSeries {
  uid: string
  option: { id?: string | number, type?: string, data?: ArrayLike<unknown> }
  getRawData: () => { count: () => number, getRawDataItem: (index: number) => number[] }
  getLineCoords?: (index: number, coords: number[][]) => number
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
  const first = raw.getRawDataItem(0)
  const TypedArray = data.constructor as new (size: number) => ArrayLike<number> & { set: (row: number[], offset: number) => void }
  const buffer = new TypedArray(count * first.length)
  buffer.set(first, 0)
  for (let i = 1; i < count; i++) {
    buffer.set(raw.getRawDataItem(i), i * first.length)
  }
  return buffer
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

function isDataArray(value: unknown): value is ArrayLike<unknown> {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && 'length' in value)
}

// 批次数不能约束大数组；嵌套行、对象字段和 TypedArray 元素共用一个额度。
const maxQueuedElements = 100000

/** 仅在画布暂时不可用时复制批次，队满拒绝新批次，不挤掉已接受的数据。 */
export function createAppendQueue() {
  const pending = new Map<AppendParams, number>()
  let used = 0
  let draining = false

  function push({ seriesIndex, data }: AppendParams, limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1 || pending.size >= limit) {
      throw new RangeError('ECharts append buffer limit reached or invalid.')
    }
    if (!Number.isSafeInteger(seriesIndex) || seriesIndex < 0) {
      throw new RangeError('Invalid append series index.')
    }
    if (!isDataArray(data)) {
      throw new TypeError('Buffered append data must be an array or TypedArray.')
    }

    let size = 0
    function reserve(count: number) {
      size += count
      if (used + size > maxQueuedElements) {
        throw new RangeError('ECharts append buffer exceeds 100000 elements.')
      }
    }

    function copy(value: unknown): unknown {
      if (isDataArray(value)) {
        reserve(value.length)
        if (Array.isArray(value)) {
          return value.map(copy)
        }
        const TypedArray = value.constructor as new (source: ArrayLike<unknown>) => ArrayLike<unknown>
        return new TypedArray(value)
      }
      if (value instanceof Date) {
        return new Date(value.getTime())
      }
      if (value && typeof value === 'object') {
        const keys = Object.keys(value)
        reserve(keys.length)
        const item: Record<string, unknown> = { ...value }
        for (const key of keys) {
          item[key] = copy(item[key])
        }
        return item
      }
      return value
    }

    const batch = { seriesIndex, data: copy(data) }
    pending.set(batch, size)
    used += size
  }

  function drain(append: (params: AppendParams) => void) {
    if (draining) {
      return
    }
    draining = true
    try {
      // 只移除成功的批次；回调抛错时从失败处恢复，避免重复追加。
      for (const [batch, size] of pending) {
        append(batch)
        if (pending.delete(batch)) {
          used -= size
        }
      }
    }
    finally {
      draining = false
    }
  }

  function clear() {
    pending.clear()
    used = 0
  }

  return { push, drain, clear }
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
