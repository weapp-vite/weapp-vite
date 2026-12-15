import type { SpriteAnimationTicker2D } from './spriteAnimation'
import { expect, it, vi } from 'vitest'
import { createSpriteAnimation, sliceSpriteSheet, Sprite2D } from './index'

function frameTicker(onRegister?: () => void, onCancel?: () => void) {
  const callbacks = new Set<Parameters<SpriteAnimationTicker2D['onFrame']>[0]>()
  const ticker: SpriteAnimationTicker2D = {
    onFrame(update) {
      callbacks.add(update)
      onRegister?.()
      return () => {
        callbacks.delete(update)
        onCancel?.()
      }
    },
    invalidate: vi.fn(),
  }
  function draw(seconds: number) {
    for (const callback of [...callbacks]) {
      if (callbacks.has(callback) && callback(seconds) === false) {
        callbacks.delete(callback)
      }
    }
  }
  return { ticker, callbacks, draw }
}

it('automatically plays from the existing clock, preserving progress after pause and ignoring a retired frame', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), { fps: 10, loop: false, ticker })
  animation.seek(1)
  expect(ticker.invalidate).toHaveBeenCalledOnce()
  animation.play(0)
  animation.play(0)
  expect(callbacks.size).toBe(1)
  const retired = [...callbacks][0]!
  draw(0.075)
  animation.pause()
  expect(callbacks.size).toBe(0)
  animation.play()
  retired(1)
  expect(sprite.frame?.x).toBe(0)
  draw(0.025)
  expect(sprite.frame?.x).toBe(4)
  draw(0.2)
  expect(sprite.frame?.x).toBe(8)
  expect(animation.playing).toBe(false)
  expect(callbacks.size).toBe(0)
  expect(ticker.invalidate).toHaveBeenCalledOnce()
})

it('reverses variable-duration frames, completes at the first frame and restarts from the correct end', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const events: (number | 'done')[] = []
  const durations = [0.125, 0.25, 0.5]
  const frames = sliceSpriteSheet(sprite.image, 3).map((frame, index) => ({ ...frame, duration: durations[index] }))
  const animation = createSpriteAnimation(sprite, frames, {
    animationSpeed: -2,
    loop: false,
    onFrameChange: frame => events.push(frame),
    onComplete: () => events.push('done'),
  })

  animation.play()
  expect(sprite.frame?.x).toBe(8)
  expect(animation.update(0.125)).toBe(false)
  expect(animation.update(0.125)).toBe(true)
  expect(sprite.frame?.x).toBe(4)
  expect(animation.update(0.125)).toBe(true)
  expect(sprite.frame?.x).toBe(0)
  expect(animation.update(0.0625)).toBe(false)
  expect(animation.playing).toBe(false)
  expect(events).toEqual([2, 1, 0, 'done'])

  animation.play()
  expect(animation.currentFrame).toBe(2)
  animation.update(1)
  expect(events.slice(-3)).toEqual([2, 0, 'done'])
  animation.animationSpeed = 1
  animation.play()
  expect(animation.currentFrame).toBe(0)
  expect(animation.update(0.125)).toBe(true)
  expect(sprite.frame?.x).toBe(4)
})

it('switches directions from the current cursor and wraps reverse loops without replaying skipped frames', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const changes: number[] = []
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), {
    fps: 4,
    onFrameChange: frame => changes.push(frame),
  })
  animation.play()
  animation.update(0.375)
  expect(animation.currentFrame).toBe(1)
  animation.animationSpeed = -1
  expect(animation.currentFrame).toBe(1)
  animation.update(0.125)
  expect(animation.currentFrame).toBe(0)
  animation.update(2.5)
  expect(animation.currentFrame).toBe(2)
  expect(changes).toEqual([1, 0, 2])
  animation.seek(1)
  expect(animation.update(0.125)).toBe(false)
  expect(animation.update(0.125)).toBe(true)
  expect(animation.currentFrame).toBe(0)
})

it('uses the new direction at a frame boundary even when a full loop consumes all the delta', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { fps: 4 })
  animation.play(1)
  animation.animationSpeed = -1
  expect(animation.update(0)).toBe(false)
  expect(animation.currentFrame).toBe(1)
  expect(animation.update(0.5)).toBe(true)
  expect(animation.currentFrame).toBe(0)
  animation.animationSpeed = 1
  expect(animation.update(0.5)).toBe(true)
  expect(animation.currentFrame).toBe(1)
})

it('uses authored decimal durations at reverse frame and completion boundaries', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 2).map((frame, index) => ({ ...frame, duration: index ? 0.3332 : 0.2 }))
  const onComplete = vi.fn()
  const animation = createSpriteAnimation(sprite, frames, { animationSpeed: -1, loop: false, onComplete })
  animation.play()
  expect(animation.update(0.3332)).toBe(true)
  expect(animation.currentFrame).toBe(0)
  animation.update(0.2)
  expect(animation.playing).toBe(false)
  expect(onComplete).toHaveBeenCalledOnce()
})

