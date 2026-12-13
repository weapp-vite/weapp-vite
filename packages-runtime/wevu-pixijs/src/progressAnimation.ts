import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'

export interface ProgressAnimationOptions {
  /** 可选的单帧推进上限（秒）；不改变其他动画的帧步长。 */
  readonly maxStep?: number
  /** 完成帧更新之后调用一次；取消或更新失败时不调用。 */
  readonly onComplete?: () => void
}

/** 用已有场景或小游戏时钟将进度推进到 1；返回取消函数。时长以秒计。 */
export function animateProgress(
  ticker: Pick<SpriteAnimationTicker2D, 'onFrame'>,
  duration: number,
  update: (progress: number) => void,
  { maxStep, onComplete }: ProgressAnimationOptions = {},
): () => void {
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('Animation duration must be positive and finite')
  }
  if (maxStep !== undefined && (!Number.isFinite(maxStep) || maxStep <= 0)) {
    throw new RangeError('Animation maximum step must be positive and finite')
  }

  let elapsed = 0
  let unsubscribe: (() => void) | undefined

  function cancel() {
    const stop = unsubscribe
    if (!stop) {
      return false
    }
    unsubscribe = undefined
    stop()
    return true
  }

  unsubscribe = ticker.onFrame((seconds) => {
    if (!unsubscribe) {
      return false
    }
    if (!Number.isFinite(seconds) || seconds < 0) {
      return
    }
    elapsed = Math.min(duration, elapsed + (maxStep === undefined ? seconds : Math.min(maxStep, seconds)))
    try {
      update(elapsed / duration)
    }
    catch (error) {
      cancel()
      throw error
    }
    if (elapsed === duration && cancel()) {
      onComplete?.()
    }
    if (!unsubscribe) {
      return false
    }
  })

  return cancel
}
