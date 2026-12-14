function coordinate(t: number, first: number, second: number, inverse = 1 - t): number {
  const pair = 3 * inverse * t
  return pair * inverse * first + pair * t * second + t * t * t
}

function scaledCoordinate(scaledT: number, scale: number, first: number, second: number): number {
  const t = scaledT / scale
  const inverse = 1 - t
  const pair = 3 * inverse * scaledT
  return pair * inverse * first + pair * t * second + scaledT * t * t
}

function upperBound(progress: number, first: number, second: number, scale: number): number {
  // X 的三项均非负。用每项单独反推上界，极小进度也不用在整个 0–1 上二分。
  const limit = Math.cbrt(progress)
  const inverse = 1 - limit
  const linear = first > 0 ? (progress * scale) / (3 * inverse * inverse * first) : Infinity
  const quadratic = second > 0 ? (Math.sqrt(progress) * scale) / Math.sqrt(3 * inverse * second) : Infinity
  return Math.min(limit * scale, linear, quadratic)
}

function solveTime(progress: number, first: number, second: number, scale = 1): number {
  const complement = 1 - first
  if (progress === 0.5 && complement === second) {
    return 0.5
  }
  const sum = complement + second
  const slope = 0.75 * sum
  const quadratic = 1.5 * (complement - second)
  const cubic = 4 - 3 * sum
  const midError = (0.5 - progress) - 0.25 * quadratic
  let low = 0
  let high = upperBound(progress, first, second, scale)
  const scaledProgress = progress * scale
  for (let step = 0; step < 40; step++) {
    const t = (low + high) / 2
    let error: number
    if (scale !== 1) {
      // 先放大量纲再相减，避免次正规数的坐标提前舍入到目标时间。
      error = scaledCoordinate(t, scale, first, second) - scaledProgress
    }
    else if (t >= 0.25) {
      // 在中点附近直接求残差，避免舍入掩盖平坦曲线两侧的差异。
      const offset = t - 0.5
      error = midError + offset * (slope + offset * (quadratic + offset * cubic))
    }
    else {
      error = coordinate(t, first, second) - progress
    }
    if (error === 0) {
      return t
    }
    if (error < 0) {
      low = t
    }
    else {
      high = t
    }
  }
  return (low + high) / 2
}

/** 用 CSS cubic-bezier 的控制点创建缓动；有限进度钳到 0–1，保留曲线的超调。 */
export function createCubicBezierEasing(x1: number, y1: number, x2: number, y2: number): (progress: number) => number {
  if (!Number.isFinite(x1) || !Number.isFinite(x2) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
    throw new RangeError('Cubic Bézier X controls must be finite and within [0, 1]')
  }
  if (!Number.isFinite(y1) || !Number.isFinite(y2)) {
    throw new RangeError('Cubic Bézier Y controls must be finite')
  }

  const straight = x1 === y1 && x2 === y2
  const linearTime = x1 === 1 / 3 && x2 === 2 / 3
  return (progress) => {
    if (!Number.isFinite(progress)) {
      throw new RangeError('Cubic Bézier progress must be finite')
    }
    if (progress <= 0) {
      return 0
    }
    if (progress >= 1) {
      return 1
    }
    if (straight) {
      return progress
    }
    if (linearTime) {
      return coordinate(progress, y1, y2)
    }

    if (progress < 2 ** -1022) {
      const scale = 2 ** 54
      return scaledCoordinate(solveTime(progress, x1, x2, scale), scale, y1, y2) / scale
    }
    if (progress <= 0.5) {
      return coordinate(solveTime(progress, x1, x2), y1, y2)
    }
    const inverse = solveTime(1 - progress, 1 - x2, 1 - x1)
    return coordinate(1 - inverse, y1, y2, inverse)
  }
}
