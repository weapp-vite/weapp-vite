import type { ZRenderInstance } from '../types'

export interface EChartsStreamWindow {
  readonly size: number
  readonly time: number
  readonly value: number
  readonly previousValue: number | undefined
  /** 按时间顺序访问。指定像素列数后保留首尾和每列的极值。 */
  forEach: (visit: (time: number, value: number) => void, columns?: number) => void
}

/** 固定容量的时间窗。写入不触发视图更新，同帧采样由已有的 ZRender 时钟合并。 */
export function createEChartsStream(
  zr: ZRenderInstance,
  options: { capacity: number, windowMs: number, onFrame: (window: EChartsStreamWindow) => void },
) {
  const { capacity, windowMs, onFrame } = options
  if (!Number.isSafeInteger(capacity) || capacity < 1 || !Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError('Stream capacity must be a positive integer and windowMs must be positive and finite.')
  }
  const times = new Float64Array(capacity)
  const values = new Float64Array(capacity)
  let head = 0
  let size = 0
  let last = 0
  let pending = false
  let disposed = false

  function forEach(visit: (time: number, value: number) => void, columns = Infinity) {
    if (!size) {
      return
    }
    columns = Math.floor(columns)
    if (!(columns > 0)) {
      throw new RangeError('Stream columns must be positive.')
    }
    const end = head + size
    if (size <= columns * 2) {
      for (let i = head; i < end; i++) {
        const pos = i < capacity ? i : i - capacity
        visit(times[pos], values[pos])
      }
      return
    }
    // 用时间分桶而非下标，避免不均匀采样改变波形。首尾单列，极值按出现先后输出。
    visit(times[head], values[head])
    const start = times[last] - windowMs
    const scale = columns / windowMs
    let i = head + 1
    while (i < end - 1) {
      let low = i
      let high = i
      const pos = i < capacity ? i : i - capacity
      let min = values[pos]
      let max = min
      const column = Math.floor((times[pos] - start) * scale)
      i++
      while (i < end - 1) {
        const next = i < capacity ? i : i - capacity
        if (Math.floor((times[next] - start) * scale) !== column) {
          break
        }
        const value = values[next]
        if (value < min) {
          low = i
          min = value
        }
        if (value > max) {
          high = i
          max = value
        }
        i++
      }
      if (low < high) {
        visit(times[low % capacity], min)
      }
      visit(times[high % capacity], max)
      if (low > high) {
        visit(times[low % capacity], min)
      }
    }
    visit(times[last], values[last])
  }

  const view: EChartsStreamWindow = {
    get size() { return size },
    get time() { return times[last] },
    get value() { return values[last] },
    get previousValue() { return size > 1 ? values[last ? last - 1 : capacity - 1] : undefined },
    forEach,
  }

  function flush() {
    if (pending) {
      pending = false
      onFrame(view)
    }
  }

  function push(time: number, value: number) {
    if (disposed || !Number.isFinite(time) || !Number.isFinite(value) || (size && time <= times[last])) {
      return false
    }
    const cutoff = time - windowMs
    while (size && (size === capacity || times[head] < cutoff)) {
      head = (head + 1) % capacity
      size--
    }
    last = (head + size) % capacity
    times[last] = time
    values[last] = value
    size++
    if (!pending) {
      pending = true
      zr.wakeUp()
    }
    return true
  }

  function clear() {
    head = 0
    size = 0
    pending = false
  }

  function dispose() {
    if (!disposed) {
      disposed = true
      clear()
      zr.animation?.off('frame', flush)
    }
  }

  zr.animation.on('frame', flush)
  return { push, flush, clear, dispose }
}
