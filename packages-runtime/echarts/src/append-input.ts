import type { EChartsAppendStats, EChartsType } from './types'
import { getAppendLayout, isDataArray, validatePackedLines } from './appended'

type Batch = Parameters<EChartsType['appendData']>[0]
interface Layout { lines: boolean, stride: number }

export function createAppendStats(): EChartsAppendStats {
  return {
    received: 0,
    consumed: 0,
    dropped: 0,
    pending: 0,
    maxWaitMs: 0,
    partial: 0,
    receivedPoints: 0,
    consumedPoints: 0,
    failedPoints: 0,
    cancelledPoints: 0,
    pendingBytes: 0,
    currentWaitMs: 0,
  }
}

/** 无法识别的残行只计失败批次，不把坐标分量当成点。校验错误由实际写入路径报告。 */
export function appendPoints({ seriesIndex, data }: Batch, chart?: EChartsType | null, saved?: Layout) {
  if (!isDataArray(data) || !data.length) {
    return 0
  }
  const typed = ArrayBuffer.isView(data)
  if (!typed && typeof data[0] !== 'number') {
    return data.length
  }
  const layout = chart ? getAppendLayout(chart, seriesIndex) : saved
  if (layout?.lines) {
    try {
      return validatePackedLines(data as ArrayLike<number>)
    }
    catch (error) {
      if (error instanceof RangeError) {
        return 0
      }
      throw error
    }
  }
  const stride = typed ? layout?.stride : 1
  return stride && data.length % stride === 0 ? data.length / stride : 0
}

/** 复制和额度统计共用一次遍历。仅估算载荷，不把共享的对象头、引擎模型或外部缓冲算进来。 */
export function prepareAppendInput(data: Batch['data'], borrow: boolean, capacity = Infinity) {
  let size = 0
  let bytes = 0
  function reserve(count: number) {
    size += count
    if (size > capacity) {
      throw new RangeError('ECharts append buffer exceeds 100000 elements.')
    }
  }
  function visit(value: unknown): unknown {
    if (Array.isArray(value)) {
      reserve(value.length)
      if (!borrow) {
        return value.map(visit)
      }
      value.forEach(visit)
    }
    else if (ArrayBuffer.isView(value) && 'length' in value) {
      reserve(Number(value.length))
      bytes += value.byteLength
      if (!borrow) {
        const TypedArray = value.constructor as new (source: ArrayBufferView) => ArrayBufferView
        return new TypedArray(value)
      }
    }
    else if (value instanceof Date) {
      bytes += 8
      return borrow ? value : new Date(value.getTime())
    }
    else if (value && typeof value === 'object') {
      const keys = Object.keys(value)
      reserve(keys.length)
      const result: Record<string, unknown> | undefined = borrow ? undefined : { ...value }
      for (const key of keys) {
        const item = visit(result ? result[key] : Reflect.get(value, key))
        if (result) {
          result[key] = item
        }
      }
      return result ?? value
    }
    else {
      bytes += typeof value === 'string' ? value.length * 2 : 8
    }
    return value
  }
  const input = visit(data)
  return { data: input as Batch['data'], size, bytes }
}