it.each([false, true])('does not advance the default clip before its remaining time is spent (loop: %s)', (loop) => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const onComplete = vi.fn()
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { fps: 2, loop, onComplete })
  animation.play()
  animation.update(0.75)
  expect(animation.update(0.24999999999999997)).toBe(false)
  expect(animation.currentFrame).toBe(1)
  expect(animation.playing).toBe(true)
  expect(onComplete).not.toHaveBeenCalled()
  animation.update(0.001)
  expect(animation.currentFrame).toBe(loop ? 0 : 1)
  expect(onComplete).toHaveBeenCalledTimes(loop ? 0 : 1)
})

it('rejects reverse timings that would collapse a positive authored dwell, without altering forward playback', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 2).map((frame, index) => ({ ...frame, duration: index ? 0.25 : 1e-17 }))
  expect(() => createSpriteAnimation(sprite, frames, { animationSpeed: -1 })).toThrow(/positive and finite in reverse/)
  const animation = createSpriteAnimation(sprite, frames)
  animation.play()
  expect(() => {
    animation.animationSpeed = -1
  }).toThrow(/positive and finite in reverse/)
  expect(animation.animationSpeed).toBe(1)
  expect(animation.currentFrame).toBe(0)
  expect(animation.update(1e-17)).toBe(true)
  expect(animation.currentFrame).toBe(1)
})

it.each([
  { durations: [0.125, 0.125, 0.25], animationSpeed: -Number.MAX_VALUE, seconds: 1, frame: 2 },
  { durations: [0.064, 0.96], animationSpeed: 3 * 2 ** 1022, seconds: 0.512, frame: 0 },
  { durations: [0.125, 0.125, 0.25], animationSpeed: -Number.MAX_SAFE_INTEGER, seconds: 0.125, frame: 0 },
  { durations: [0.125, 0.125, 0.25], animationSpeed: 100_000_037, seconds: 100_000.073, frame: 1 },
])('preserves loop phase for large deltas: $seconds seconds at $animationSpeed', ({ durations, animationSpeed, seconds, frame }) => {
  const sprite = new Sprite2D({ width: durations.length * 4, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, durations.length).map((value, index) => ({ ...value, duration: durations[index] }))
  const animation = createSpriteAnimation(sprite, frames, { animationSpeed })
  animation.play()
  animation.update(seconds)
  expect(animation.currentFrame).toBe(frame)
})

it('enters the adjacent frame after reversing at a boundary even when the positive tick underflows', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { fps: 4 })
  animation.play(1)
  animation.animationSpeed = -Number.MIN_VALUE
  expect(animation.update(0)).toBe(false)
  expect(animation.update(0.00025)).toBe(true)
  expect(animation.currentFrame).toBe(0)
})

it('unsubscribes when frozen, rejects invalid speeds and resumes without replaying a retired callback', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { fps: 4, ticker, animationSpeed: 0 })
  animation.play(1)
  expect(sprite.frame?.x).toBe(4)
  expect(ticker.invalidate).toHaveBeenCalledOnce()
  expect(callbacks.size).toBe(0)
  animation.animationSpeed = 2
  draw(1)
  expect(sprite.frame?.x).toBe(4)
  draw(0.0625)
  const oldUpdate = [...callbacks][0]!
  animation.animationSpeed = 0
  expect(callbacks.size).toBe(0)
  expect(animation.playing).toBe(true)
  expect(animation.update(10)).toBe(false)
  for (const invalid of [Infinity, -Infinity, Number.NaN]) {
    expect(() => {
      animation.animationSpeed = invalid
    }).toThrow(RangeError)
    expect(() => createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { animationSpeed: invalid })).toThrow(RangeError)
  }
  expect(animation.animationSpeed).toBe(0)
  animation.animationSpeed = -2
  expect(callbacks.size).toBe(1)
  expect(oldUpdate(1)).toBe(false)
  draw(1)
  expect(sprite.frame?.x).toBe(4)
  draw(0.0625)
  expect(sprite.frame?.x).toBe(0)
  animation.pause()
  animation.animationSpeed = 0
  animation.animationSpeed = 1
  expect(callbacks.size).toBe(0)
})

it('does not keep a manual on-demand renderer awake while frozen', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const invalidate = vi.fn()
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { fps: 4, invalidate })
  animation.play()
  animation.animationSpeed = 0
  animation.update(1)
  animation.play()
  expect(invalidate).toHaveBeenCalledOnce()
  animation.seek(1)
  expect(invalidate).toHaveBeenCalledTimes(2)
  animation.animationSpeed = -1
  expect(invalidate).toHaveBeenCalledTimes(3)
})

