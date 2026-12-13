import type { SpriteAnimationTicker2D } from './spriteAnimation'
import { expect, it, vi } from 'vitest'
import { createSpriteAnimation, sliceSpriteSheet, Sprite2D } from './index'

function frameTicker(onRegister?: () => void) {
  const callbacks = new Set<Parameters<SpriteAnimationTicker2D['onFrame']>[0]>()
  const ticker: SpriteAnimationTicker2D = {
    onFrame(update) {
      callbacks.add(update)
      onRegister?.()
      return () => {
        callbacks.delete(update)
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
