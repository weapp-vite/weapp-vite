import type { MiniGameInputPhase } from './gameInput'

export type SwipeDirection = 'left' | 'right' | 'up' | 'down'

export interface SwipeGestureOptions {
  /** 主轴上的最小净位移，单位为画布逻辑像素，默认 24。 */
  threshold?: number
  /** 同一触点正常抬起且达到阈值时调用一次。 */
  onSwipe: (direction: SwipeDirection, pointerId: number) => void
}

export interface SwipeGesture {
  (kind: MiniGameInputPhase, x: number, y: number, pointerId: number): void
  /** 玩法主动换关或重置状态时，丢弃未结束的触点。 */
  reset: () => void
}

/** 只跟踪首指，用按下到抬起的净位移判定方向；取消不触发。 */
export function createSwipeGesture({ threshold = 24, onSwipe }: SwipeGestureOptions): SwipeGesture {
  if (!Number.isFinite(threshold) || threshold <= 0) {
    throw new RangeError('Swipe threshold must be a finite positive number')
  }

  let pointer: number | undefined
  let startX = 0
  let startY = 0

  const input: SwipeGesture = (kind, x, y, id) => {
    if (kind === 'start') {
      if (pointer === undefined && Number.isFinite(id) && Number.isFinite(x) && Number.isFinite(y)) {
        pointer = id
        startX = x
        startY = y
      }
      return
    }
    if (id !== pointer || kind === 'move') {
      return
    }
    pointer = undefined
    if (kind !== 'end') {
      return
    }

    const dx = x - startX
    const dy = y - startY
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      return
    }
    const horizontal = Math.abs(dx)
    const vertical = Math.abs(dy)
    if (horizontal >= vertical) {
      if (horizontal >= threshold) {
        onSwipe(dx < 0 ? 'left' : 'right', id)
      }
    }
    else if (vertical >= threshold) {
      onSwipe(dy < 0 ? 'up' : 'down', id)
    }
  }
  input.reset = () => {
    pointer = undefined
  }
  return input
}
