import { describe, expect, it, vi } from 'vitest'
import { createFixedStep } from './game'

describe('createFixedStep', () => {
  it('produces identical fixed updates from equal elapsed time split into different frames', () => {
    const simulate = (times: number[]) => {
      const steps: number[] = []
      const physics = createFixedStep(seconds => steps.push(seconds))
      let remainder = 0
      for (const seconds of times) {
        remainder = physics.advance(seconds)
      }
      return { steps, remainder }
    }
    const uniform = simulate([0.04, 0.04])
    const uneven = simulate([0.025, 0.020, 0.035])
    expect(uneven.steps).toHaveLength(4)
    for (const seconds of uneven.steps) {
      expect(seconds).toBe(1 / 60)
    }
    expect(uneven.steps).toEqual(uniform.steps)
    expect(uneven.remainder).toBeCloseTo(0.8)
    expect(uneven.remainder).toBeCloseTo(uniform.remainder)
  })

  it('preserves both real deficits and normal clock roundoff across different partitions', () => {
    const short = 1 - 2 ** -41
    const batched = vi.fn()
    const split = vi.fn()
    const a = createFixedStep(batched, { step: 1 })
    const b = createFixedStep(split, { step: 1 })
    const remainder = a.advance(3 * short)
    b.advance(short)
    b.advance(short)
    expect(b.advance(short)).toBe(remainder)
    expect(batched).toHaveBeenCalledTimes(2)
    expect(split).toHaveBeenCalledTimes(2)

    const at25FPS = vi.fn()
    const physics = createFixedStep(at25FPS)
    for (let i = 0; i < 25; i++) {
      physics.advance(0.04)
    }
    expect(at25FPS).toHaveBeenCalledTimes(60)
    expect(physics.advance(0)).toBeCloseTo(0)
  })

  it('preserves accumulated substeps across a large discarded backlog', () => {
    const move = vi.fn()
    const physics = createFixedStep(move, { step: 1 })
    expect(physics.advance(0.75)).toBe(0.75)
    expect(physics.advance(2 ** 53)).toBe(0.75)
    expect(move).toHaveBeenCalledTimes(5)
    expect(physics.advance(0.25)).toBe(0)
    expect(move).toHaveBeenCalledTimes(6)
  })

  it('drops excess whole ticks but keeps the fraction for the next frame', () => {
    const move = vi.fn()
    const physics = createFixedStep(move, { step: 0.02, maxSteps: 2 })
    expect(physics.advance(0.095)).toBeCloseTo(0.75)
    expect(move.mock.calls).toEqual([[0.02], [0.02]])
    expect(physics.advance(0.005)).toBeCloseTo(0)
    expect(move.mock.calls).toEqual([[0.02], [0.02], [0.02]])
    expect(physics.advance(0)).toBe(0)
    expect(move).toHaveBeenCalledTimes(3)
  })

  it('lets an update reset the unfinished portion of a frame and starts the next round from zero', () => {
    const applied: number[] = []
    const physics = createFixedStep((seconds) => {
      applied.push(seconds)
      if (applied.length === 1) {
        physics.reset()
      }
    }, { step: 0.02 })
    expect(physics.advance(0.07)).toBe(0)
    expect(applied).toEqual([0.02])
    expect(physics.advance(0.01)).toBeCloseTo(0.5)
    expect(applied).toEqual([0.02])
    expect(physics.advance(0.01)).toBeCloseTo(0)
    expect(applied).toEqual([0.02, 0.02])
  })

  it('does not process negative or non-finite clock samples, even with an existing remainder', () => {
    const move = vi.fn()
    const physics = createFixedStep(move, { step: 0.02 })
    expect(physics.advance(0.015)).toBeCloseTo(0.75)
    for (const invalid of [-0.1, NaN, Infinity]) {
      expect(physics.advance(invalid)).toBeCloseTo(0.75)
    }
    expect(move).not.toHaveBeenCalled()
    physics.reset()
    expect(physics.advance(0.005)).toBeCloseTo(0.25)
    expect(move).not.toHaveBeenCalled()
  })

  it('keeps updates bounded even when the number of elapsed steps overflows', () => {
    const move = vi.fn()
    const physics = createFixedStep(move, { step: Number.MIN_VALUE, maxSteps: 2 })
    expect(physics.advance(Number.MAX_VALUE)).toBe(0)
    expect(move.mock.calls).toEqual([[Number.MIN_VALUE], [Number.MIN_VALUE]])
  })

  it('rejects reentrant advance and does not emit stale or duplicate steps after failure', () => {
    let updates = 0
    const physics = createFixedStep(() => {
      if (++updates === 1) {
        physics.advance(1)
      }
    }, { step: 0.02 })
    expect(() => physics.advance(0.08)).toThrow('from its update callback')
    expect(physics.advance(0.01)).toBeCloseTo(0.5)
    expect(updates).toBe(1)
    expect(physics.advance(0.01)).toBeCloseTo(0)
    expect(updates).toBe(2)
  })

  it.each([0, -1, NaN, Infinity])('rejects an invalid step of %s', (step) => {
    expect(() => createFixedStep(vi.fn(), { step })).toThrow(RangeError)
  })

  it.each([0, -1, 1.5, Infinity])('rejects an invalid update budget of %s', (maxSteps) => {
    expect(() => createFixedStep(vi.fn(), { maxSteps })).toThrow(RangeError)
  })
})
