import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'
import type { ProgressAnimationCue } from './progressAnimation'
import { describe, expect, it, vi } from 'vitest'
import { animateProgress, loopProgress } from './progressAnimation'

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

  it('eases only the visual progress; caps, cues and completion follow elapsed time', () => {
    const ticker = createTicker()
    const events: (number | string)[] = []
    const ease = vi.fn((progress: number) => progress === 0.25 ? 1.5 : progress - 0.75)
    animateProgress(ticker, 1, progress => events.push(progress), {
      maxStep: 0.25,
      ease,
      cues: [{ at: 0.5, run: () => events.push('half') }],
      onComplete: () => events.push('done'),
    })
    ticker.frame(0)
    ticker.frame(3)
    expect(events).toEqual([0, 1.5])
    ticker.frame(3)
    ticker.frame(3)
    ticker.frame(3)
    expect(ease.mock.calls).toEqual([[0.25], [0.5], [0.75]])
    expect(events).toEqual([0, 1.5, -0.25, 'half', 0, 1, 'done'])
  })

  it('does not paint or dispatch cues when an easing callback cancels its own animation', () => {
    const ticker = createTicker()
    const update = vi.fn()
    const cue = vi.fn()
    const complete = vi.fn()
    const stop = animateProgress(ticker, 1, update, {
      ease() {
        stop()
        return 0.25
      },
      cues: [{ at: 0.25, run: cue }],
      onComplete: complete,
    })
    ticker.frame(0.5)
    ticker.frame(1)
    expect(update).not.toHaveBeenCalled()
    expect(cue).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
  })

  it('retires a nonfinite easing sample and reports the failure without painting or completing', () => {
    const ticker = createTicker()
    const update = vi.fn()
    const notice = vi.fn()
    const complete = vi.fn()
    animateProgress(ticker, 1, update, { ease: () => Infinity, onError: notice, onComplete: complete })
    expect(() => ticker.frame(0.5)).toThrow('Animation easing must produce a finite number')
    expect(notice).toHaveBeenCalledExactlyOnceWith(expect.any(RangeError))
    ticker.frame(1)
    expect(update).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
  })

  it('rejects a non-function easing before subscribing', () => {
    const ticker = createTicker()
    const update = vi.fn()
    expect(() => Reflect.apply(animateProgress, undefined, [ticker, 1, update, { ease: 'steps(4)' }])).toThrow(TypeError)
    ticker.frame(0.5)
    expect(update).not.toHaveBeenCalled()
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

  it('fires each crossed cue once, after updating and before completion', () => {
    const ticker = createTicker()
    const events: (string | number)[] = []
    const cues = [
      { at: 0, run: () => events.push('start') },
      { at: 0.25, run: () => events.push('quarter') },
      { at: 0.25, run: () => events.push('also quarter') },
      { at: 0.5, run: () => events.push('half') },
      { at: 1, run: () => events.push('end') },
    ]
    animateProgress(ticker, 2, progress => events.push(progress), { cues, onComplete: () => events.push('done') })
    cues[1]!.at = 1
    ticker.frame(0)
    ticker.frame(0)
    ticker.frame(1.5)
    ticker.frame(2)
    ticker.frame(1)
    expect(events).toEqual([0, 'start', 0, 0.75, 'quarter', 'also quarter', 'half', 1, 'end', 'done'])
  })

  it('continues from saved progress without replaying boundary cues or extending the duration', () => {
    const ticker = createTicker()
    const events: (string | number)[] = []
    let progress = 0
    const update = (value: number) => {
      progress = value
      events.push(value)
    }
    const cues = [
      { at: 0, run: () => events.push('start') },
      { at: 0.5, run: () => events.push('halfway') },
      { at: 0.5, run: () => events.push('also halfway') },
      { at: 0.75, run: () => events.push('late') },
      { at: 1, run: () => events.push('end') },
    ]
    const stop = animateProgress(ticker, 2, update, { cues })
    ticker.frame(1)
    stop()
    ticker.frame(30)
    animateProgress(ticker, 2, update, { startAt: progress, cues, onComplete: () => events.push('done') })
    ticker.frame(0)
    ticker.frame(0.5)
    ticker.frame(0.5)
    ticker.frame(1)
    expect(events).toEqual([0.5, 'start', 'halfway', 'also halfway', 0.5, 0.75, 'late', 1, 'end', 'done'])
  })

  it('does not round a starting position to the end of a subnormal duration', () => {
    const ticker = createTicker()
    const update = vi.fn()
    const done = vi.fn()
    animateProgress(ticker, Number.MIN_VALUE, update, { startAt: 0.75, ease: value => value * value, onComplete: done })
    ticker.frame(0)
    expect(update).toHaveBeenCalledExactlyOnceWith(0.5625)
    expect(done).not.toHaveBeenCalled()
    ticker.frame(Number.MIN_VALUE)
    expect(update.mock.calls).toEqual([[0.5625], [1]])
    expect(done).toHaveBeenCalledOnce()
  })

  it.each([
    { duration: 1, startAt: 0.5, justBefore: 0.5 - 2 ** -54, finalStep: 2 ** -54 },
    { duration: 2 ** -1020, startAt: 1 - 2 ** -53, justBefore: Number.MIN_VALUE, finalStep: Number.MIN_VALUE },
    ...[Number.EPSILON, Number.MIN_VALUE].map(quantum => ({
      duration: (2 ** 52 - 1) * quantum,
      startAt: 0.125,
      justBefore: (7 * 2 ** 49 - 1) * quantum,
      finalStep: quantum,
    })),
  ])('does not let a rounded sample emit a terminal cue early (duration $duration)', ({ duration, startAt, justBefore, finalStep }) => {
    const ticker = createTicker()
    const events: (string | number)[] = []
    animateProgress(ticker, duration, progress => events.push(progress), {
      startAt,
      cues: [{ at: 1, run: () => events.push('end') }],
      onComplete: () => events.push('done'),
    })
    ticker.frame(justBefore)
    expect(events).toEqual([1 - 2 ** -53])
    ticker.frame(finalStep)
    expect(events).toEqual([1 - 2 ** -53, 1, 'end', 'done'])
  })

  it('samples a completed position once without replaying the terminal cue', () => {
    const ticker = createTicker()
    const events: (string | number)[] = []
    animateProgress(ticker, 1, value => events.push(value), {
      startAt: 1,
      cues: [{ at: 1, run: () => events.push('end') }],
      onComplete: () => events.push('done'),
    })
    expect(events).toEqual([])
    ticker.frame(0)
    ticker.frame(1)
    expect(events).toEqual([1, 'done'])
  })

  it.each([-0.1, 1.1, NaN, Infinity])('rejects an invalid position %s without replacing a live animation', (startAt) => {
    const ticker = createTicker()
    const current = vi.fn()
    animateProgress(ticker, 1, current)
    expect(() => animateProgress(ticker, 1, () => {}, { startAt })).toThrow(RangeError)
    ticker.frame(0.25)
    expect(current).toHaveBeenCalledExactlyOnceWith(0.25)
  })

  it('uses capped progress to fire cues, not the raw elapsed time', () => {
    const ticker = createTicker()
    const halfway = vi.fn()
    animateProgress(ticker, 1, () => {}, { maxStep: 0.25, cues: [{ at: 0.5, run: halfway }] })
    ticker.frame(3)
    expect(halfway).not.toHaveBeenCalled()
    ticker.frame(3)
    expect(halfway).toHaveBeenCalledOnce()
  })

  it.each(['cancel', 'throw'] as const)('does not emit another cue or complete after a cue can %s', (action) => {
    const ticker = createTicker()
    const failure = new Error('cue')
    const next = vi.fn()
    const stop = animateProgress(ticker, 1, () => {}, {
      cues: [
        {
          at: 0.5,
          run() {
            if (action === 'throw') {
              throw failure
            }
            stop()
          },
        },
        { at: 1, run: next },
      ],
      onComplete: next,
    })
    if (action === 'throw') {
      expect(() => ticker.frame(1)).toThrow(failure)
    }
    else {
      ticker.frame(1)
    }
    ticker.frame(2)
    expect(next).not.toHaveBeenCalled()
  })

  it('reports the original playback failure even when frame cleanup and the error observer also throw', () => {
    const failure = new Error('update')
    const cleanup = new Error('unsubscribe')
    const observer = new Error('error observer')
    const complete = vi.fn()
    const ticker = createTicker()
    const driver = {
      onFrame(update: Advance) {
        const unsubscribe = ticker.onFrame(update)
        return () => {
          unsubscribe()
          throw cleanup
        }
      },
    }
    const report = vi.fn(() => {
      throw observer
    })
    const update = vi.fn(() => {
      throw failure
    })
    animateProgress(driver, 1, update, { onError: report, onComplete: complete })
    expect(() => ticker.frame(1)).toThrow(expect.objectContaining({ errors: [failure, cleanup, observer] }))
    expect(report).toHaveBeenCalledExactlyOnceWith(failure)
    ticker.frame(1)
    expect(update).toHaveBeenCalledOnce()
    expect(complete).not.toHaveBeenCalled()
  })

  it('rejects invalid or unordered cue points', () => {
    const ticker = createTicker()
    for (const points of [[-0.01], [1.01], [NaN], [0.75, 0.5]]) {
      const cues = points.map(at => ({ at, run() {} }))
      expect(() => animateProgress(ticker, 1, () => {}, { cues })).toThrow(RangeError)
    }
  })

  it('rejects missing cue slots before any frame can update', () => {
    const ticker = createTicker()
    const update = vi.fn()
    const cues: ProgressAnimationCue[] = []
    cues.length = 1
    expect(() => animateProgress(ticker, 1, update, { cues })).toThrow(TypeError)
    ticker.frame(1)
    expect(update).not.toHaveBeenCalled()
  })

  it.each([0, -1, Number.POSITIVE_INFINITY, Number.NaN])('rejects invalid duration or maximum step: %s', (value) => {
    const ticker = createTicker()
    expect(() => animateProgress(ticker, value, () => {})).toThrow(RangeError)
    expect(() => animateProgress(ticker, 1, () => {}, { maxStep: value })).toThrow(RangeError)
  })
})

