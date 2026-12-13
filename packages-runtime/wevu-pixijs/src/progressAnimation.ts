import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'
import { frameOwnerActive } from './animationClock'

/** 播放进度达到指定值时触发一次的事件。 */
export interface ProgressAnimationCue {
  /** 归一化进度，包含 0 和 1。 */
  readonly at: number
  readonly run: () => void
}

export interface ProgressAnimationOptions {
  /** 可选的单帧推进上限（秒）；不改变其他动画的帧步长。 */
  readonly maxStep?: number
  /** 按进度非递减排列；同一进度保持声明顺序。更新该帧后触发跨过的所有事件。 */
  readonly cues?: readonly ProgressAnimationCue[]
  /** 完成帧更新之后调用一次；取消或更新失败时不调用。 */
  readonly onComplete?: () => void
}

/** 用已有场景或小游戏时钟将进度推进到 1；返回取消函数。时长以秒计。 */
export function animateProgress(
  ticker: Pick<SpriteAnimationTicker2D, 'onFrame'>,
  duration: number,
  update: (progress: number) => void,
  { maxStep, cues, onComplete }: ProgressAnimationOptions = {},
): () => void {
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('Animation duration must be positive and finite')
  }
  if (maxStep !== undefined && (!Number.isFinite(maxStep) || maxStep <= 0)) {
    throw new RangeError('Animation maximum step must be positive and finite')
  }
  let previous = 0
  const events = cues?.length
    ? Array.from(cues, (cue) => {
        if (!cue || typeof cue.run !== 'function') {
          throw new TypeError('Animation cue requires a callback')
        }
        const { at, run } = cue
        if (!Number.isFinite(at) || at < previous || at > 1) {
          throw new RangeError('Animation cue progress must be ordered and within [0, 1]')
        }
        previous = at
        return { at, run }
      })
    : undefined
  let nextCue = 0

  let elapsed = 0
  let unsubscribe: (() => void) | undefined

  function isActive() {
    if (!unsubscribe) {
      return false
    }
    const checkOwner = frameOwnerActive in ticker ? ticker[frameOwnerActive] : undefined
    return typeof checkOwner !== 'function' || checkOwner()
  }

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
    if (!isActive()) {
      return false
    }
    if (!Number.isFinite(seconds) || seconds < 0) {
      return
    }
    elapsed = Math.min(duration, elapsed + (maxStep === undefined ? seconds : Math.min(maxStep, seconds)))
    const progress = elapsed / duration
    try {
      update(progress)
      if (events) {
        while (nextCue < events.length && events[nextCue]!.at <= progress && isActive()) {
          const { run } = events[nextCue++]!
          run()
        }
      }
    }
    catch (error) {
      cancel()
      throw error
    }
    if (!isActive()) {
      cancel()
      return false
    }
    if (elapsed === duration && cancel()) {
      onComplete?.()
      return false
    }
  })

  return cancel
}
