import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'
import { describe, expect, it, vi } from 'vitest'
import { createAnimationSlot } from './animationSlot'
import { animateProgress, loopProgress } from './progressAnimation'

function clock() {
  const subscriptions = new Set<Parameters<SpriteAnimationTicker2D['onFrame']>[0]>()
  return {
    onFrame(update: Parameters<SpriteAnimationTicker2D['onFrame']>[0]) {
      subscriptions.add(update)
      return () => subscriptions.delete(update)
    },
    frame(seconds: number) {
      for (const update of [...subscriptions]) {
        if (subscriptions.has(update) && update(seconds) === false) {
          subscriptions.delete(update)
        }
      }
    },
  }
}

describe('createAnimationSlot', () => {
  it('replays a one-shot clip or switches to a loop without leaving old frames or completion effects', () => {
    const slot = createAnimationSlot()
    const ticker = clock()
    const samples: string[] = []
    function play(name: string) {
      slot.play(finish => animateProgress(ticker, 1, progress => samples.push(`${name}:${progress}`), {
        onComplete() {
          if (finish()) {
            samples.push(`${name}:complete`)
          }
        },
      }))
    }
    play('old')
    ticker.frame(0.25)
    play('new')
    ticker.frame(0.5)
    ticker.frame(0.5)
    expect(slot.playing).toBe(false)
    slot.play(() => loopProgress(ticker, 1, progress => samples.push(`loop:${progress}`)))
    ticker.frame(0.5)
    slot.stop()
    slot.stop()
    ticker.frame(1)
    expect(samples).toEqual(['old:0.25', 'new:0.5', 'new:1', 'new:complete', 'loop:0.5'])
    expect(slot.playing).toBe(false)
  })

  it('does not let a stale completion clear the latest playback', () => {
    const slot = createAnimationSlot()
    let finishOld!: () => boolean
    const stopOld = vi.fn()
    const stopNew = vi.fn()
    slot.play((finish) => {
      finishOld = finish
      return stopOld
    })
    slot.play(() => stopNew)
    expect(stopOld).toHaveBeenCalledOnce()
    expect(finishOld()).toBe(false)
    expect(slot.playing).toBe(true)
    slot.stop()
    expect(stopNew).toHaveBeenCalledOnce()
  })

  it('keeps a synchronously started replacement and releases the stale handle returned afterward', () => {
    const slot = createAnimationSlot()
    const stale = vi.fn()
    const replacement = vi.fn()
    slot.play(() => {
      slot.play(() => replacement)
      return stale
    })
    expect(stale).toHaveBeenCalledOnce()
    expect(replacement).not.toHaveBeenCalled()
    slot.stop()
    expect(replacement).toHaveBeenCalledOnce()
  })

  it('does not start an intermediate playback if old cleanup already started a newer one', () => {
    const slot = createAnimationSlot()
    const replacement = vi.fn()
    const intermediate = vi.fn(() => vi.fn())
    slot.play(() => () => slot.play(() => replacement))
    slot.play(intermediate)
    expect(intermediate).not.toHaveBeenCalled()
    slot.stop()
    expect(replacement).toHaveBeenCalledOnce()
  })

  it('releases a handle that arrives after synchronous finish or stop', () => {
    const slot = createAnimationSlot()
    const release = vi.fn()
    slot.play((finish) => {
      expect(finish()).toBe(true)
      expect(finish()).toBe(false)
      return release
    })
    slot.play(() => {
      slot.stop()
      return release
    })
    expect(slot.playing).toBe(false)
    expect(release).toHaveBeenCalledTimes(2)
  })

  it('preserves a reentrant replacement when the previous registration throws', () => {
    const slot = createAnimationSlot()
    const release = vi.fn()
    const failure = new Error('animation registration')
    expect(() => slot.play(() => {
      slot.play(() => release)
      throw failure
    })).toThrow(failure)
    expect(slot.playing).toBe(true)
    slot.stop()
    expect(release).toHaveBeenCalledOnce()
  })

  it('keeps a replacement when canceling the previous playback reenters and throws', () => {
    const slot = createAnimationSlot()
    const stopReplacement = vi.fn()
    const orphan = vi.fn(() => vi.fn())
    const failure = new Error('previous cleanup')
    slot.play(() => () => {
      slot.play(() => stopReplacement)
      throw failure
    })
    expect(() => slot.play(orphan)).toThrow(failure)
    expect(orphan).not.toHaveBeenCalled()
    expect(slot.playing).toBe(true)
    slot.stop()
    expect(stopReplacement).toHaveBeenCalledOnce()
  })

  it.each(['once', 'loop'] as const)('releases a failed %s driver without completing and allows replay', (kind) => {
    const ticker = clock()
    const slot = createAnimationSlot()
    const failure = new Error('update')
    const complete = vi.fn()
    const update = vi.fn(() => {
      throw failure
    })
    slot.play(finish => kind === 'loop'
      ? loopProgress(ticker, 1, update, { onError: finish })
      : animateProgress(ticker, 1, update, { onError: finish, onComplete: complete }))
    expect(() => ticker.frame(1)).toThrow(failure)
    expect(complete).not.toHaveBeenCalled()
    expect(slot.playing).toBe(false)
    const replay = vi.fn()
    slot.play(finish => animateProgress(ticker, 1, replay, { onComplete: finish }))
    ticker.frame(1)
    expect(update).toHaveBeenCalledOnce()
    expect(replay).toHaveBeenCalledExactlyOnceWith(1)
    expect(slot.playing).toBe(false)
  })
})