it.each([false, true])('replays only after a successful completion callback (callback throws: %s)', (throws) => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const events: (number | 'done')[] = []
  const failure = new Error('completion failed after replay')
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), {
    ticker,
    fps: 10,
    loop: false,
    onFrameChange: index => events.push(index),
    onComplete() {
      events.push('done')
      animation.play(0)
      if (throws) {
        throw failure
      }
    },
  })
  animation.play()
  draw(0.1)
  expect(sprite.frame?.x).toBe(4)
  if (throws) {
    expect(() => draw(0.1)).toThrow(failure)
    expect(animation.playing).toBe(false)
    expect(callbacks.size).toBe(0)
    animation.play(0)
  }
  else {
    draw(0.1)
  }
  expect(events).toEqual([1, 'done', 0])
  expect(callbacks.size).toBe(1)
  draw(0.1)
  expect(events).toEqual([1, 'done', 0, 1])
  expect(ticker.invalidate).not.toHaveBeenCalled()
})

it('releases a subscription if the host pauses while scheduling its first frame', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  let pause!: () => void
  const { ticker, callbacks } = frameTicker(() => pause())
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { ticker })
  pause = animation.pause
  animation.play()
  expect(animation.playing).toBe(false)
  expect(callbacks.size).toBe(0)
})

it('does not report playing if the initial frame-change callback fails before subscribing', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const failure = new Error('initial frame failed')
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), {
    ticker,
    fps: 10,
    onFrameChange(index) {
      if (index === 1) {
        throw failure
      }
    },
  })
  expect(() => animation.play(1)).toThrow(failure)
  expect(animation.playing).toBe(false)
  expect(callbacks.size).toBe(0)
  animation.play()
  draw(0.1)
  expect(sprite.frame?.x).toBe(0)
})

it('detaches a failing tick and allows an explicit replay', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const failure = new Error('frame change failed')
  let fail = true
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), {
    ticker,
    fps: 10,
    onFrameChange(index) {
      if (index === 1 && fail) {
        throw failure
      }
    },
  })
  animation.play()
  expect(() => draw(0.1)).toThrow(failure)
  expect(animation.playing).toBe(false)
  expect(callbacks.size).toBe(0)
  fail = false
  animation.play(0)
  draw(0.1)
  expect(sprite.frame?.x).toBe(4)
})

it('uses a single grid image and supports jumping to a row-major frame', () => {
  const image = { width: 96, height: 64 }
  const sprite = new Sprite2D(image, 18, 18)
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(image, 3, 2))
  animation.seek(4)
  expect(sprite.image).toBe(image)
  expect(sprite.frame).toEqual({ x: 32, y: 32, width: 32, height: 32 })
  expect(animation.playing).toBe(false)
  expect(() => animation.seek(6)).toThrow(RangeError)
})

it('holds irregular frames, preserves paused time and completes exactly once', () => {
  const image = { width: 64, height: 32 }
  const other = { width: 96, height: 48 }
  const sprite = new Sprite2D(image)
  const done = vi.fn()
  const first = { x: 0, y: 0, width: 20, height: 25 }
  const final = { x: 21, y: 2, width: 30, height: 28 }
  const animation = createSpriteAnimation(sprite, [
    { frame: first, duration: 0.12 },
    { image: other, duration: 0.2 },
    { frame: final, duration: 0.08 },
  ], { loop: false, onComplete: done })
  animation.play()
  expect(animation.update(0.119)).toBe(false)
  animation.pause()
  expect(animation.update(10)).toBe(false)
  expect(sprite.frame).toBe(first)
  animation.play()
  expect(animation.update(0.001)).toBe(true)
  expect(sprite.image).toBe(other)
  expect(sprite.frame).toBeUndefined()
  expect(animation.update(0.199)).toBe(false)
  expect(animation.update(0.001)).toBe(true)
  expect(sprite.image).toBe(image)
  expect(sprite.frame).toBe(final)
  expect(done).not.toHaveBeenCalled()
  expect(animation.update(0.08)).toBe(false)
  expect(animation.playing).toBe(false)
  expect(animation.update(1)).toBe(false)
  expect(done).toHaveBeenCalledOnce()
  animation.play()
  expect(sprite.frame).toBe(first)
})

it('wakes on play and keeps requesting frames during a hold, but not after completion', () => {
  const image = { width: 8, height: 4 }
  const sprite = new Sprite2D(image)
  const invalidate = vi.fn(() => sprite.frame?.x)
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(image, 2), { fps: 4, loop: false, invalidate })
  expect(invalidate).not.toHaveBeenCalled()
  animation.play()
  animation.play()
  expect(invalidate.mock.results.map(result => result.value)).toEqual([0])
  expect(animation.update(0)).toBe(false)
  expect(animation.update(0.125)).toBe(false)
  expect(animation.update(0.125)).toBe(true)
  expect(invalidate.mock.results.map(result => result.value)).toEqual([0, 0, 0, 4])
  expect(animation.update(0.25)).toBe(false)
  expect(animation.update(0)).toBe(false)
  expect(animation.playing).toBe(false)
  expect(invalidate).toHaveBeenCalledTimes(4)
})

