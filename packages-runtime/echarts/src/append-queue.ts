import type { EChartsType } from 'echarts'
import type { EChartsAppendStats, EChartsAppendWindow } from './types'
import { prepareAppendInput } from './append-input'
import { getAppendLayout, isDataArray, prepareAppendWindow, validatePackedLines } from './appended'

type Batch = Parameters<EChartsType['appendData']>[0]
type Apply = (batch: Batch) => void
interface Layout {
  stride: number
  packed: boolean
  separate: boolean
}
interface Part {
  data: Batch['data']
  time: number
  size: number
  bytes: number
  points: number
  written: number
  borrow: boolean
  blocks?: Batch['data'][]
}
interface Entry {
  seriesIndex: number
  parts: Part[]
  size: number
  index: number
  offset: number
  layout?: Layout
  sequence: number
}

const maxQueuedElements = 100000
export const sliceRows = 512

/** 按原始批次校验，禁止残缺的行与下一批拼成貌似合法的数据。 */
export function inspectAppendBatch(chart: EChartsType, batch: Batch, window?: EChartsAppendWindow): Layout {
  const { data } = batch
  const { lines, stride, typed } = getAppendLayout(chart, batch.seriesIndex)
  const packed = lines && typeof data[0] === 'number'
  if (!stride || data.length % stride || (!lines && typed !== ArrayBuffer.isView(data))) {
    throw new RangeError('Append data must contain complete rows in the series format.')
  }
  if (packed) {
    validatePackedLines(data)
  }
  const timed = window?.maxAgeMs !== undefined
  if (timed) {
    prepareAppendWindow(chart, batch, window)
  }
  return { stride, packed, separate: timed || lines }
}

function compatible(left: Batch['data'], right: Batch['data']) {
  if (!Array.isArray(left)) {
    return !Array.isArray(right) && left.constructor === right.constructor
  }
  // 数字开头的紧凑线路不能与普通坐标行拼接。跨上下文普通数组不比较构造函数。
  return Array.isArray(right) && typeof left[0] === typeof right[0] && Array.isArray(left[0]) === Array.isArray(right[0])
}

function combine(parts: Part[], from: number, to: number, length: number) {
  const first = parts[from]!.data
  if (to === from + 1) {
    return first
  }
  if (Array.isArray(first)) {
    const data: unknown[] = []
    for (let i = from; i < to; i++) {
      data.push(...parts[i]!.data)
    }
    return data
  }
  const TypedArray = first.constructor
  const data = new TypedArray(length)
  let offset = 0
  for (let i = from; i < to; i++) {
    const part = parts[i]!.data
    data.set(part, offset)
    offset += part.length
  }
  return data
}

/** 输入已经校验过整行和线路长度，不能在坐标对或线路中间切片。 */
function sliceEnd(data: Batch['data'], offset: number, layout: Layout, rows: number) {
  if (!layout.packed) {
    return Math.min(offset + rows * layout.stride, data.length)
  }
  let end = offset
  while (end < data.length) {
    const next = end + 1 + data[end] * 2
    if (end > offset && next - offset > rows * 2) {
      break
    }
    end = next
  }
  return end
}

// 独立分块后，已写入引擎的视图不会一直钉住整个 TypedArray 的底层缓冲。
function partition(part: Part, layout: Layout) {
  const { data } = part
  if (part.borrow || Array.isArray(data) || data.length <= sliceRows) {
    return
  }
  let start = 0
  const blocks: Batch['data'][] = []
  while (start < data.length) {
    const end = sliceEnd(data, start, layout, sliceRows)
    if (!start && end === data.length) {
      return
    }
    blocks.push(data.slice(start, end))
    start = end
  }
  part.blocks = blocks.reverse()
  part.data = part.blocks.pop()
}