describe('loopProgress', () => {
  it('samples a saved phase on the first frame and wraps without replaying skipped cycles', () => {
    const ticker = createTicker()
    const update = vi.fn()
    const stop = loopProgress(ticker, 2, update, { startAt: 0.75 })
    expect(update).not.toHaveBeenCalled()
    ticker.frame(0)
    ticker.frame(0.5)
    ticker.frame(9)
    stop()
    stop()
    ticker.frame(1)
    expect(update.mock.calls).toEqual([[0.75], [0], [0.5]])
  })

  it('wraps to zero at a cycle boundary reached over multiple exact time steps', () => {
    const ticker = createTicker()
    const update = vi.fn()
    loopProgress(ticker, 5, update)
    for (let i = 0; i < 10; i++) {
      ticker.frame(0.5)
    }
    expect(update).toHaveBeenCalledTimes(10)
    expect(update).toHaveBeenLastCalledWith(0)
    ticker.frame(0.5)
    expect(update).toHaveBeenLastCalledWith(0.1)
  })

  it('treats phase one as a fresh cycle and caps individual frame steps', () => {
    const ticker = createTicker()
    const update = vi.fn()
    loopProgress(ticker, 2, update, { startAt: 1, maxStep: 0.5 })
    ticker.frame(0)
    ticker.frame(9)
    ticker.frame(-1)
    ticker.frame(Infinity)
    ticker.frame(0.5)
    expect(update.mock.calls).toEqual([[0], [0.25], [0.5]])
  })

  it('does not overflow or emit extra updates for a large frame relative to a short period', () => {
    const ticker = createTicker()
    const update = vi.fn()
    loopProgress(ticker, Number.MIN_VALUE, update, { startAt: 0.5 })
    ticker.frame(Number.MAX_VALUE)
    expect(update).toHaveBeenCalledExactlyOnceWith(0.5)
  })

  it('detaches if the loop update throws and propagates the original error', () => {
    const ticker = createTicker()
    const failed = new Error('loop update')
    const update = vi.fn(() => {
      throw failed
    })
    loopProgress(ticker, 1, update)
    expect(() => ticker.frame(0.5)).toThrow(failed)
    ticker.frame(1)
    expect(update).toHaveBeenCalledOnce()
  })

  it('rejects invalid timing and start phase before subscribing', () => {
    const ticker = createTicker()
    const update = vi.fn()
    for (const value of [-0.01, 1.01, -Infinity, Infinity, NaN]) {
      expect(() => loopProgress(ticker, 2, update, { startAt: value })).toThrow(RangeError)
    }
    expect(() => loopProgress(ticker, 0, update)).toThrow(RangeError)
    expect(() => loopProgress(ticker, 2, update, { maxStep: 0 })).toThrow(RangeError)
    ticker.frame(0)
    expect(update).not.toHaveBeenCalled()
  })
})
