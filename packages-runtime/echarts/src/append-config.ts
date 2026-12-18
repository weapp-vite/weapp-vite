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
  function visit(item: unknown) {
    if (typeof item === 'number') {
      mix(0)
      scalar[0] = item
      mix(words[0])
      mix(words[1])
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
      mix(item.length)
      for (let i = 0; i < item.length; i++) {
        visit(item[i])
      }
    }
    else if (item instanceof Date) {
      mix(3)
      visit(item.getTime())
    }
    else if (item && typeof item === 'object') {
      mix(4)
      const keys = Object.keys(item).sort()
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

function sourceValue(key: SourceField, value: unknown) {
  if (value == null) {
    return undefined
  }
  if (key === 'datasetId' || key === 'fromDatasetId') {
    return String(value)
  }
  return typeof value === 'number' || typeof value === 'string' ? value : fingerprint(value)
}

function apply(current: Components, index: number, item: Record<string, unknown>, reactive: boolean) {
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
    const value = sourceValue(key, item[key])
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
function merge(current: Components, input: unknown, replace: boolean, reactive: boolean) {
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
    if (apply(current, index, item, reactive)) {
      mark(changed, index, current[index]!)
    }
  })
  return changed
}

/** 以实例下标为准，返回仅命中失效系列的谓词，供暂存队列在配置提交后筛除旧批次。 */
export function createAppendConfig() {
  const series: Components = []
  const datasets: Components = []

  function initialize(current: Components, input: unknown) {
    current.length = 0
    if (Array.isArray(input)) {
      input.forEach((item, index) => {
        if (item) {
          apply(current, index, item, true)
        }
      })
    }
    else if (input) {
      apply(current, 0, input as Record<string, unknown>, true)
    }
  }

  function reset(option?: EChartsOption) {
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
    const changed = base.series || replaceSeries ? merge(series, base.series, replaceSeries, reactive) : new Set<string | number>()
    if (base.dataset || replaceDataset) {
      const dirty = merge(datasets, base.dataset, replaceDataset, reactive)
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
