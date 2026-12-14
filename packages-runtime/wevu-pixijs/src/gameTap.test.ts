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

  it('pairs press feedback across independent pointers, dragging, dismissal and a matching tap', () => {
    const events: unknown[][] = []
    const input = createTapGesture({
      threshold: 5,
      pick: x => x < 0 ? undefined : x < 10 ? 'left' : 'right',
      onPressChange: (...event) => events.push(event),
      onTap: (target, x, y, id) => events.push(['tap', target, x, y, id]),
    })
    input('start', -1, 2, 0)
    input('start', 4, 2, 1)
    input('start', 15, 2, 2)
    input('start', 9, 2, 3)
    input('move', 4, 7, 1)
    input('move', 4, 2, 1)
    input('end', 4, 2, 1)
    input('end', 10, 2, 3)
    input('cancel', 15, 2, 2)
    input('end', 15, 2, 2)
    input('start', 15, 2, 2)
    input('end', 16, 2, 2)
    expect(events).toEqual([
      ['left', true, 1],
      ['right', true, 2],
      ['left', true, 3],
      ['left', false, 1],
      ['left', false, 3],
      ['right', false, 2],
      ['right', true, 2],
      ['right', false, 2],
      ['tap', 'right', 16, 2, 2],
    ])
  })

  it('does not confirm an old release if press feedback synchronously replaces the touch', () => {
    const events: unknown[][] = []
    let replace = true
    const input = createTapGesture({
      pick: () => 'button',
      onPressChange(target, pressed, id) {
        events.push([target, pressed, id])
        if (!pressed && replace) {
          replace = false
          input('cancel', 10, 10, id)
          input('start', 20, 20, id)
        }
      },
      onTap: (target, x, y, id) => events.push(['tap', target, x, y, id]),
    })
    input('start', 10, 10, 1)
    input('end', 10, 10, 1)
    input('end', 21, 20, 1)
    expect(events).toEqual([
      ['button', true, 1],
      ['button', false, 1],
      ['button', true, 1],
      ['button', false, 1],
      ['tap', 'button', 21, 20, 1],
    ])
  })

  it('checks the release against pressed bounds and clears visual feedback before confirming', () => {
    let pressed = false
    const onTap = vi.fn(() => expect(pressed).toBe(false))
    const input = createTapGesture({
      pick: x => x < (pressed ? 4 : 10) ? 'button' : undefined,
      onPressChange(_, next) { pressed = next },
      onTap,
    })
    input('start', 2, 0, 1)
    input('end', 6, 0, 1)
    expect(pressed).toBe(false)
    expect(onTap).not.toHaveBeenCalled()
    input('start', 2, 0, 2)
    input('end', 3, 0, 2)
    expect(onTap).toHaveBeenCalledExactlyOnceWith('button', 3, 0, 2)
  })

  it('clears feedback after a failed press and preserves the original error', () => {
    const original = new Error('press callback failed')
    const onTap = vi.fn()
    const feedback: boolean[] = []
    let fail = true
    const input = createTapGesture({
      pick: () => 'button',
      onPressChange(_, pressed) {
        feedback.push(pressed)
        if (fail) {
          throw pressed ? original : new Error('cleanup callback failed')
        }
      },
      onTap,
    })
    expect(() => input('start', 0, 0, 1)).toThrow(original)
    input('end', 0, 0, 1)
    expect(feedback).toEqual([true, false])
    expect(onTap).not.toHaveBeenCalled()
    fail = false
    input('start', 0, 0, 1)
    input('end', 0, 0, 1)
    expect(onTap).toHaveBeenCalledOnce()
  })

  it('ignores a second synchronous release during feedback without dropping the original tap', () => {
    const onTap = vi.fn()
    const input = createTapGesture({
      pick: () => 'button',
      onPressChange(_, pressed, id) {
        if (!pressed) {
          input('end', 0, 0, id)
        }
      },
      onTap,
    })
    input('start', 0, 0, 1)
    input('end', 0, 0, 1)
    expect(onTap).toHaveBeenCalledExactlyOnceWith('button', 0, 0, 1)
  })

  it.each([-1, -Infinity, NaN])('rejects a negative or invalid threshold of %s', (threshold) => {
    expect(() => createTapGesture({ threshold, pick: () => 'tile', onTap: vi.fn() })).toThrow(RangeError)
  })
})
