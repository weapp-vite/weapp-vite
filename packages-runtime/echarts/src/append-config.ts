import type { EChartsOption, SetOptionOpts } from 'echarts'

const sourceFields = [
  'type',
  'data',
  'dimensions',
  'encode',
  'seriesLayoutBy',
  'datasetId',
  'datasetIndex',
  'source',
  'sourceHeader',
  'transform',
  'fromDatasetId',
  'fromDatasetIndex',
  'fromTransformResult',
] as const

type SourceField = typeof sourceFields[number]
type Source = Partial<Record<SourceField, string | number>> & { id?: string, name?: string }
type Components = (Source | undefined)[]
type SourceCache = WeakMap<object, string>

// 深度监听时新旧配置可能指向同一数组，跨组件传值则可能每次都重新分配。
// 按内容记录两个滚动指纹，不序列化大数组，也不持有调用者的数据或旧图表。
const scalar = new Float64Array(1)
const words = new Uint32Array(scalar.buffer)

function isTypedArray(value: unknown): value is ArrayBufferView & ArrayLike<unknown> {
  return ArrayBuffer.isView(value) && 'length' in value
}

function fingerprint(value: unknown) {
  let a = 0x811C9DC5
  let b = 0x9E3779B9
  function mix(word: number) {
    a = Math.imul(a ^ word, 0x01000193)
    b = Math.imul(b ^ ((word >>> 16) | (word << 16)), 0x85EBCA6B)
  }
  function mixNumber(n: number) {
    mix(0)
    scalar[0] = n
    mix(words[0])
    mix(words[1])
  }
  function visit(item: unknown) {
    if (typeof item === 'number') {
      mixNumber(item)
    }
    else if (typeof item === 'string') {
      mix(1)
      mix(item.length)
      for (let i = 0; i < item.length; i++) {
        mix(item.charCodeAt(i))
      }
    }
    else if (Array.isArray(item) || isTypedArray(item)) {
      if (Array.isArray(item)) {
        mix(2)
      }
      else {
        mix(6)
        visit(item.constructor.name)
      }
      const length = item.length
      mix(length)
      for (let i = 0; i < length; i++) {
        const child = item[i]
        if (typeof child === 'number') {
          mixNumber(child)
        }
        else {
          visit(child)
        }
      }
    }
    else if (item instanceof Date) {
      mix(3)
      visit(item.getTime())
    }
    else if (item && typeof item === 'object') {
      mix(4)
      const keys = Object.keys(item)
      // 同构数据点的键往往已有序；只有遇到逆序时才需要排序以比较等值副本。
      for (let i = 1; i < keys.length; i++) {
        if (keys[i] < keys[i - 1]) {
          keys.sort()
          break
        }
      }
      mix(keys.length)
      for (const key of keys) {
        visit(key)
        visit(Reflect.get(item, key))
      }
    }
    else {
      mix(5)
      visit(String(item))
    }
  }
  visit(value)
  return `${a}:${b}`
}

function sourceValue(key: SourceField, value: unknown, cache?: SourceCache) {
  if (value == null) {
    return undefined
  }
  if (key === 'datasetId' || key === 'fromDatasetId') {
    return String(value)
  }
  if (cache && (key === 'data' || key === 'source') && typeof value === 'object') {
    let hash = cache.get(value)
    if (hash === undefined) {
      hash = fingerprint(value)
      cache.set(value, hash)
    }
    return hash
  }
  return typeof value === 'number' || typeof value === 'string' ? value : fingerprint(value)
}

function apply(current: Components, index: number, item: Record<string, unknown>, reactive: boolean, cache?: SourceCache) {
  const previous = current[index]
  const source: Source = previous && (item.type == null || previous.type === item.type)
    ? previous
    : { id: previous?.id, name: previous?.name }
  if (item.id != null) {
    source.id = String(item.id)
  }
  if (item.name != null) {
    source.name = String(item.name)
  }
  let changed = source !== previous
  for (const key of sourceFields) {
    if (!(key in item)) {
      continue
    }
    const value = sourceValue(key, item[key], cache)
    // 命令式 setOption 显式写入数据（包括清空）即重置；声明式监听还会重复传入原始数据。
    if (source[key] !== value || (!reactive && (key === 'data' || key === 'source'))) {
      changed = true
      source[key] = value
    }
  }
  current[index] = source
  return changed
}

