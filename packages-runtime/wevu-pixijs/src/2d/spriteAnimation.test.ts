import { expect, it, vi } from 'vitest'
import { createSpriteAnimation, sliceSpriteSheet, Sprite2D } from './index'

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