/** 按原始批次保留边界。配置失效、异常及回放延迟按输入批次计，不按图表写入次数计。 */
export function createAppendQueue(options?: {
  stats: EChartsAppendStats
  inspect: (batch: Batch) => Layout
  onError: (error: unknown) => void
}) {
  const pending = new Set<Entry>()
  const stats = options?.stats
  let used = 0
  let sequence = 0
  let tail: Entry | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let consume: Apply | undefined
  let ready: (() => void) | undefined
  let completion: Promise<void> | undefined
  let boundary = 0
  let rows = sliceRows
  let draining = false
  let applying: Entry | undefined
  let cancelApplying = false

  function release(entry: Entry, next: number, outcome: 'consumed' | 'failedPoints' | 'cancelledPoints') {
    while (entry.index < next) {
      const part = entry.parts[entry.index]!
      entry.index++
      used -= part.size
      entry.size -= part.size
      if (stats) {
        stats.pending--
        stats.pendingBytes -= part.bytes
        stats.maxWaitMs = Math.max(stats.maxWaitMs, Date.now() - part.time)
        if (outcome === 'consumed') {
          stats.consumed++
          stats.consumedPoints += part.points - part.written
        }
        else {
          stats[outcome] += part.points - part.written
          stats[part.written ? 'partial' : 'dropped']++
        }
      }
      part.data = undefined
      part.blocks = undefined
    }
    entry.layout = undefined
    entry.offset = 0
    if (entry.index === entry.parts.length) {
      pending.delete(entry)
      if (entry === tail) {
        tail = undefined
      }
    }
  }

  function remove(entry: Entry) {
    if (applying === entry) {
      // 引擎回调可能同步 clear/dispose，已交给引擎的切片要等调用返回后再结算。
      cancelApplying = true
      return
    }
    release(entry, entry.parts.length, 'cancelledPoints')
  }

  function push({ seriesIndex, data }: Batch, limit: number, policy: 'continue' | 'latest' | 'merge' = 'continue', input?: { live?: boolean, borrow?: boolean, points: number }) {
    if (!Number.isSafeInteger(seriesIndex) || seriesIndex < 0) {
      throw new RangeError('Invalid append series index.')
    }
    if (!isDataArray(data)) {
      throw new TypeError('Buffered append data must be an array or TypedArray.')
    }
    if (!data.length) {
      return
    }
    let previous: Entry | undefined
    if (policy === 'latest') {
      for (const entry of pending) {
        if (entry.seriesIndex === seriesIndex) {
          previous = entry
        }
      }
    }
    const merge = policy === 'merge' && tail?.seriesIndex === seriesIndex && !tail.layout
      && compatible(tail.parts[tail.index]!.data, data)
    if (!Number.isSafeInteger(limit) || limit < 1 || (!previous && !merge && pending.size >= limit)) {
      throw new RangeError('ECharts append buffer limit reached or invalid.')
    }
    const borrow = input?.borrow ?? false
    const capacity = input?.live ? Infinity : maxQueuedElements - used + (previous?.size ?? 0)
    const payload = prepareAppendInput(data, borrow, capacity)
    const size = input?.live ? 0 : payload.size
    const part: Part = { data: payload.data, size, bytes: payload.bytes, time: Date.now(), points: input?.points ?? data.length, written: 0, borrow }
    if (previous) {
      remove(previous)
    }
    if (merge && tail) {
      tail.parts.push(part)
      tail.size += size
    }
    else {
      tail = { seriesIndex, parts: [part], size, index: 0, offset: 0, sequence: ++sequence }
      pending.add(tail)
    }
    used += size
    if (stats) {
      stats.pending++
      stats.pendingBytes += part.bytes
    }
  }

  function step(entry: Entry, append: Apply, budget: number) {
    const { parts, index, offset, seriesIndex } = entry
    const first = parts[index]!
    let next = index + 1
    try {
      if (!entry.layout) {
        entry.layout = options?.inspect({ seriesIndex, data: first.data }) ?? { stride: 1, packed: false, separate: false }
        if (Number.isFinite(budget)) {
          partition(first, entry.layout)
        }
      }
      const { layout } = entry
      const data = first.data
      const end = sliceEnd(data, offset, layout, budget)
      applying = entry
      if (offset || end < data.length) {
        append({ seriesIndex, data: Array.isArray(data) ? data.slice(offset, end) : data.subarray(offset, end) })
      }
      else {
        let length = data.length
        // 包含时间约束或紧凑线路时按原批次校验和提交，失败不牵连相邻输入。
        if (!first.blocks && !layout.separate && !layout.packed) {
          while (next < parts.length) {
            const part = parts[next]!.data
            if (part.length % layout.stride || length + part.length > budget * layout.stride) {
              break
            }
            length += part.length
            next++
          }
        }
        append({ seriesIndex, data: combine(parts, index, next, length) })
      }
      if (end < data.length || first.blocks?.length) {
        let points = (end - offset) / layout.stride
        if (layout.packed) {
          points = 0
          for (let i = offset; i < end; i += 1 + data[i] * 2) {
            points++
          }
        }
        if (!first.borrow && Array.isArray(data)) {
          data.fill(undefined, offset, end)
        }
        const bytes = Math.floor(first.bytes * points / (first.points - first.written))
        first.written += points
        first.bytes -= bytes
        if (stats) {
          stats.pendingBytes -= bytes
          stats.consumedPoints += points
        }
        if (end === data.length) {
          first.data = first.blocks!.pop()
          entry.offset = 0
        }
        else {
          entry.offset = end
        }
        return
      }
      release(entry, next, 'consumed')
    }
    catch (error) {
      if (!options) {
        throw error
      }
      if (pending.has(entry)) {
        release(entry, next, 'failedPoints')
      }
      options.onError(error)
    }
    finally {
      applying = undefined
      if (cancelApplying) {
        cancelApplying = false
        if (pending.has(entry)) {
          remove(entry)
        }
      }
    }
  }

  function drain(append: Apply, shouldYield?: () => boolean) {
    if (draining) {
      return
    }
    draining = true
    try {
      for (const entry of pending) {
        do {
          step(entry, append, shouldYield ? rows : Infinity)
          if (shouldYield?.()) {
            return
          }
        } while (pending.has(entry))
      }
    }
    finally {
      draining = false
    }
  }

  function pause() {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    consume = undefined
  }

  function settle() {
    const first = pending.values().next().value
    if (!first || first.sequence > boundary) {
      ready?.()
      ready = undefined
      completion = undefined
    }
    if (!first) {
      pause()
    }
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
    const elapsed = Date.now() - start
    if (elapsed > 6) {
      rows = Math.max(32, Math.floor(rows / 2))
    }
    else if (elapsed < 4) {
      rows = Math.min(sliceRows, rows * 2)
    }
    settle()
    if (consume === apply && pending.size) {
      timer = setTimeout(frame, 16)
    }
  }

  /** 就绪只等待恢复时已有的批次，持续输入不能无限推迟初始化。 */
  function play(append: Apply) {
    if (consume || !pending.size) {
      return completion
    }
    consume = append
    completion ??= new Promise<void>((resolve) => {
      ready = resolve
      boundary = sequence
    })
    frame()
    return completion
  }

  function clear(discard?: (index: number) => boolean) {
    for (const entry of pending) {
      if (!discard || discard(entry.seriesIndex)) {
        remove(entry)
      }
    }
    settle()
  }

  return {
    push,
    drain,
    play,
    pause,
    clear,
    get currentWaitMs() {
      const first = pending.values().next().value
      return first ? Math.max(0, Date.now() - first.parts[first.index]!.time) : 0
    },
    get size() { return pending.size },
  }
}
