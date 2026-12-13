import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'
import { describe, expect, it, vi } from 'vitest'
import { animateProgress } from './progressAnimation'

type Advance = Parameters<SpriteAnimationTicker2D['onFrame']>[0]

function createTicker() {
  let advance: Advance | undefined
  return {
    onFrame(next: Advance) {
      advance = next
      return () => {
        if (advance === next) {
          advance = undefined
        }
      }
    },
    frame(seconds: number) {
      advance?.(seconds)
    },
  }
}

describe('animateProgress', () => {
  it('updates before completion and stops, even when the final frame overshoots', () => {
    const ticker = createTicker()
    const events: (number | string)[] = []
    const stop = animateProgress(ticker, 0.5, value => events.push(value), {
      onComplete: () => events.push('done'),
    })
    expect(events).toEqual([])
    ticker.frame(0)
    ticker.frame(0.125)
    ticker.frame(1)
    ticker.frame(0.2)
    stop()
    expect(events).toEqual([0, 0.25, 1, 'done'])
  })

  it('applies the step cap locally without catching up on a later frame', () => {
    const ticker = createTicker()
    const update = vi.fn()
    animateProgress(ticker, 0.5, update, { maxStep: 0.125 })
    ticker.frame(2)
    ticker.frame(-1)
    ticker.frame(Number.NaN)
    ticker.frame(0.0625)
    expect(update.mock.calls).toEqual([[0.25], [0.375]])
  })

  it('can cancel during the terminal update without completing', () => {
    const ticker = createTicker()
    let stop: () => void
    const onComplete = vi.fn()
    const update = vi.fn((value: number) => {
      if (value === 1) {
        stop()
      }
    })
    stop = animateProgress(ticker, 0.25, update, { onComplete })
    ticker.frame(0.25)
    ticker.frame(1)
    stop()
    expect(update).toHaveBeenCalledExactlyOnceWith(1)
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('removes a failed animation and preserves the callback error', () => {
    const ticker = createTicker()
    const failure = new Error('animation update')
    const update = vi.fn(() => {
      throw failure
    })
    const onComplete = vi.fn()
    animateProgress(ticker, 1, update, { onComplete })
    expect(() => ticker.frame(1)).toThrow(failure)
    ticker.frame(1)
    expect(update).toHaveBeenCalledOnce()
    expect(onComplete).not.toHaveBeenCalled()
  })

  it.each([0, -1, Number.POSITIVE_INFINITY, Number.NaN])('rejects invalid duration or maximum step: %s', (value) => {
    const ticker = createTicker()
    expect(() => animateProgress(ticker, value, () => {})).toThrow(RangeError)
    expect(() => animateProgress(ticker, 1, () => {}, { maxStep: value })).toThrow(RangeError)
  })
})