it('only wakes a paused seek when a new frame is displayed', () => {
  const image = { width: 8, height: 4 }
  const sprite = new Sprite2D(image)
  const invalidate = vi.fn(() => sprite.frame?.x)
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(image, 2), { invalidate })
  animation.seek(0)
  expect(() => animation.seek(2)).toThrow(RangeError)
  expect(invalidate).not.toHaveBeenCalled()
  animation.seek(1)
  animation.play()
  for (const seconds of [-0.1, Number.NaN, Infinity]) {
    expect(animation.update(seconds)).toBe(false)
  }
  animation.pause()
  expect(animation.update(1)).toBe(false)
  animation.seek(1)
  expect(invalidate.mock.results.map(result => result.value)).toEqual([4, 4])
})

it('seeks by variable frame durations and resumes within the selected frame', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const durations = [0.125, 0.5, 0.375]
  const frames = sliceSpriteSheet(sprite.image, 3).map((frame, index) => ({ ...frame, duration: durations[index] }))
  const { ticker, callbacks, draw } = frameTicker()
  const changed = vi.fn()
  const animation = createSpriteAnimation(sprite, frames, { ticker, onFrameChange: changed })

  animation.seekProgress(0.375)
  animation.seekProgress(0.4375)
  expect(animation.currentFrame).toBe(1)
  expect(animation.playing).toBe(false)
  expect(callbacks.size).toBe(0)
  expect(changed).toHaveBeenCalledExactlyOnceWith(1)
  expect(ticker.invalidate).toHaveBeenCalledOnce()

  animation.play()
  draw(0.125)
  expect(sprite.frame?.x).toBe(4)
  draw(0.0625)
  expect(sprite.frame?.x).toBe(8)
})

it.each([true, false])('seeks to the reversed endpoints without firing playback events (loop %s)', (loop) => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 3)
  const onLoop = vi.fn()
  const onComplete = vi.fn()
  const animation = createSpriteAnimation(sprite, frames, { fps: 4, animationSpeed: -1, loop, onLoop, onComplete })
  animation.seekProgress(0)
  expect(sprite.frame?.x).toBe(8)
  animation.seekProgress(1 / 3)
  expect(sprite.frame?.x).toBe(4)
  animation.play()
  animation.seekProgress(1)
  expect(sprite.frame?.x).toBe(0)
  expect(animation.playing).toBe(true)
  animation.update(0)
  expect(onLoop).not.toHaveBeenCalled()
  expect(onComplete).not.toHaveBeenCalled()
  animation.update(0.125)
  expect(animation.playing).toBe(loop)
  expect(sprite.frame?.x).toBe(loop ? 8 : 0)
  expect(onLoop).toHaveBeenCalledTimes(loop ? 1 : 0)
  expect(onComplete).toHaveBeenCalledTimes(loop ? 0 : 1)
})

it('keeps the frame and its elapsed time after rejecting out-of-range progress', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const changed = vi.fn()
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { fps: 4, onFrameChange: changed })
  animation.play()
  animation.seekProgress(0.375)
  for (const progress of [-0.1, 1.1, NaN, Infinity]) {
    expect(() => animation.seekProgress(progress)).toThrow(RangeError)
  }
  expect(changed).not.toHaveBeenCalled()
  expect(animation.playing).toBe(true)
  animation.update(0.0625)
  expect(changed).toHaveBeenCalledExactlyOnceWith(1)
})

it.each(['frame', 'progress'] as const)('redraws after a reentrant %s seek changes the frame already drawn', (mode) => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const drawn: (number | undefined)[] = []
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), {
    invalidate() {
      drawn.push(sprite.frame?.x)
      if (animation.currentFrame === 1) {
        if (mode === 'frame') {
          animation.seek(2)
        }
        else {
          animation.seekProgress(1)
        }
      }
    },
  })
  animation.seek(1)
  expect(drawn).toEqual([4, 8])
  expect(animation.playing).toBe(false)
})

it('suppresses stale terminal notifications when the retired ticker seeks to a different frame', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  let animation: ReturnType<typeof createSpriteAnimation>
  const { ticker, draw, callbacks } = frameTicker(undefined, () => animation.seekProgress(0.5))
  const events: (number | string)[] = []
  animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), {
    ticker,
    fps: 4,
    loop: false,
    onFrameChange: frame => events.push(frame),
    onComplete: () => events.push('done'),
  })
  animation.play()
  draw(1)
  expect(events).toEqual([1])
  expect(callbacks.size).toBe(0)
  expect(animation.playing).toBe(false)
})

it.each(['pause', 'seek-end'] as const)('still notifies the terminal frame when the retired ticker reenters with %s', (action) => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  let animation: ReturnType<typeof createSpriteAnimation>
  const { ticker, draw } = frameTicker(undefined, () => {
    if (action === 'seek-end') {
      animation.seekProgress(1)
    }
    else {
      animation.pause()
    }
  })
  const events: (number | string)[] = []
  animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), {
    ticker,
    fps: 4,
    loop: false,
    onFrameChange: frame => events.push(frame),
    onComplete: () => events.push('done'),
  })
  animation.play()
  draw(1)
  expect(sprite.frame?.x).toBe(8)
  expect(events).toEqual(action === 'seek-end' ? [2] : [2, 'done'])
})

