import { describe, expect, it } from 'vitest'
import { createKeyframeTrack, createVectorKeyframeTrack } from './keyframeTrack'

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

  it('keeps a representable overshoot when multiplication rounds before cancellation', () => {
    const unit = 2 ** 971
    const from = -Number.MAX_VALUE + 10 * unit
    const to = -(2 ** 1023) + 8 * unit
    const ease = () => 4
    const scalar = createKeyframeTrack([{ at: 0, value: from, ease }, { at: 1, value: to }])
    const vector = createVectorKeyframeTrack([{ at: 0, value: [0, from], ease }, { at: 1, value: [1, to] }])
    expect(scalar(0.5)).toBe(Number.MAX_VALUE)
    expect(vector(0.5, [0, 0])).toEqual([4, Number.MAX_VALUE])
  })
})

describe('vector keyframe track', () => {
  it('samples all components with one easing and preserves authored points when reused out of sequence', () => {
    const from = [0, 2, 12]
    const to = [8, -6, 12]
    let easingCalls = 0
    const sample = createVectorKeyframeTrack([
      {
        at: 0.2,
        value: from,
        ease(t) {
          easingCalls++
          return t * t
        },
      },
      { at: 0.7, value: to },
      { at: 1, value: [8, -6, 0] },
    ])
    from.fill(100)
    to.length = 0
    const out = [0, 0, 0]
    expect(sample(2, out)).toBe(out)
    expect(out).toEqual([8, -6, 0])
    sample(-1, out)
    expect(out).toEqual([0, 2, 12])
    sample(0.7, out)
    expect(out).toEqual([8, -6, 12])
    expect(easingCalls).toBe(0)
    sample(0.45, out)
    expect(out[0]).toBeCloseTo(2)
    expect(out[1]).toBeCloseTo(0)
    expect(out[2]).toBe(12)
    expect(easingCalls).toBe(1)
  })

  it('rejects empty, ragged or nonfinite vectors and incorrectly sized output', () => {
    expect(() => createVectorKeyframeTrack([])).toThrow(RangeError)
    expect(() => createVectorKeyframeTrack([{ at: 0, value: [] }])).toThrow(RangeError)
    expect(() => createVectorKeyframeTrack([{ at: 0, value: [5, 9] }, { at: 1, value: [6] }])).toThrow(RangeError)
    expect(() => createVectorKeyframeTrack([{ at: 0, value: [5, Infinity] }])).toThrow(RangeError)
    const sample = createVectorKeyframeTrack([{ at: 0.4, value: [5, 9] }])
    const out = [1, 2]
    expect(() => sample(0, [1])).toThrow(RangeError)
    expect(() => sample(NaN, out)).toThrow(RangeError)
    expect(out).toEqual([1, 2])
    expect(sample(0, out)).toEqual([5, 9])
  })

  it('does not overwrite any component when a later overshoot component overflows', () => {
    const end = 2 ** 1022
    const sample = createVectorKeyframeTrack([
      { at: 0, value: [2, 2 * end], ease: t => t < 0.5 ? 5 : 8 },
      { at: 1, value: [4, end] },
    ])
    const out = [0, 0]
    expect(sample(0.25, out)).toEqual([12, -3 * end])
    expect(() => sample(0.75, out)).toThrow(RangeError)
    expect(out).toEqual([12, -3 * end])
    expect(sample(1, out)).toEqual([4, end])
  })

  it('can sample inside a caller-owned output setter without replacing the outer sample', () => {
    const sample = createVectorKeyframeTrack([
      { at: 0, value: [0, 0], ease: t => t + 1 },
      { at: 1, value: [8, 4] },
    ])
    const inside = [0, 0]
    const outside = [0, 0]
    let x = 0
    Object.defineProperty(outside, '0', {
      get: () => x,
      set(value: number) {
        x = value
        sample(0.25, inside)
      },
    })
    expect(sample(0.75, outside)).toEqual([14, 7])
    expect(inside).toEqual([10, 5])
  })
})
