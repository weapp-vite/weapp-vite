export interface FixedStepOptions {
  /** 每次更新的秒数，默认 1 / 60。 */
  step?: number
  /** 一次 advance 最多执行的更新次数，默认 5。 */
  maxSteps?: number
}

export interface FixedStep {
  /** 累计传入的秒数并执行更新，返回 [0, 1) 的余量比例，可用于绘制插值。 */
  advance: (seconds: number) => number
  /** 清空余量；在更新过程中调用也会停止本次剩下的更新。 */
  reset: () => void
}

/** 将实测帧时间切成固定步长。不注册帧回调、不绘制，也不读取宿主时钟。 */
export function createFixedStep(update: (seconds: number) => void, { step = 1 / 60, maxSteps = 5 }: FixedStepOptions = {}): FixedStep {
  if (!Number.isFinite(step) || step <= 0) {
    throw new RangeError('Fixed step must be a finite positive number')
  }
  if (!Number.isSafeInteger(maxSteps) || maxSteps <= 0) {
    throw new RangeError('Fixed step maxSteps must be a positive safe integer')
  }
  let carry = 0
  let pending = 0
  let advancing = false

  return {
    advance(seconds) {
      if (advancing) {
        throw new Error('Cannot advance a fixed step from its update callback')
      }
      if (!Number.isFinite(seconds) || seconds <= 0) {
        return carry / step
      }
      // 先分离整步：大时间差被限流时，不应该吃掉上一帧的余量。
      const remainder = seconds % step
      let whole = Math.round((seconds - remainder) / step)
      const combined = carry + remainder
      if (combined >= step) {
        carry = Number.isFinite(combined) ? combined - step : carry - (step - remainder)
        whole++
      }
      else {
        carry = combined
      }
      if (whole === 0) {
        return carry / step
      }
      pending = Math.min(whole, maxSteps)
      advancing = true
      try {
        while (pending > 0) {
          pending--
          update(step)
        }
      }
      finally {
        pending = 0
        advancing = false
      }
      return carry / step
    },
    reset() {
      carry = 0
      pending = 0
    },
  }
}
