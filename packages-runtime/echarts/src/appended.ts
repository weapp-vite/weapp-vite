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

// 数字数组也可能是普通散点，等目标系列可用时才按紧凑线路格式检查。
function validatePackedLines(data: ArrayLike<number>) {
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
  const stride = typed && !lines ? raw.dimensions.length : 1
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
    // 时间下界包含端点；先应用条数限制，无需遍历已淘汰的前缀。
    while (skip < total && timeAt(skip) < latest - maxAgeMs) {
      skip++
    }
  }
  return { count: total - skip, skip, packed, replace: skip > 0 || (lines && typed) }
}

/** TypedArray 的已消费批次只在数据仓库中，直接写入最终大小的缓冲区。 */
function typedRows(raw: RawData, data: ArrayBufferView, skip: number, incoming?: ArrayLike<number>) {
  const size = raw.dimensions.length
  const store = raw.getStore()
  const end = raw.count()
  const TypedArray = data.constructor as new (size: number) => ArrayBufferView & { [index: number]: number }
  const result = new TypedArray((end - skip) * size + (incoming?.length ?? 0))
  let cursor = 0
  for (let row = skip; row < end; row++) {
    for (let dim = 0; dim < size; dim++) {
      result[cursor++] = store.get(dim, row)
    }
  }
  if (incoming) {
    for (let i = Math.max(0, skip - end) * size; i < incoming.length; i++) {
      result[cursor++] = incoming[i]
    }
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
  const rows: unknown[] = []
  const end = raw.count()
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
      if (live.length === raw.count() * (model.getLineCoords ? 1 : raw.dimensions.length)) {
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
  chart.setOption({ series }, { silent: true })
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

function isDataArray(value: unknown): value is ArrayLike<unknown> {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && 'length' in value)
}

// 批次数不能约束大数组；嵌套行、对象字段和 TypedArray 元素共用一个额度。
const maxQueuedElements = 100000

/** 仅在画布暂时不可用时复制批次，队满拒绝新批次，不挤掉已接受的数据。 */
export function createAppendQueue() {
  interface Entry {
    batch: AppendParams
    size: number
    parts?: AppendParams['data'][]
  }
  const pending = new Set<Entry>()
  let used = 0
  let draining = false
  let tail: Entry | undefined

  function push({ seriesIndex, data }: AppendParams, limit: number, policy: 'continue' | 'latest' | 'merge' = 'continue') {
    let previous: Entry | undefined
    if (policy === 'latest') {
      for (const entry of pending) {
        if (entry.batch.seriesIndex === seriesIndex) {
          previous = entry
        }
      }
    }
    // 微信页面和组件可能来自不同执行上下文，普通数组不能用构造函数身份比较。
    const merge = policy === 'merge' && tail?.batch.seriesIndex === seriesIndex
      && (Array.isArray(data) ? Array.isArray(tail.batch.data) : tail.batch.data.constructor === data?.constructor)
    if (!Number.isSafeInteger(limit) || limit < 1 || (!previous && !merge && pending.size >= limit)) {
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
      if (used - (previous?.size ?? 0) + size > maxQueuedElements) {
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

    if (!data.length) {
      return
    }
    const batch = { seriesIndex, data: copy(data) as AppendParams['data'] }
    if (previous) {
      pending.delete(previous)
      used -= previous.size
    }
    if (merge && tail) {
      // 合并时先保留分段，消费时只分配一次连续存储，避免反复复制大批次。
      tail.parts ??= [tail.batch.data]
      tail.parts.push(batch.data)
      tail.size += size
    }
    else {
      tail = { batch, size }
      pending.add(tail)
    }
    used += size
  }

  function combine({ batch, parts }: Entry): AppendParams {
    if (!parts) {
      return batch
    }
    if (Array.isArray(batch.data)) {
      return { seriesIndex: batch.seriesIndex, data: parts.flat() }
    }
    const length = parts.reduce((total, part) => total + part.length, 0)
    const BufferType = batch.data.constructor as new (length: number) => AppendParams['data']
    const data = new BufferType(length)
    let offset = 0
    for (const part of parts) {
      data.set(part, offset)
      offset += part.length
    }
    return { seriesIndex: batch.seriesIndex, data }
  }

  function drain(append: (params: AppendParams) => void, shouldYield?: () => boolean) {
    if (draining) {
      return
    }
    draining = true
    try {
      // 只移除成功的批次；回调抛错时从失败处恢复，避免重复追加。
      for (const entry of pending) {
        append(combine(entry))
        if (pending.delete(entry)) {
          used -= entry.size
          if (entry === tail) {
            tail = undefined
          }
        }
        if (shouldYield?.()) {
          break
        }
      }
    }
    finally {
      draining = false
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  let consume: ((params: AppendParams) => void) | undefined
  let ready: (() => void) | undefined
  let completion: Promise<void> | undefined
  let remaining = 0

  function pause() {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    consume = undefined
  }

  function frame() {
    timer = undefined
    const apply = consume
    if (!apply) {
      return
    }
    const start = Date.now()
    let batches = 0
    drain(apply, () => ++batches >= 4 || consume !== apply || Date.now() - start >= 6)
    remaining -= batches
    if (!pending.size || remaining <= 0) {
      ready?.()
      ready = undefined
      completion = undefined
    }
    if (consume === apply) {
      if (pending.size) {
        timer = setTimeout(frame, 16)
      }
      else {
        consume = undefined
      }
    }
  }

  /** 就绪仅等待恢复时已有的批次；持续输入不会让初始化一直挂起。 */
  function play(append: (params: AppendParams) => void) {
    if (consume || !pending.size) {
      return completion
    }
    consume = append
    completion ??= new Promise<void>((resolve) => {
      ready = resolve
      remaining = pending.size
    })
    frame()
    return completion
  }

  function clear() {
    pause()
    ready?.()
    ready = undefined
    completion = undefined
    pending.clear()
    tail = undefined
    used = 0
  }

  return {
    push,
    drain,
    play,
    pause,
    clear,
    get size() { return pending.size },
  }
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