it('does not carry an undelivered terminal frame into a new play after cancellation throws', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const failure = new Error('ticker cancellation failed')
  let rejectCancel = true
  const { ticker, draw } = frameTicker(undefined, () => {
    if (rejectCancel) {
      rejectCancel = false
      throw failure
    }
  })
  const events: (number | string)[] = []
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), {
    ticker,
    fps: 4,
    loop: false,
    onFrameChange: frame => events.push(frame),
    onComplete: () => events.push('done'),
  })
  animation.play()
  expect(() => draw(1)).toThrow(failure)
  expect(sprite.frame?.x).toBe(8)
  expect(events).toEqual([])
  animation.play(2)
  draw(0.25)
  expect(events).toEqual(['done'])
})

it('does not recursively request frames when a custom redraw updates the animation synchronously', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  let requests = 0
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), {
    fps: 4,
    invalidate() {
      expect(animation.playing).toBe(true)
      if (++requests === 1) {
        animation.update(0)
      }
    },
  })
  animation.play()
  expect(requests).toBe(1)
  expect(animation.update(0.25)).toBe(true)
  expect(requests).toBe(2)
})

it('notifies only changed indices after committing the sprite and playback state', () => {
  const image = { width: 8, height: 2 }
  const sprite = new Sprite2D(image)
  const frames = sliceSpriteSheet(image, 4)
  const events: [index: number, sourceX: number | undefined, playing: boolean][] = []
  const animation = createSpriteAnimation(sprite, frames, {
    fps: 10,
    onFrameChange(index) {
      events.push([index, sprite.frame?.x, animation.playing])
    },
  })
  animation.play()
  animation.update(0.25)
  animation.update(0.01)
  animation.update(0.4)
  animation.seek(2)
  animation.pause()
  animation.seek(1)
  animation.play(3)
  animation.update(0.1)

  expect(events).toEqual([[2, 4, true], [1, 2, false], [3, 6, true], [0, 0, true]])
})

it('does not double-request a frame when the change handler seeks or keep ticking after it pauses', () => {
  const sprite = new Sprite2D({ width: 8, height: 2 })
  const invalidate = vi.fn(() => sprite.frame?.x)
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 4), {
    fps: 10,
    invalidate,
    onFrameChange(index) {
      if (index === 1) {
        animation.seek(2)
      }
      else if (index === 3) {
        animation.pause()
      }
    },
  })
  animation.play()
  expect(animation.update(0.1)).toBe(true)
  expect(animation.currentFrame).toBe(2)
  expect(animation.update(0.1)).toBe(true)
  expect(animation.currentFrame).toBe(3)
  expect(animation.playing).toBe(false)
  expect(invalidate.mock.results.map(result => result.value)).toEqual([0, 4])
})

it('waits for a frame-change handler to finish before a synchronous host redraw advances time', () => {
  const sprite = new Sprite2D({ width: 8, height: 2 })
  const events: number[] = []
  const drawn: (number | undefined)[] = []
  let advanceOnRedraw = false
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 4), {
    fps: 10,
    invalidate() {
      if (advanceOnRedraw) {
        animation.update(0.1)
      }
      drawn.push(sprite.frame?.x)
    },
    onFrameChange(index) {
      events.push(index)
      if (index === 1) {
        animation.seek(2)
        animation.pause()
      }
    },
  })
  animation.play()
  advanceOnRedraw = true
  expect(animation.update(0.1)).toBe(true)
  expect(events).toEqual([1, 2])
  expect(drawn).toEqual([0, 4])
  expect(animation.currentFrame).toBe(2)
  expect(animation.playing).toBe(false)
})

it('notifies the terminal frame before completion and respects restarting from a callback', () => {
  const sprite = new Sprite2D({ width: 6, height: 2 })
  const events: string[] = []
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), {
    fps: 10,
    loop: false,
    onFrameChange(index) {
      events.push(`frame:${index}:${animation.playing}:${sprite.frame?.x}`)
    },
    onComplete() {
      events.push('complete')
      animation.play(0)
    },
  })
  animation.play()
  expect(animation.update(0.4)).toBe(false)
  expect(events).toEqual(['frame:2:false:4', 'complete', 'frame:0:true:0'])
  expect(animation.currentFrame).toBe(0)
  expect(animation.playing).toBe(true)
})

it('reports the displayed frame after a completion callback starts another pass', () => {
  const image = { width: 8, height: 4 }
  const sprite = new Sprite2D(image)
  const invalidate = vi.fn()
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(image, 2), {
    fps: 2,
    loop: false,
    onComplete: () => animation.play(0),
    invalidate,
  })
  animation.play(1)
  expect(animation.update(0.5)).toBe(true)
  expect(animation.currentFrame).toBe(0)
  expect(animation.playing).toBe(true)
  expect(sprite.frame?.x).toBe(0)
  expect(invalidate).toHaveBeenCalledTimes(2)
})

