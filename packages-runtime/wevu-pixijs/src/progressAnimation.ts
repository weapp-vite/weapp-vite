import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'
import { frameOwnerActive } from './animationClock'

/** 播放进度达到指定值时触发一次的事件。 */
export interface ProgressAnimationCue {
  /** 归一化进度，包含 0 和 1。 */
  readonly at: number
  readonly run: () => void
}

export interface ProgressAnimationOptions {
  /** 从 [0, 1] 内的原始进度开始；大于 0 时不重发达到或经过的提示点。 */
  readonly startAt?: number
  /** 可选的单帧推进上限（秒）；不改变其他动画的帧步长。 */
  readonly maxStep?: number
  /** 只变换更新回调的进度。保留 0 和 1；提示点与完成仍按原始时间推进。 */
  readonly ease?: (progress: number) => number
  /** 按进度非递减排列；同一进度保持声明顺序。更新该帧后触发跨过的所有事件。 */
  readonly cues?: readonly ProgressAnimationCue[]
  /** 完成帧更新之后调用一次；取消或更新失败时不调用。 */
  readonly onComplete?: () => void
  /** 回调失败并取消订阅后通知；原异常仍会抛给宿主。 */
  readonly onError?: (error: unknown) => void
}

export interface ProgressLoopOptions extends Pick<ProgressAnimationOptions, 'maxStep' | 'onError'> {
  /** 从 0–1 的相位开始；1 等同于下一圈的 0。 */
  readonly startAt?: number
}

type ProgressTicker = Pick<SpriteAnimationTicker2D, 'onFrame'>

function validateTiming(duration: number, maxStep?: number) {
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('Animation duration must be positive and finite')
  }
  if (maxStep !== undefined && (!Number.isFinite(maxStep) || maxStep <= 0)) {
    throw new RangeError('Animation maximum step must be positive and finite')
  }
}

function validateStartAt(startAt: number) {
  if (!Number.isFinite(startAt) || startAt < 0 || startAt > 1) {
    throw new RangeError('Animation starting progress must be finite and within [0, 1]')
  }
}

function subscribeProgress(
  ticker: ProgressTicker,
  maxStep: number | undefined,
  advance: (seconds: number, isActive: () => boolean, cancel: () => boolean) => void,
  onError?: (error: unknown) => void,
): () => void {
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
      cancel()
      return false
    }
    if (!Number.isFinite(seconds) || seconds < 0) {
      return
    }
    try {
      advance(maxStep === undefined ? seconds : Math.min(maxStep, seconds), isActive, cancel)
    }
    catch (error) {
      let failures: unknown[] | undefined
      try {
        cancel()
      }
      catch (cleanupError) {
        failures = [error, cleanupError]
      }
      try {
        onError?.(error)
      }
      catch (reportError) {
        (failures ??= [error]).push(reportError)
      }
      throw failures ? new AggregateError(failures, 'Failed to retire progress animation') : error
    }
    if (!isActive()) {
      cancel()
      return false
    }
  })
  return cancel
}

function reachesEnd(elapsed: number, duration: number, startAt: number) {
  // 仅在归一化进度可能已到 1 时比较实际时长。先按二进制缩放，保留次正规数的有效位。
  const scale = 2 ** Math.min(1023, Math.floor(Math.log2(duration)))
  const total = duration / scale
  const used = elapsed / scale
  const left = total - used
  const skipped = total * startAt
  if (skipped !== left) {
    return skipped > left
  }

  // 两个舍入结果相等时比较残差，避免尚差不足一 ULP 就完成。
  const virtual = total - left
  const leftError = (total - (left + virtual)) + (virtual - used)
  const split = 2 ** 27 + 1
  const splitTotal = split * total
  const splitStart = split * startAt
  const highTotal = splitTotal - (splitTotal - total)
  const highStart = splitStart - (splitStart - startAt)
  const lowTotal = total - highTotal
  const lowStart = startAt - highStart
  const productError = lowTotal * lowStart
    - (((skipped - highTotal * highStart) - lowTotal * highStart) - highTotal * lowStart)
  return productError >= leftError
}

/** 用已有场景或小游戏时钟将进度推进到 1；返回取消函数。时长以秒计。 */
export function animateProgress(
  ticker: ProgressTicker,
  duration: number,
  update: (progress: number) => void,
  { startAt = 0, maxStep, ease, cues, onComplete, onError }: ProgressAnimationOptions = {},
): () => void {
  validateTiming(duration, maxStep)
  validateStartAt(startAt)
  if (ease !== undefined && typeof ease !== 'function') {
    throw new TypeError('Animation easing must be a function')
  }
  let nextCue = 0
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
        if (startAt > 0 && at <= startAt) {
          nextCue++
        }
        return { at, run }
      })
    : undefined

  let elapsed = 0
  return subscribeProgress(ticker, maxStep, (seconds, isActive, cancel) => {
    elapsed = Math.min(duration, elapsed + seconds)
    const sample = startAt + elapsed / duration
    const complete = elapsed === duration || (sample >= 1 && reachesEnd(elapsed, duration, startAt))
    const progress = complete ? 1 : Math.min(1 - Number.EPSILON / 2, sample)
    if (ease && progress > 0 && progress < 1) {
      const sampled = ease(progress)
      if (!isActive()) {
        return
      }
      if (!Number.isFinite(sampled)) {
        throw new RangeError('Animation easing must produce a finite number')
      }
      update(sampled)
    }
    else {
      update(progress)
    }
    if (events) {
      while (nextCue < events.length && events[nextCue]!.at <= progress && isActive()) {
        const { run } = events[nextCue++]!
        run()
      }
    }
    if (complete && isActive() && cancel()) {
      onComplete?.()
    }
  }, onError)
}

/** 每帧采样一次 0–1（不含 1）的循环相位；周期以秒计，返回取消函数。 */
export function loopProgress(
  ticker: ProgressTicker,
  period: number,
  update: (progress: number) => void,
  { startAt = 0, maxStep, onError }: ProgressLoopOptions = {},
): () => void {
  validateTiming(period, maxStep)
  validateStartAt(startAt)
  const offset = startAt === 1 ? 0 : startAt
  let elapsed = 0
  return subscribeProgress(ticker, maxStep, (seconds) => {
    // 先用秒数对周期取余，再累加；避免每帧归一化的误差和大步长相加溢出。
    const step = seconds % period
    const remaining = period - elapsed
    elapsed = step >= remaining ? step - remaining : elapsed + step
    // 起始相位保持归一化，极短周期也不会把它舍入成 0。
    update((elapsed / period + offset) % 1)
  }, onError)
}
