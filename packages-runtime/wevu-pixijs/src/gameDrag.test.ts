import { describe, expect, it, vi } from 'vitest'
import { createDragGesture } from './game'

describe('createDragGesture', () => {
  it('treats a jittering press as one tap on release', () => {
    const onDrag = vi.fn()
    const onTap = vi.fn()
    const input = createDragGesture({ onDrag, onTap })
    input('start', 20, 30, 0)
    input('move', 21, 35, 0)
    expect(onTap).not.toHaveBeenCalled()
    input('end', 22, 34, 0)
    input('end', 22, 34, 0)
    expect(onTap.mock.calls).toEqual([[22, 34, 0]])
    expect(onDrag).not.toHaveBeenCalled()
  })

  it('counts accumulated movement up to the threshold, then only emits new movement', () => {
    const onDrag = vi.fn()
    const onTap = vi.fn()
    const input = createDragGesture({ threshold: 5, onDrag, onTap })
    input('start', 10, 20, 1)
    input('move', 12, 23, 1)
    expect(onDrag).not.toHaveBeenCalled()
    input('move', 13, 24, 1)
    input('move', 15, 25, 1)
    input('move', 15, 25, 1)
    input('end', 10, 20, 1)
    expect(onDrag.mock.calls).toEqual([[3, 4, 1], [2, 1, 1], [-5, -5, 1]])
    expect(onTap).not.toHaveBeenCalled()
  })

  it('ignores a second contact and drops canceled movement and release', () => {
    const onDrag = vi.fn()
    const onTap = vi.fn()
    const input = createDragGesture({ onDrag, onTap })
    input('start', 60, 80, 10)
    input('start', 110, 120, 11)
    input('move', 200, 120, 11)
    input('cancel', 200, 120, 11)
    input('move', 71, 80, 10)
    input('cancel', 190, 125, 10)
    input('end', 190, 125, 10)
    input('end', 200, 120, 11)
    input('start', 150, 160, 10)
    input('end', 150, 161, 10)
    expect(onDrag.mock.calls).toEqual([[11, 0, 10]])
    expect(onTap.mock.calls).toEqual([[150, 161, 10]])
  })

  it('handles a missing move before release and still allows a stationary tap at threshold zero', () => {
    const onDrag = vi.fn()
    const onTap = vi.fn()
    const input = createDragGesture({ threshold: 0, onDrag, onTap })
    input('start', 10, 20, 4)
    input('end', 11, 20, 4)
    input('start', 30, 40, 5)
    input('end', 30, 40, 5)
    expect(onDrag.mock.calls).toEqual([[1, 0, 4]])
    expect(onTap.mock.calls).toEqual([[30, 40, 5]])
  })

  it.each([-1, Infinity, NaN])('rejects an invalid drag threshold of %s', (threshold) => {
    expect(() => createDragGesture({ threshold, onDrag: vi.fn() })).toThrow(RangeError)
  })
})