function mark(changed: Set<string | number>, index: number, source: Source) {
  changed.add(index)
  if (source.id != null) {
    changed.add(source.id)
  }
}

/** ECharts 先匹配 id，再匹配名称，最后填充剩余位置；replaceMerge 只复用 id 相同的模型。 */
function merge(current: Components, input: unknown, replace: boolean, reactive: boolean, cache?: SourceCache) {
  const changed = new Set<string | number>()
  const items = (Array.isArray(input) ? input : input ? [input] : []) as Record<string, unknown>[]
  const ids = new Map<string, number>()
  current.forEach((item, index) => {
    if (item?.id != null) {
      ids.set(item.id, index)
    }
  })
  const targets = items.map(item => item?.id == null ? undefined : ids.get(String(item.id)))
  const used = new Set(targets)
  if (replace) {
    current.forEach((item, index) => {
      if (item && !used.has(index)) {
        mark(changed, index, item)
        current[index] = undefined
      }
    })
  }
  else {
    items.forEach((item, i) => {
      if (item?.id == null && item?.name != null) {
        const name = String(item.name)
        const index = current.findIndex((entry, j) => entry?.name === name && !used.has(j))
        if (index >= 0) {
          targets[i] = index
          used.add(index)
        }
      }
    })
  }
  let next = 0
  let hole = 0
  items.forEach((item, i) => {
    if (!item) {
      return
    }
    let index = targets[i]
    if (index == null) {
      if (item.id != null) {
        while (current[hole]) {
          hole++
        }
        index = hole++
      }
      else {
        while (used.has(next)) {
          next++
        }
        index = next++
      }
      used.add(index)
    }
    if (apply(current, index, item, reactive, cache)) {
      mark(changed, index, current[index]!)
    }
  })
  return changed
}

/**
 * 以实例下标为准，返回仅命中失效系列的谓词，供暂存队列在配置提交后筛除旧批次。
 * 仅在调用方保证 series.data 和 dataset.source 的全部内容不可变时，才可跨批次复用指纹。
 * reset(option) 重建基线，reset() 同时丢弃当前实例的弱引用缓存。
 */
export function createAppendConfig(immutableSources = false) {
  let cache = immutableSources ? new WeakMap<object, string>() : undefined
  const series: Components = []
  const datasets: Components = []

  function initialize(current: Components, input: unknown) {
    current.length = 0
    if (Array.isArray(input)) {
      input.forEach((item, index) => {
        if (item) {
          apply(current, index, item, true, cache)
        }
      })
    }
    else if (input) {
      apply(current, 0, input as Record<string, unknown>, true, cache)
    }
  }

  function reset(option?: EChartsOption) {
    if (!option && cache) {
      cache = new WeakMap()
    }
    const base = option?.baseOption ?? option
    initialize(series, base?.series)
    initialize(datasets, base?.dataset)
  }

  function update(option: EChartsOption, options?: boolean | SetOptionOpts, reactive = false) {
    if (options === true || (options && options.notMerge)) {
      reset(option)
      return () => true
    }
    const replace = options && options.replaceMerge
    const replaceSeries = Array.isArray(replace) ? replace.includes('series') : replace === 'series'
    const replaceDataset = Array.isArray(replace) ? replace.includes('dataset') : replace === 'dataset'
    const base = option.baseOption ?? option
    if (!base.series && !base.dataset && !replaceSeries && !replaceDataset) {
      return () => false
    }
    const changed = base.series || replaceSeries ? merge(series, base.series, replaceSeries, reactive, cache) : new Set<string | number>()
    if (base.dataset || replaceDataset) {
      const dirty = merge(datasets, base.dataset, replaceDataset, reactive, cache)
      // 变换数据集可以跨下标引用；沿依赖传播，直至没有新增的失效源。
      let size = 0
      while (size !== dirty.size) {
        size = dirty.size
        datasets.forEach((dataset, index) => {
          if (dataset && (dataset.transform != null || dataset.fromTransformResult != null)
            && dirty.has(dataset.fromDatasetId ?? dataset.fromDatasetIndex ?? 0)) {
            mark(dirty, index, dataset)
          }
        })
      }
      series.forEach((item, index) => {
        if (item && item.data == null && dirty.has(item.datasetId ?? item.datasetIndex ?? 0)) {
          changed.add(index)
        }
      })
    }
    return (seriesIndex: number) => changed.has(seriesIndex)
  }

  return { reset, update }
}
