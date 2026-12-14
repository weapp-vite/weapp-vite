import { describe, expect, it } from 'vitest'
import { createCubicBezierEasing } from './cubicBezierEasing'
import { createKeyframeTrack, createVectorKeyframeTrack } from './keyframeTrack'

describe('createCubicBezierEasing', () => {
  it('solves the time coordinate rather than sampling Y at the input time', () => {
    const ease = createCubicBezierEasing(0.25, 0.1, 0.25, 1)
    expect(ease(0.5)).toBeCloseTo(0.8024033876, 9)
    expect(ease(0.15625)).toBeCloseTo(0.1984375, 12)
    expect(ease(0.5)).toBeCloseTo(0.8024033876, 9)
  })

  it('handles endpoint and interior horizontal time tangents', () => {
    expect(createCubicBezierEasing(0, 1 / 3, 0, 2 / 3)(1 / 64)).toBeCloseTo(0.25, 12)
    expect(createCubicBezierEasing(1, 1 / 3, 1, 2 / 3)(63 / 64)).toBeCloseTo(0.75, 12)
    const flat = createCubicBezierEasing(1, 1 / 3, 0, 2 / 3)
    expect(flat(0.5)).toBe(0.5)
    expect(flat(0.5 + 1 / 65536)).toBeCloseTo(0.515625, 10)
  })

  it('resolves progress immediately beside a flat midpoint without rounding the residual to zero', () => {
    const ease = createCubicBezierEasing(1, 1 / 3, 0, 2 / 3)
    const offset = 2 ** -53
    const displacement = Math.cbrt(offset / 4)
    expect(ease(0.5 - offset)).toBeCloseTo(0.5 - displacement, 11)
    expect(ease(0.5 + offset)).toBeCloseTo(0.5 + displacement, 11)
  })

  it('maintains the time scale for very small progress at flat and linear endpoints', () => {
    const time = 2 ** -150
    const y = 2 ** 40
    const parameter = 2 ** -50
    const height = 3 * parameter * (1 - parameter) ** 2 * y + time
    expect(createCubicBezierEasing(0, y, 0, 0)(time)).toBeCloseTo(height, 12)
    expect(createCubicBezierEasing(0.3, y, 0.7, 1)(time) / (time * y / 0.3)).toBeCloseTo(1, 10)
  })

  it('does not treat a rounded subnormal time sample as an exact inverse', () => {
    expect(createCubicBezierEasing(0, 2 ** 360, 0, 0)(Number.MIN_VALUE)).toBeCloseTo(12, 10)
    const expected = Number.MIN_VALUE * 2 ** 100
    expect(createCubicBezierEasing(1, 2 ** 100, 0, 0)(Number.MIN_VALUE) / expected).toBeCloseTo(1, 10)
  })

  it('clamps finite out-of-range input and does not clamp Y overshoot', () => {
    const overshoot = createCubicBezierEasing(1 / 3, 2, 2 / 3, 2)
    expect([overshoot(-1), overshoot(0), overshoot(0.5), overshoot(1), overshoot(2)])
      .toEqual([0, 0, 1.625, 1, 1])
    expect(createCubicBezierEasing(1 / 3, -1, 2 / 3, -1)(0.5)).toBe(-0.625)
    expect(createCubicBezierEasing(0.8, 0.8, 0.2, 0.2)(0.3)).toBe(0.3)
  })

  it('shares a curve between scalar and vector tracks without moving keyframe endpoints', () => {
    const ease = createCubicBezierEasing(1 / 3, 0, 2 / 3, 1 / 3)
    const opacity = createKeyframeTrack([{ at: 0, value: 0, ease }, { at: 1, value: 1 }])
    const position = createVectorKeyframeTrack([{ at: 0, value: [4, 8, 2], ease }, { at: 1, value: [8, 0, 6] }])
    const out = [0, 0, 0]
    expect(opacity(0.5)).toBe(0.25)
    expect(position(0.5, out)).toBe(out)
    expect(out).toEqual([5, 6, 3])
    expect(position(1, out)).toEqual([8, 0, 6])
    expect(position(0, out)).toEqual([4, 8, 2])
  })

  it('rejects invalid control points and nonfinite samples', () => {
    expect(() => createCubicBezierEasing(-0.1, 0, 1, 1)).toThrow(RangeError)
    expect(() => createCubicBezierEasing(0, 0, 1.1, 1)).toThrow(RangeError)
    expect(() => createCubicBezierEasing(NaN, 0, 1, 1)).toThrow(RangeError)
    expect(() => createCubicBezierEasing(0, Infinity, 1, 1)).toThrow(RangeError)
    const ease = createCubicBezierEasing(0, 0, 1, 1)
    for (const progress of [NaN, Infinity, -Infinity]) {
      expect(() => ease(progress)).toThrow(RangeError)
    }
  })
})