it('wraps large accumulated time without walking the intervening loops', () => {
  const image = { width: 8, height: 2 }
  const sprite = new Sprite2D(image)
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(image, 4), { fps: 4 })
  animation.play(1)
  expect(animation.update(Number.NaN)).toBe(false)
  expect(animation.update(123_456.25)).toBe(true)
  expect(animation.currentFrame).toBe(2)
  expect(animation.update(0.5)).toBe(true)
  expect(animation.currentFrame).toBe(0)
  expect(sprite.frame).toEqual({ x: 0, y: 0, width: 2, height: 2 })
})

it('rejects incomplete grids or invalid durations instead of scheduling an unplayable clip', () => {
  const image = { width: 32, height: 32 }
  const sprite = new Sprite2D(image)
  expect(() => sliceSpriteSheet(image, 3)).toThrow(RangeError)
  expect(() => createSpriteAnimation(sprite, [])).toThrow(RangeError)
  expect(() => createSpriteAnimation(sprite, [{ duration: 0 }])).toThrow(RangeError)
  expect(() => createSpriteAnimation(sprite, [{ image }], { fps: Infinity })).toThrow(RangeError)
  expect(sprite.frame).toBeUndefined()
})

it('switches to a new image at the same index, retires the old clock, and starts the new clip from fresh time', () => {
  const image = { width: 8, height: 4 }
  const replacement = { width: 12, height: 4 }
  const sprite = new Sprite2D(image)
  const { ticker, callbacks, draw } = frameTicker()
  const frames = sliceSpriteSheet(replacement, 3).map(frame => ({ ...frame, image: replacement }))
  const displayed: [number, number, number | undefined][] = []
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(image, 2), {
    ticker,
    fps: 4,
    onFrameChange(frame) {
      displayed.push([frame, sprite.image.width, sprite.frame?.x])
    },
  })
  animation.play()
  draw(0.125)
  const retired = [...callbacks][0]!
  animation.setFrames(frames)
  expect(sprite.image).toBe(replacement)
  expect(animation.playing).toBe(false)
  expect(ticker.invalidate).toHaveBeenCalledOnce()
  expect(callbacks.size).toBe(0)
  animation.play()
  retired(1)
  draw(0.125)
  expect(animation.currentFrame).toBe(0)
  draw(0.125)
  expect(displayed).toEqual([[0, 12, 0], [1, 12, 4]])
})

it('plays a replacement directly from its chosen frame without reporting frame zero or advancing a retired subscription', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const original = sliceSpriteSheet(sprite.image, 2)
  const replacement = { width: 12, height: 4 }
  const frames = sliceSpriteSheet(replacement, 3).map(frame => ({ ...frame, image: replacement }))
  const displayed: [number, boolean, number | undefined][] = []
  const animation = createSpriteAnimation(sprite, original, {
    ticker,
    fps: 4,
    loop: false,
    onFrameChange(frame) {
      displayed.push([frame, animation.playing, sprite.frame?.x])
    },
  })
  animation.play()
  draw(0.125)
  const retired = [...callbacks][0]!
  animation.playFrames(frames, 1)
  expect(displayed).toEqual([[1, true, 4]])
  expect(sprite.image).toBe(replacement)
  expect(callbacks.size).toBe(1)
  expect(retired(1)).toBe(false)
  expect(() => animation.playFrames(original, 2)).toThrow(RangeError)
  draw(0.25)
  expect(displayed).toEqual([[1, true, 4], [2, true, 8]])
  draw(0.25)
  expect(animation.playing).toBe(false)
  expect(callbacks.size).toBe(0)
})

it('starts a replacement backwards and lets a nested replacement own the only live subscription', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const frames = sliceSpriteSheet(sprite.image, 3)
  const walking = frames.slice(0, 2)
  const seen: number[] = []
  const animation = createSpriteAnimation(sprite, frames, {
    ticker,
    fps: 4,
    animationSpeed: -1,
    onFrameChange(index) {
      seen.push(index)
      if (index === 2) {
        animation.playFrames(walking)
      }
    },
  })
  animation.playFrames(frames)
  expect(seen).toEqual([2, 1])
  expect(callbacks.size).toBe(1)
  draw(0.25)
  expect(seen).toEqual([2, 1, 0])
})

it('reports a replacement once when retiring its ticker replays the same selected frame', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const original = sliceSpriteSheet(sprite.image, 2)
  const replacement = [{}, { image: { width: 12, height: 4 } }]
  let animation: ReturnType<typeof createSpriteAnimation>
  const { ticker, callbacks } = frameTicker(undefined, () => animation.playFrames(replacement, 1))
  const changed = vi.fn()
  animation = createSpriteAnimation(sprite, original, { ticker, onFrameChange: changed })
  animation.play()
  animation.playFrames(replacement, 1)
  expect(changed).toHaveBeenCalledExactlyOnceWith(1)
  expect(sprite.image).toBe(replacement[1]!.image)
  expect(callbacks.size).toBe(1)
})

