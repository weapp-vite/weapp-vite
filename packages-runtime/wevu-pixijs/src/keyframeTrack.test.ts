import { describe, expect, it } from 'vitest'
import { createKeyframeTrack } from './keyframeTrack'

describe('number keyframe track', () => {
  it('samples unsynchronized channels in either order with easing, a hold and exact key values', () => {
    const sample = createKeyframeTrack([
      { at: 0.125, value: 0, ease: t => t * t },
      { at: 0.625, value: 12, ease: () => 0 },
      { at: 0.875, value: 6 },
      { at: 1, value: 0 },
    ])
    expect([1, 0.375, -1, 0.75, 0.625, 0.9375, 0.875, 2].map(sample)).toEqual([0, 3, 0, 12, 12, 3, 6, 0])
  })

  it('retains the authored values even if the caller edits the source after building a track', () => {
    const start = { at: 0, value: 1, ease: (t: number) => t * t }
    const keys = [start, { at: 1, value: 5 }]
    const sample = createKeyframeTrack(keys)
    start.value = -99
    start.at = 0.9
    start.ease = () => Infinity
    keys.pop()
    expect([0, 0.5, 1].map(sample)).toEqual([1, 2, 5])
  })

  it('clamps outside the authored range and allows a single constant key', () => {
    const single = createKeyframeTrack([{ at: 0.25, value: 30 }])
    expect([-1, 0.25, 2].map(single)).toEqual([30, 30, 30])
  })

  it('preserves extreme endpoints and supports custom overshoot without affecting exact keys', () => {
    const max = Number.MAX_VALUE
    const signed = createKeyframeTrack([{ at: 0, value: -max }, { at: 1, value: max }])
    expect([0, 0.5, 1].map(signed)).toEqual([-max, 0, max])
    const snapToEnd = createKeyframeTrack([{ at: 0, value: max, ease: () => 1 }, { at: 1, value: 7 }])
    expect([0, 0.5, 1].map(snapToEnd)).toEqual([max, 7, 7])
    const overshoot = createKeyframeTrack([{ at: 0, value: 0, ease: () => 1.25 }, { at: 1, value: 8 }])
    expect([0, 0.5, 1].map(overshoot)).toEqual([0, 10, 8])
  })

  it('rejects repeated, backwards, out-of-range and nonfinite keys', () => {
    expect(() => createKeyframeTrack([])).toThrow(RangeError)
    expect(() => createKeyframeTrack([{ at: 0, value: 1 }, { at: 0, value: 2 }])).toThrow(RangeError)
    expect(() => createKeyframeTrack([{ at: 0.4, value: 1 }, { at: 0.3, value: 2 }])).toThrow(RangeError)
    expect(() => createKeyframeTrack([{ at: -0.1, value: 1 }])).toThrow(RangeError)
    expect(() => createKeyframeTrack([{ at: 1.1, value: 1 }])).toThrow(RangeError)
    expect(() => createKeyframeTrack([{ at: NaN, value: 1 }])).toThrow(RangeError)
    expect(() => createKeyframeTrack([{ at: 0.3, value: Infinity }])).toThrow(RangeError)
  })

  it('rejects nonfinite interpolation values without corrupting subsequent samples', () => {
    const sample = createKeyframeTrack([{ at: 0, value: 0, ease: t => t > 0.5 ? Infinity : t }, { at: 1, value: 8 }])
    expect(() => sample(NaN)).toThrow(RangeError)
    expect(() => sample(0.75)).toThrow(RangeError)
    expect(() => sample(Infinity)).toThrow(RangeError)
    expect(() => sample(-Infinity)).toThrow(RangeError)
    expect(sample(0.25)).toBe(2)
    expect(sample(1)).toBe(8)
  })

  it('rejects invalid easing in a constant segment without changing exact keys', () => {
    const sample = createKeyframeTrack([{ at: 0, value: 7, ease: () => NaN }, { at: 1, value: 7 }])
    expect(sample(0)).toBe(7)
    expect(sample(1)).toBe(7)
    expect(() => sample(0.5)).toThrow(RangeError)
  })

  it('returns representable extreme overshoot without accepting a truly overflowing result', () => {
    const end = 2 ** 1022
    const sample = createKeyframeTrack([{ at: 0, value: 2 * end, ease: t => t < 0.5 ? 5 : 8 }, { at: 1, value: end }])
    expect(sample(0.25)).toBe(-3 * end)
    expect(() => sample(0.75)).toThrow(RangeError)
  })
})
