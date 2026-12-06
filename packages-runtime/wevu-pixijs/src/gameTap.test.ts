import { describe, expect, it, vi } from 'vitest'
import { createTapGesture } from './game'

describe('createTapGesture', () => {
  it('activates only on matching release and keeps contacts separate', () => {
    const onTap = vi.fn()
    const input = createTapGesture({
      pick(x) {
        if (x < 0 || x >= 20) {
          return undefined
        }
        return x < 10 ? 0 : 1
      },
      onTap,
    })
    input('start', 9, 10, 3)
    input('start', 12, 10, 5)
    input('start', -1, 10, 7)
    input('start', 13, 10, 9)
    expect(onTap).not.toHaveBeenCalled()
    input('end', 7, 12, 5)
    input('end', 4, 10, 7)
    input('end', 14, 11, 9)
    input('end', 8, 11, 3)
    input('end', 8, 11, 3)
    expect(onTap.mock.calls).toEqual([[1, 14, 11, 9], [0, 8, 11, 3]])
  })

  it('disarms a drag at the threshold even when it returns, and canceled IDs can be reused', () => {
    const onTap = vi.fn()
    const input = createTapGesture({ pick: () => 'tile', onTap, threshold: 5 })
    input('start', 10, 10, 1)
    input('move', 13, 14, 1)
    input('move', 10, 10, 1)
    input('end', 10, 10, 1)
    input('start', 20, 20, 1)
    input('cancel', 20, 20, 1)
    input('end', 20, 20, 1)
    input('start', 30, 30, 1)
    input('end', 33, 34, 1)
    input('start', 30, 30, 1)
    input('end', 32, 33, 1)
    expect(onTap.mock.calls).toEqual([['tile', 32, 33, 1]])
  })

  it('supports stationary-only and target-only activation policies', () => {
    const onTap = vi.fn()
    const fixed = createTapGesture({ pick: () => true, onTap, threshold: 0 })
    fixed('start', 5, 4, 1)
    fixed('end', 5, 5, 1)
    fixed('start', 5, 4, 2)
    fixed('end', 5, 4, 2)
    const sameTarget = createTapGesture({ pick: () => 'world', onTap, threshold: Infinity })
    sameTarget('start', 20, 30, 1)
    sameTarget('move', 240, 300, 1)
    sameTarget('end', 250, 310, 1)
    expect(onTap.mock.calls).toEqual([[true, 5, 4, 2], ['world', 250, 310, 1]])
  })

  it('does not activate when a custom picker synchronously cancels that contact', () => {
    const onTap = vi.fn()
    let cancel = false
    const input = createTapGesture<string>({
      pick(x, y, id) {
        if (cancel) {
          input('cancel', x, y, id)
        }
        return 'menu'
      },
      onTap,
    })
    cancel = true
    input('start', 4, 4, 1)
    cancel = false
    input('end', 4, 4, 1)
    input('start', 4, 4, 1)
    cancel = true
    input('end', 4, 4, 1)
    cancel = false
    input('start', 4, 4, 1)
    input('end', 4, 4, 1)
    expect(onTap.mock.calls).toEqual([['menu', 4, 4, 1]])
  })

  it('remembers a threshold crossing while the initial target is being picked', () => {
    const onTap = vi.fn()
    let startedDragging = false
    const input = createTapGesture<string>({
      pick() {
        if (!startedDragging) {
          startedDragging = true
          input('move', 20, 0, 1)
        }
        return 'button'
      },
      onTap,
    })
    input('start', 0, 0, 1)
    input('end', 0, 0, 1)
    input('start', 0, 0, 1)
    input('end', 0, 0, 1)
    expect(onTap.mock.calls).toEqual([['button', 0, 0, 1]])
  })

  it.each([-1, -Infinity, NaN])('rejects a negative or invalid threshold of %s', (threshold) => {
    expect(() => createTapGesture({ threshold, pick: () => 'tile', onTap: vi.fn() })).toThrow(RangeError)
  })
})
