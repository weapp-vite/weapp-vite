export interface NumberKeyframe {
  /** 在 0–1 之间的位置；同一轨道必须严格递增。 */
  readonly at: number
  readonly value: number
  /** 应用于到下一帧的区间。接收 0–1 的区间进度，可返回超调值。 */
  readonly ease?: (progress: number) => number
}

function lerp(from: number, to: number, weight: number): number {
  const span = to - from
  if (Number.isFinite(span)) {
    return weight <= 0.5 ? from + span * weight : to - span * (1 - weight)
  }
  // 大小相反的端点可能使差值溢出，区间内仍可用加权和插值。
  return from * (1 - weight) + to * weight
}

/** 建立可随机采样的数值轨，不绑定时钟、渲染器或目标对象。 */
export function createKeyframeTrack(keyframes: readonly NumberKeyframe[]): (progress: number) => number {
  const count = keyframes.length
  if (count === 0) {
    throw new RangeError('An animation track needs at least one keyframe')
  }
  const samples = new Float64Array(count * 2)
  let easings: NumberKeyframe['ease'][] | undefined
  let previous = -1
  for (let i = 0; i < count; i++) {
    const { at, value, ease } = keyframes[i]!
    if (!Number.isFinite(at) || at < 0 || at > 1 || at <= previous || !Number.isFinite(value)) {
      throw new RangeError('Keyframes require strictly increasing positions in 0–1 and finite values')
    }
    if (ease !== undefined) {
      if (typeof ease !== 'function') {
        throw new TypeError('Keyframe easing must be a function')
      }
      (easings ??= [])[i] = ease
    }
    const offset = i * 2
    samples[offset] = previous = at
    samples[offset + 1] = value
  }

  const last = count - 1
  return (progress) => {
    if (!Number.isFinite(progress)) {
      throw new RangeError('Keyframe progress must be finite')
    }
    if (progress <= samples[0]) {
      return samples[1]
    }
    if (progress >= samples[last * 2]) {
      return samples[last * 2 + 1]
    }

    let low = 0
    let high = last
    while (high - low > 1) {
      const middle = low + Math.floor((high - low) / 2)
      if (progress < samples[middle * 2]) {
        high = middle
      }
      else {
        low = middle
      }
    }
    const start = samples[low * 2]
    const from = samples[low * 2 + 1]
    const to = samples[high * 2 + 1]
    const ease = easings?.[low]
    if (progress === start || (from === to && !ease)) {
      return from
    }
    const elapsed = (progress - start) / (samples[high * 2] - start)
    const weight = ease ? ease(elapsed) : elapsed
    if (!Number.isFinite(weight)) {
      throw new RangeError('Keyframe easing must produce a finite number')
    }
    if (weight === 0 || from === to) {
      return from
    }
    if (weight === 1) {
      return to
    }
    let value = lerp(from, to, weight)
    if (!Number.isFinite(value)) {
      // 超调时乘积可能先溢出，再与端点抵消；先减半求值，只在这个慢路径重算。
      value = 2 * lerp(from / 2, to / 2, weight)
    }
    if (!Number.isFinite(value)) {
      throw new RangeError('Keyframe interpolation must produce a finite value')
    }
    return value
  }
}
