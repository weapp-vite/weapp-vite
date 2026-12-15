import { describe, expect, it } from 'vitest'
import { createKeyframeTrack, createVectorKeyframeTrack } from './keyframeTrack'
import { createStepsEasing } from './stepsEasing'

describe('createStepsEasing', () => {
  it.each([
    ['jump-start', [1 / 4, 1 / 4, 2 / 4, 3 / 4, 1, 1]],
    ['jump-end', [0, 0, 1 / 4, 2 / 4, 3 / 4, 1]],
    ['jump-none', [0, 0, 1 / 3, 2 / 3, 1, 1]],
    ['jump-both', [1 / 5, 1 / 5, 2 / 5, 3 / 5, 4 / 5, 1]],
  ] as const)('samples %s before, at and between the jumps', (position, expected) => {
    const ease = createStepsEasing(4, position)
    expect([0, 0.25 - Number.EPSILON, 0.25, 0.5, 1 - Number.EPSILON, 1].map(ease)).toEqual(expected)
    expect([ease(-1), ease(2)]).toEqual([expected[0], 1])
  })

  it('uses the rounded JavaScript product at a nonbinary cutoff', () => {
    const ease = createStepsEasing(6)
    expect([0.8333333333333331, 0.8333333333333333, 0.8333333333333334].map(ease)).toEqual([4 / 6, 5 / 6, 5 / 6])
  })

  it('supports the CSS aliases and one-step endpoint cases', () => {
    expect([0, 0.5, 1].map(createStepsEasing(1))).toEqual([0, 0, 1])
    expect([0, 0.5, 1].map(createStepsEasing(1, 'end'))).toEqual([0, 0, 1])
    expect([0, 0.5, 1].map(createStepsEasing(1, 'start'))).toEqual([1, 1, 1])
    expect([0, 0.5, 1].map(createStepsEasing(1, 'jump-both'))).toEqual([0.5, 0.5, 1])
  })

  it('composes with scalar and vector tracks while keeping authored endpoint values', () => {
    const ease = createStepsEasing(4, 'jump-start')
    const scalar = createKeyframeTrack([{ at: 0.25, value: 20, ease }, { at: 0.75, value: 60 }])
    const vector = createVectorKeyframeTrack([{ at: 0.25, value: [0, 20], ease }, { at: 0.75, value: [8, 60] }])
    const out = [0, 0]
    expect([0.25, 0.26, 0.375, 0.75].map(scalar)).toEqual([20, 30, 40, 60])
    expect(vector(0.25, out)).toBe(out)
    expect(out).toEqual([0, 20])
    expect(vector(0.375, out)).toEqual([4, 40])
    expect(vector(0.75, out)).toEqual([8, 60])
  })

  it('rejects invalid counts, a missing jump interval and nonfinite progress', () => {
    for (const steps of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => createStepsEasing(steps)).toThrow(RangeError)
    }
    expect(() => createStepsEasing(1, 'jump-none')).toThrow(RangeError)
    expect(() => Reflect.apply(createStepsEasing, undefined, [4, 'round'])).toThrow(RangeError)
    const ease = createStepsEasing(Number.MAX_SAFE_INTEGER, 'jump-both')
    for (const progress of [NaN, Infinity, -Infinity]) {
      expect(() => ease(progress)).toThrow(RangeError)
    }
    expect(ease(0)).toBe(2 ** -53)
    expect(ease(0.5)).toBe(0.5)
    expect(ease(1 - 2 ** -53)).toBe(1 - 2 ** -53)
    expect(ease(1)).toBe(1)
  })
})
