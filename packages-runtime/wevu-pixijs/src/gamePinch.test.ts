import { describe, expect, it, vi } from 'vitest'
import { createDragGesture, createPinchGesture } from './game'

const a = { pointerId: 0, x: 0, y: 6 }
const b = { pointerId: 3, x: 10, y: 6 }

describe('createPinchGesture', () => {
  it('reports one absolute scale for the updated pair regardless of contact order', () => {
    const onPinch = vi.fn()
    const input = createPinchGesture({ onPinch })
    input({ kind: 'start', touches: [a, b], changedTouches: [a, b] })
    const movedA = { ...a, x: 30, y: 24 }
    const movedB = { ...b, x: 40, y: 24 }
    input({ kind: 'move', touches: [movedB, movedA], changedTouches: [movedA, movedB] })
    const spread = { ...movedB, x: 50 }
    input({ kind: 'move', touches: [movedA, spread], changedTouches: [spread] })
    input({ kind: 'move', touches: [movedA, movedB], changedTouches: [movedB] })
    expect(onPinch.mock.calls).toEqual([[1, 35, 24], [2, 40, 24], [1, 35, 24]])
  })

  it('cancels the pending single tap and does not hand off the pair to another finger', () => {
    const onTap = vi.fn()
    const onDrag = vi.fn()
    const onPinch = vi.fn()
    const input = createPinchGesture({ singleInput: createDragGesture({ onDrag, onTap }), onPinch })
    const c = { pointerId: 7, x: 100, y: 12 }
    input({ kind: 'start', touches: [a], changedTouches: [a] })
    input({ kind: 'start', touches: [a, b], changedTouches: [b] })
    input({ kind: 'start', touches: [a, b, c], changedTouches: [c] })
    const movedC = { ...c, x: 140 }
    input({ kind: 'move', touches: [a, b, movedC], changedTouches: [movedC] })
    input({ kind: 'end', touches: [a, movedC], changedTouches: [b] })
    const movedA = { ...a, x: 50 }
    input({ kind: 'move', touches: [movedA, movedC], changedTouches: [movedA] })
    input({ kind: 'end', touches: [movedC], changedTouches: [movedA] })
    input({ kind: 'cancel', touches: [], changedTouches: [movedC] })
    expect(onPinch).not.toHaveBeenCalled()
    expect(onDrag).not.toHaveBeenCalled()
    expect(onTap).not.toHaveBeenCalled()
    input({ kind: 'start', touches: [a], changedTouches: [a] })
    input({ kind: 'end', touches: [], changedTouches: [a] })
    expect(onTap.mock.calls).toEqual([[0, 6, 0]])
  })

  it('waits for a nonzero initial spread and accepts a fresh pair after cancellation', () => {
    const onPinchStart = vi.fn()
    const onPinch = vi.fn()
    const input = createPinchGesture({ onPinch, onPinchStart })
    const overlapping = { ...b, x: a.x }
    input({ kind: 'start', touches: [a, overlapping], changedTouches: [a, overlapping] })
    input({ kind: 'move', touches: [a, overlapping], changedTouches: [overlapping] })
    expect(onPinch).not.toHaveBeenCalled()
    input({ kind: 'move', touches: [a, b], changedTouches: [b] })
    input({ kind: 'cancel', touches: [], changedTouches: [a, b] })
    input({ kind: 'start', touches: [a, b], changedTouches: [a, b] })
    const spread = { ...b, x: 25 }
    input({ kind: 'move', touches: [a, spread], changedTouches: [spread] })
    expect(onPinchStart).toHaveBeenCalledTimes(2)
    expect(onPinch.mock.calls).toEqual([[1, 5, 6], [2.5, 12.5, 6]])
  })
})
