import type { BloubAnimation } from '../../index'

export function sampleAnimation(animation: BloubAnimation | undefined, ms: number) {
  if (!animation || animation.frames.length < 2 || !(animation.duration > 0)) {
    return ''
  }
  const { frames, duration } = animation
  const offset = (ms % duration) / duration * frames.length
  const i = Math.floor(offset)
  const a = frames[i]!
  const b = frames[(i + 1) % frames.length]!
  const mix = (from = 0, to = 0) => (from + (to - from) * (offset - i)).toFixed(3)
  return `transform:translate(${mix(a.x, b.x)}%,${mix(a.y, b.y)}%) rotate(${mix(a.rotate, b.rotate)}deg) scale(${mix(a.scale ?? 1, b.scale ?? 1)})`
}