it.each([false, true])('propagates a cancellation error without orphaning playback (nested replacement %s)', (nested) => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const original = sliceSpriteSheet(sprite.image, 2)
  const requested = [{ image: { width: 12, height: 4 } }]
  const winner = [{ image: { width: 16, height: 4 } }]
  const failure = new Error('old frame cancellation failed')
  let animation: ReturnType<typeof createSpriteAnimation>
  const { ticker, callbacks } = frameTicker(undefined, () => {
    if (nested) {
      animation.playFrames(winner)
    }
    throw failure
  })
  animation = createSpriteAnimation(sprite, original, { ticker })
  animation.play()
  expect(() => animation.playFrames(requested)).toThrow(failure)
  expect(animation.playing).toBe(nested)
  expect(callbacks.size).toBe(nested ? 1 : 0)
  expect(sprite.image).toBe((nested ? winner : requested)[0]!.image)
})

it('does not redraw twice when retiring a ticker seeks into a stopped replacement', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const original = sliceSpriteSheet(sprite.image, 2)
  let animation: ReturnType<typeof createSpriteAnimation>
  const { ticker } = frameTicker(undefined, () => animation.seek(1))
  const changed = vi.fn()
  animation = createSpriteAnimation(sprite, original, { ticker, onFrameChange: changed })
  animation.play()
  animation.setFrames(original.slice())
  expect(animation.playing).toBe(false)
  expect(changed).toHaveBeenCalledExactlyOnceWith(1)
  expect(ticker.invalidate).toHaveBeenCalledOnce()
})

it('displays only the selected replacement frame when frozen and resumes from it', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 3)
  const { ticker, callbacks, draw } = frameTicker()
  const changed = vi.fn()
  const animation = createSpriteAnimation(sprite, frames, { ticker, fps: 4, animationSpeed: 0, onFrameChange: changed })
  animation.playFrames(frames, 1)
  expect(changed).toHaveBeenCalledExactlyOnceWith(1)
  expect(ticker.invalidate).toHaveBeenCalledOnce()
  expect(callbacks.size).toBe(0)
  animation.animationSpeed = 1
  draw(10)
  expect(animation.currentFrame).toBe(1)
  draw(0.25)
  expect(animation.currentFrame).toBe(2)
})

it('rejects a bad replacement without changing reverse playback, then reuses the local clock for a valid clip', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const { ticker, callbacks, draw } = frameTicker()
  const frames = sliceSpriteSheet(sprite.image, 3)
  const animation = createSpriteAnimation(sprite, frames, { ticker, fps: 4, animationSpeed: -1 })
  animation.play()
  draw(0.125)
  expect(() => animation.setFrames([])).toThrow(RangeError)
  expect(() => animation.setFrames([{ duration: 0.001 }, { duration: 1e20 }])).toThrow(RangeError)
  expect(animation.playing).toBe(true)
  expect(callbacks.size).toBe(1)
  draw(0.125)
  expect(animation.currentFrame).toBe(1)
  animation.setFrames(frames.slice(0, 2))
  expect(animation.currentFrame).toBe(0)
  expect(animation.animationSpeed).toBe(-1)
  animation.play()
  expect(animation.currentFrame).toBe(1)
  draw(0.25)
  expect(animation.currentFrame).toBe(0)
})

it.each(['setFrames', 'playFrames'] as const)('does not complete a retired sequence when its terminal callback uses %s', (replace) => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 2)
  const other = { width: 5, height: 7 }
  const completed = vi.fn()
  const { ticker, callbacks, draw } = frameTicker()
  const observed: number[] = []
  const animation = createSpriteAnimation(sprite, frames, {
    ticker,
    fps: 4,
    loop: false,
    onComplete: completed,
    onFrameChange(frame) {
      observed.push(frame)
      if (frame === 1) {
        if (replace === 'playFrames') {
          animation.playFrames([{ image: other }])
        }
        else {
          animation.setFrames([{ image: other }])
          animation.play()
        }
      }
    },
  })
  animation.play()
  draw(0.5)
  expect(observed).toEqual([1, 0])
  expect(sprite.image).toBe(other)
  expect(completed).not.toHaveBeenCalled()
  expect(callbacks.size).toBe(1)
  draw(0.25)
  expect(completed).toHaveBeenCalledOnce()
  expect(callbacks.size).toBe(0)
})

it('flushes a replacement requested after the old image was drawn during synchronous invalidation', () => {
  const original = { width: 8, height: 4 }
  const replacement = { width: 4, height: 5 }
  const sprite = new Sprite2D(original)
  const drawn: number[] = []
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(original, 2), {
    invalidate() {
      drawn.push(sprite.image.width)
      if (sprite.image === original) {
        animation.setFrames([{ image: replacement }])
      }
    },
  })
  animation.play()
  expect(drawn).toEqual([8, 4])
  expect(animation.playing).toBe(false)
})

