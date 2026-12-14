export type StepsPosition = 'jump-start' | 'jump-end' | 'jump-none' | 'jump-both' | 'start' | 'end'

/** 创建 CSS steps 风格的阶梯缓动；先将有限进度钳在 0–1，再按跳变位置采样。 */
export function createStepsEasing(steps: number, position: StepsPosition = 'jump-end'): (progress: number) => number {
  if (!Number.isSafeInteger(steps) || steps < 1) {
    throw new RangeError('Step count must be a positive safe integer')
  }
  let jumps = steps
  let offset = 0
  switch (position) {
    case 'start':
    case 'jump-start':
      offset = 1
      break
    case 'end':
    case 'jump-end':
      break
    case 'jump-none':
      if (steps === 1) {
        throw new RangeError('jump-none requires at least two steps')
      }
      jumps--
      break
    case 'jump-both':
      jumps++
      offset = 1
      break
    default:
      throw new RangeError('Unsupported step position')
  }
  return (progress) => {
    if (!Number.isFinite(progress)) {
      throw new RangeError('Step easing progress must be finite')
    }
    const time = Math.min(1, Math.max(0, progress))
    return Math.min(jumps, Math.floor(time * steps) + offset) / jumps
  }
}
