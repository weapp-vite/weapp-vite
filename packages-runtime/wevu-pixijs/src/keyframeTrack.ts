export interface NumberKeyframe {
  /** 在 0–1 之间的位置；同一轨道必须严格递增。 */
  readonly at: number
  readonly value: number
  /** 应用于到下一帧的区间。接收 0–1 的区间进度，可返回超调值。 */
  readonly ease?: (progress: number) => number
}

/** 同一时刻的多个数值，每个分量共用区间缓动。 */
export interface VectorKeyframe extends Pick<NumberKeyframe, 'at' | 'ease'> {
  readonly value: readonly number[]
}

function lerp(from: number, to: number, weight: number): number {
  const span = to - from
  if (Number.isFinite(span)) {
    return weight <= 0.5 ? from + span * weight : to - span * (1 - weight)
  }
  // 大小相反的端点可能使差值溢出，区间内仍可用加权和插值。
  return from * (1 - weight) + to * weight
}

function compileKeyframes<T extends Pick<NumberKeyframe, 'at' | 'ease'>>(
  keyframes: readonly T[],
  dimensions: number,
  write: (frame: T, samples: Float64Array, offset: number) => void,
) {
  const count = keyframes.length
  if (count === 0) {
    throw new RangeError('An animation track needs at least one keyframe')
  }
  const stride = dimensions + 1
  const samples = new Float64Array(count * stride)
  let easings: NumberKeyframe['ease'][] | undefined
  let previous = -1
  for (let i = 0; i < count; i++) {
    const frame = keyframes[i]!
    const { at, ease } = frame
    if (!Number.isFinite(at) || at < 0 || at > 1 || at <= previous) {
      throw new RangeError('Keyframes require strictly increasing positions in 0–1')
    }
    if (ease !== undefined) {
      if (typeof ease !== 'function') {
        throw new TypeError('Keyframe easing must be a function')
      }
      (easings ??= [])[i] = ease
    }
    const offset = i * stride
    samples[offset] = previous = at
    write(frame, samples, offset + 1)
  }

  const last = count - 1
  return {
    samples,
    locate(progress: number) {
      if (!Number.isFinite(progress)) {
        throw new RangeError('Keyframe progress must be finite')
      }
      if (progress <= samples[0]) {
        return 0
      }
      if (progress >= samples[last * stride]) {
        return last
      }
      let low = 0
      let high = last
      while (high - low > 1) {
        const middle = low + Math.floor((high - low) / 2)
        if (progress < samples[middle * stride]) {
          high = middle
        }
        else {
          low = middle
        }
      }
      return low
    },
    weight(index: number, progress: number) {
      const start = samples[index * stride]
      if (index === last || progress <= start) {
        return 0
      }
      const elapsed = (progress - start) / (samples[(index + 1) * stride] - start)
      const ease = easings?.[index]
      const weight = ease ? ease(elapsed) : elapsed
      if (!Number.isFinite(weight)) {
        throw new RangeError('Keyframe easing must produce a finite number')
      }
      return weight
    },
  }
}

function highPart(value: number): number {
  const split = (2 ** 27 + 1) * value
  return split - (split - value)
}

function interpolateLargeOvershoot(from: number, to: number, weight: number): number {
  const start = from / 4
  const end = to / 4
  let span = end - start
  const lostStart = end - span
  let spanError = (end - (span + lostStart)) + (lostStart - start)
  const product = span * weight
  const sum = start + product
  if (!Number.isFinite(sum)) {
    return sum
  }
  // 按 2 的幂互换量级，避免分离尾数时溢出，不改变两因子的积。
  const shift = 2 ** 28
  if (Math.abs(span) > 2 ** 996) {
    span /= shift
    spanError /= shift
    weight *= shift
  }
  else if (Math.abs(weight) > 2 ** 996) {
    span *= shift
    spanError *= shift
    weight /= shift
  }
  const highSpan = highPart(span)
  const highWeight = highPart(weight)
  const lowSpan = span - highSpan
  const lowWeight = weight - highWeight
  const productError = ((highSpan * highWeight - product) + highSpan * lowWeight + lowSpan * highWeight) + lowSpan * lowWeight
  const added = sum - start
  const sumError = (start - (sum - added)) + (product - added)
  // 保留乘积先舍入、再与起点抵消时丢掉的低位。
  return 4 * (sum + (sumError + productError + spanError * weight))
}

function interpolate(from: number, to: number, weight: number): number {
  if (weight === 0 || from === to) {
    return from
  }
  if (weight === 1) {
    return to
  }
  let value = lerp(from, to, weight)
  if (!Number.isFinite(value)) {
    value = interpolateLargeOvershoot(from, to, weight)
  }
  if (!Number.isFinite(value)) {
    throw new RangeError('Keyframe interpolation must produce a finite value')
  }
  return value
}

/** 建立可随机采样的数值轨，不绑定时钟、渲染器或目标对象。 */
export function createKeyframeTrack(keyframes: readonly NumberKeyframe[]): (progress: number) => number {
  const { samples, locate, weight } = compileKeyframes(keyframes, 1, ({ value }, values, offset) => {
    if (!Number.isFinite(value)) {
      throw new RangeError('Keyframes require finite values')
    }
    values[offset] = value
  })
  return (progress) => {
    const index = locate(progress)
    const offset = index * 2 + 1
    const t = weight(index, progress)
    const from = samples[offset]
    return t === 0 ? from : interpolate(from, samples[offset + 2], t)
  }
}

/** 建立可随机采样的向量轨，写入并返回调用方提供的同维数组。 */
export function createVectorKeyframeTrack(keyframes: readonly VectorKeyframe[]): <T extends number[]>(progress: number, out: T) => T {
  const first = keyframes[0]?.value
  if (!Array.isArray(first) || !first.length) {
    throw new RangeError('A vector track needs at least one nonempty vector')
  }
  const dimensions = first.length
  const stride = dimensions + 1
  const { samples, locate, weight } = compileKeyframes(keyframes, dimensions, ({ value }, values, offset) => {
    if (!Array.isArray(value) || value.length !== dimensions) {
      throw new RangeError('Keyframe vectors must have the same dimension')
    }
    for (let i = 0; i < dimensions; i++) {
      const component = value[i]
      if (typeof component !== 'number' || !Number.isFinite(component)) {
        throw new RangeError('Keyframe vectors require finite components')
      }
      values[offset + i] = component
    }
  })
  let scratch: Float64Array | undefined
  return (progress, out) => {
    if (!Array.isArray(out) || out.length !== dimensions) {
      throw new RangeError('Output array must match the keyframe dimension')
    }
    const index = locate(progress)
    const offset = index * stride + 1
    const t = weight(index, progress)
    if (t === 0 || t === 1) {
      const key = t === 0 ? offset : offset + stride
      for (let i = 0; i < dimensions; i++) {
        out[i] = samples[key + i]
      }
    }
    else if (t > 0 && t < 1) {
      for (let i = 0; i < dimensions; i++) {
        out[i] = interpolate(samples[offset + i], samples[offset + stride + i], t)
      }
    }
    else {
      // 超调分量可能溢出；确认整组可表示后再写出，且不与重入采样共享暂存区。
      const values = scratch ?? new Float64Array(dimensions)
      scratch = undefined
      try {
        for (let i = 0; i < dimensions; i++) {
          values[i] = interpolate(samples[offset + i], samples[offset + stride + i], t)
        }
        for (let i = 0; i < dimensions; i++) {
          out[i] = values[i]
        }
      }
      finally {
        scratch ??= values
      }
    }
    return out
  }
}