it('does not report a changed frame after a complete callback resets the same one-frame sequence', () => {
  const sprite = new Sprite2D({ width: 4, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 1)
  const animation = createSpriteAnimation(sprite, frames, {
    fps: 4,
    loop: false,
    onComplete() {
      animation.setFrames(frames)
    },
  })
  animation.play()
  expect(animation.update(0.25)).toBe(false)
  expect(animation.playing).toBe(false)
  expect(animation.currentFrame).toBe(0)
})

it('reports the displayed frame on wrap and coalesces multiple skipped cycles even if the frame is unchanged', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const events: string[] = []
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 3), {
    fps: 4,
    onFrameChange: index => events.push(`frame:${index}`),
    onLoop: () => events.push(`loop:${sprite.frame?.x}`),
  })
  animation.play(2)
  expect(animation.update(0.25)).toBe(true)
  expect(animation.update(2.25)).toBe(false)
  animation.seek(1)
  animation.pause()
  animation.update(3)
  expect(events).toEqual(['frame:2', 'frame:0', 'loop:0', 'loop:0', 'frame:1'])
})

it('reports a reverse wrap only after the authored last interval has elapsed', () => {
  const sprite = new Sprite2D({ width: 12, height: 4 })
  const onLoop = vi.fn(() => sprite.frame?.x)
  const frames = sliceSpriteSheet(sprite.image, 2).map((frame, index) => ({
    ...frame,
    duration: index === 0 ? 0.125 : 0.375,
  }))
  const animation = createSpriteAnimation(sprite, frames, { animationSpeed: -1, onLoop })
  animation.play()
  animation.update(0.375)
  expect(sprite.frame?.x).toBe(0)
  expect(onLoop).not.toHaveBeenCalled()
  animation.animationSpeed = 0
  animation.update(20)
  animation.animationSpeed = -1
  animation.update(0.125)
  expect(onLoop.mock.results.map(result => result.value)).toEqual([6])
})

it.each(['pause', 'restart', 'seek', 'freeze', 'thaw', 'replace'] as const)('does not dispatch the retiring loop if a frame handler chooses to %s', (action) => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 2)
  const onLoop = vi.fn()
  const animation = createSpriteAnimation(sprite, frames, {
    fps: 4,
    onLoop,
    onFrameChange(index) {
      if (index !== 0 || !animation.playing) {
        return
      }
      if (action === 'pause') {
        animation.pause()
      }
      else if (action === 'restart') {
        animation.pause()
        animation.play(1)
      }
      else if (action === 'seek') {
        animation.seek(1)
      }
      else if (action === 'freeze' || action === 'thaw') {
        animation.animationSpeed = 0
        if (action === 'thaw') {
          animation.animationSpeed = 1
        }
      }
      else {
        animation.setFrames(frames.slice(0, 1))
      }
    },
  })
  animation.play(1)
  animation.update(0.25)
  expect(animation.currentFrame).toBe(action === 'restart' || action === 'seek' ? 1 : 0)
  expect(onLoop).not.toHaveBeenCalled()
})

it('notifies a single-frame loop once for an overflowing finite step, but never notifies a one-shot clip', () => {
  const sprite = new Sprite2D({ width: 4, height: 4 })
  const frames = sliceSpriteSheet(sprite.image, 1)
  const onLoop = vi.fn()
  const onComplete = vi.fn()
  const looping = createSpriteAnimation(sprite, frames, { fps: 1, animationSpeed: Number.MAX_VALUE, onLoop })
  looping.play()
  expect(looping.update(1)).toBe(false)
  expect(onLoop).toHaveBeenCalledOnce()
  const once = createSpriteAnimation(sprite, frames, { fps: 1, loop: false, onComplete, onLoop })
  once.play()
  once.update(1)
  expect(onComplete).toHaveBeenCalledOnce()
  expect(onLoop).toHaveBeenCalledOnce()
})

it('notifies a reverse time boundary reached by a positive tick without scaling to a nonzero step', () => {
  const sprite = new Sprite2D({ width: 8, height: 4 })
  const onLoop = vi.fn()
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), { fps: 4, onLoop })
  animation.play(0)
  animation.animationSpeed = -Number.MIN_VALUE
  expect(animation.update(0)).toBe(false)
  expect(onLoop).not.toHaveBeenCalled()
  expect(animation.update(0.00025)).toBe(true)
  expect(animation.currentFrame).toBe(1)
  expect(onLoop).toHaveBeenCalledOnce()
})

it('preserves the redraw from a completion-only callback before it throws', () => {
  const sprite = new Sprite2D({ width: 4, height: 4 })
  const drawn: number[] = []
  const failure = new Error('completion')
  const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 1), {
    fps: 4,
    loop: false,
    invalidate() {
      drawn.push(sprite.image.width)
    },
    onComplete() {
      animation.setFrames([{ image: { width: 8, height: 4 } }])
      throw failure
    },
  })
  animation.play()
  expect(() => animation.update(0.25)).toThrow(failure)
  expect(drawn).toEqual([4, 8])
})
