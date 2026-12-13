import { describe, expect, it, vi } from 'vitest'
import { createSwipeGesture } from './gameSwipe'

describe('createSwipeGesture', () => {
  it.each([
    [-24, 6, 'left'],
    [48, -8, 'right'],
    [11, -31, 'up'],
    [-9, 24, 'down'],
    [32, -32, 'right'],
  ] as const)('detects %s,%s as %s only at release', (dx, dy, direction) => {
    const onSwipe = vi.fn()
    const input = createSwipeGesture({ onSwipe })
    input('start', 10, 20, 5)
    input('move', 10 + dx, 20 + dy, 5)
    expect(onSwipe).not.toHaveBeenCalled()
    input('end', 10 + dx, 20 + dy, 5)
    input('end', 10 + dx, 20 + dy, 5)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(direction, 5)
  })

  it('uses the terminal position even without move and ignores paths that return near the start', () => {
    const onSwipe = vi.fn()
    const input = createSwipeGesture({ onSwipe, threshold: 16 })
    input('start', 2, 4, 0)
    input('move', 80, 4, 0)
    input('end', 17, 19, 0)
    expect(onSwipe).not.toHaveBeenCalled()
    input('start', 2, 4, 0)
    input('end', 2, 20, 0)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('down', 0)
  })

  it('does not promote a second pointer or complete a canceled one', () => {
    const onSwipe = vi.fn()
    const input = createSwipeGesture({ onSwipe })
    input('start', 20, 20, 1)
    input('start', 45, 45, 2)
    input('end', 130, 45, 2)
    input('start', 45, 45, 2)
    input('cancel', 100, 150, 1)
    input('end', 100, 150, 1)
    input('end', 100, 150, 2)
    expect(onSwipe).not.toHaveBeenCalled()
    input('start', 45, 45, 2)
    input('end', 10, 45, 2)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('left', 2)
  })

  it('discards invalid coordinates and does not strand the gesture', () => {
    const onSwipe = vi.fn()
    const input = createSwipeGesture({ onSwipe })
    input('start', 0, 0, NaN)
    input('start', Infinity, 0, 2)
    input('start', 0, 0, 0)
    input('end', Infinity, 30, 0)
    input('start', 0, 0, 0)
    input('end', 0, -24, 0)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('up', 0)
  })

  it('clears a held swipe on an application reset and accepts the next press', () => {
    const onSwipe = vi.fn()
    const input = createSwipeGesture({ onSwipe })
    input('start', 50, 50, 5)
    input.reset()
    input('end', 100, 50, 5)
    expect(onSwipe).not.toHaveBeenCalled()
    input('start', 50, 50, 5)
    input('end', 100, 50, 5)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('right', 5)
  })

  it.each([0, -1, Infinity, NaN])('rejects an invalid threshold of %s', (threshold) => {
    expect(() => createSwipeGesture({ threshold, onSwipe: vi.fn() })).toThrow(RangeError)
  })
})
