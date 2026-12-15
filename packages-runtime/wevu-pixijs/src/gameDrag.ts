import type { MiniGameInputPhase } from './gameInput'

/** 用同一触点区分轻点与拖动，不绑定具体玩法。 */
export interface DragGestureOptions {
  /** 从按下位置算起的拖动距离，单位为逻辑像素，默认 8。 */
  threshold?: number
  /** 第一次报告从按下位置算起的完整位移，随后报告每次移动量。 */
  onDrag: (deltaX: number, deltaY: number, pointerId: number) => void
  /** 未达到拖动阈值且正常抬起时报告抬起坐标。取消不触发。 */
  onTap?: (x: number, y: number, pointerId: number) => void
}

/** 返回与小游戏 input 兼容的处理函数；不监听宿主、不调度帧，只跟踪首个触点。 */
export function createDragGesture({ threshold = 8, onDrag, onTap }: DragGestureOptions): (kind: MiniGameInputPhase, x: number, y: number, pointerId: number) => void {
  if (!Number.isFinite(threshold) || threshold < 0) {
    throw new RangeError('Drag threshold must be a finite nonnegative number')
  }
  let pointer: number | undefined
  let lastX = 0
  let lastY = 0
  let dragging = false

  return (kind, x, y, id) => {
    if (kind === 'start') {
      if (pointer === undefined) {
        pointer = id
        lastX = x
        lastY = y
        dragging = false
      }
      return
    }
    if (id !== pointer) {
      return
    }
    if (kind === 'cancel') {
      pointer = undefined
      return
    }
    if (kind === 'end') {
      pointer = undefined
    }
    // 达到阈值前，lastX/lastY 保留按下位置，避免慢拖被误判成轻点。
    const dx = x - lastX
    const dy = y - lastY
    const moved = dx !== 0 || dy !== 0
    dragging ||= moved && Math.hypot(dx, dy) >= threshold
    if (dragging) {
      lastX = x
      lastY = y
      if (moved) {
        onDrag(dx, dy, id)
      }
    }
    else if (kind === 'end') {
      onTap?.(x, y, id)
    }
  }
}
