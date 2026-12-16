import type { MiniGameInputPhase, MiniGameTouchDetails, MiniGameTouchFrame } from './gameInput'
import { canConfirmRelease } from './gameInput'

export interface FlickGestureOptions {
  /** 最小直线位移，单位为逻辑像素；默认 36。 */
  threshold?: number
  /** 最长触摸时间，单位为毫秒；默认 250。 */
  maxDurationMs?: number
  /** 只在快速划动结束时报告从起点到终点的净位移，不吸附到坐标轴。 */
  onFlick: (dx: number, dy: number, pointerId: number) => void
}

export interface FlickGesture {
  (kind: MiniGameInputPhase, x: number, y: number, pointerId: number, source?: MiniGameTouchDetails | MiniGameTouchFrame): void
  reset: () => void
}

/** 跟踪首指；优先用同一手势的两个宿主时间戳，缺失时使用本地经过时间。 */
export function createFlickGesture({ threshold = 36, maxDurationMs = 250, onFlick }: FlickGestureOptions): FlickGesture {
  if (!Number.isFinite(threshold) || threshold <= 0 || !Number.isFinite(maxDurationMs) || maxDurationMs <= 0) {
    throw new RangeError('Flick distance and duration must be finite positive numbers')
  }
  let pointer: number | undefined
  let fromX = 0
  let fromY = 0
  let startTime: number | undefined
  let wallTime = 0
  const input: FlickGesture = (kind, x, y, id, source) => {
    if (kind === 'start') {
      if (pointer === undefined && Number.isFinite(id) && Number.isFinite(x) && Number.isFinite(y)) {
        pointer = id
        fromX = x
        fromY = y
        startTime = source?.timeStamp
        wallTime = Date.now()
      }
      return
    }
    if (pointer !== id || kind === 'move') {
      return
    }
    pointer = undefined
    if (kind !== 'end' || !canConfirmRelease(id, source)) {
      return
    }
    const elapsed = startTime !== undefined && source?.timeStamp !== undefined ? source.timeStamp - startTime : Date.now() - wallTime
    const dx = x - fromX
    const dy = y - fromY
    if (elapsed >= 0 && elapsed <= maxDurationMs && Number.isFinite(dx) && Number.isFinite(dy) && Math.hypot(dx, dy) >= threshold) {
      onFlick(dx, dy, id)
    }
  }
  input.reset = () => {
    pointer = undefined
  }
  return input
}
