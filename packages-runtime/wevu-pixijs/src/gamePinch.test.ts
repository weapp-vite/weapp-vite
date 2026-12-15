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

  it('includes an ending finger in the final scale and never hands the gesture off', () => {
    const onPinch = vi.fn()
    const singleInput = vi.fn()
    const input = createPinchGesture({ onPinch, singleInput })
    const c = { pointerId: 7, x: 40, y: 6 }
    input({ kind: 'start', touches: [a, b, c], changedTouches: [a, b, c] })
    input({ kind: 'end', touches: [a, b], changedTouches: [c] })
    input({ kind: 'end', touches: [a], changedTouches: [{ ...b, x: 20 }] })
    input({ kind: 'move', touches: [{ ...a, x: 15 }], changedTouches: [{ ...a, x: 15 }] })
    input({ kind: 'end', touches: [], changedTouches: [a] })
    expect(onPinch.mock.calls).toEqual([[2, 10, 6]])
    expect(singleInput).not.toHaveBeenCalled()
  })

  it('uses both release coordinates to finish a twist, without duplicating an unchanged release or reporting cancellation', () => {
    const onTransform = vi.fn()
    const input = createPinchGesture({ onTransform })
    const raised = { ...a, x: 5, y: -4 }
    const lowered = { ...b, x: 5, y: 16 }
    input({ kind: 'start', touches: [a, b], changedTouches: [a, b] })
    input({ kind: 'end', touches: [], changedTouches: [lowered, raised] })
    expect(onTransform.mock.calls).toEqual([[2, 5, 6, Math.PI / 2]])

    input({ kind: 'start', touches: [a, b], changedTouches: [a, b] })
    input({ kind: 'move', touches: [raised, lowered], changedTouches: [raised, lowered] })
    input({ kind: 'end', touches: [], changedTouches: [raised, lowered] })
    input({ kind: 'start', touches: [a, b], changedTouches: [a, b] })
    input({ kind: 'cancel', touches: [], changedTouches: [raised, lowered] })
    expect(onTransform.mock.calls).toEqual([[2, 5, 6, Math.PI / 2], [2, 5, 6, Math.PI / 2]])
  })

  it('keeps the legacy pinch callback when passed shared options with extra handlers', () => {
    const options = { onPinch: vi.fn(), onTransform: vi.fn() }
    const input = createPinchGesture(options)
    const moved = { ...b, x: 20, y: a.y + 15 }
    input({ kind: 'start', touches: [a, b], changedTouches: [a, b] })
    input({ kind: 'move', touches: [a, moved], changedTouches: [moved] })
    expect(options.onPinch.mock.calls).toEqual([[2.5, 10, 13.5]])
    expect(options.onTransform).not.toHaveBeenCalled()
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

  it('combines scale and the short signed twist without changing the tracked pair', () => {
    const onTransform = vi.fn<(scale: number, x: number, y: number, delta: number) => void>()
    const input = createPinchGesture({ onTransform })
    function point(degrees: number, radius: number) {
      const angle = degrees * Math.PI / 180
      return { ...b, x: a.x + radius * Math.cos(angle), y: a.y + radius * Math.sin(angle) }
    }
    const before = point(175, 10)
    const after = point(-175, 20)
    input({ kind: 'start', touches: [a, before], changedTouches: [a, before] })
    input({ kind: 'move', touches: [after, a], changedTouches: [after] })
    input({ kind: 'move', touches: [a, before], changedTouches: [before] })
    expect(onTransform).toHaveBeenCalledTimes(2)
    const [scale, x, y, clockwise] = onTransform.mock.calls[0]!
    const [restoredScale, , , counterclockwise] = onTransform.mock.calls[1]!
    expect(scale).toBeCloseTo(2)
    expect(x).toBeCloseTo((a.x + after.x) / 2)
    expect(y).toBeCloseTo((a.y + after.y) / 2)
    expect(clockwise).toBeCloseTo(Math.PI / 18)
    expect(restoredScale).toBeCloseTo(1)
    expect(counterclockwise).toBeCloseTo(-Math.PI / 18)
  })

  it('restarts angle tracking after coincident points, ignores other touches, and resets on cancellation', () => {
    const onTransform = vi.fn()
    const input = createPinchGesture({ onTransform })
    const c = { pointerId: 7, x: 12, y: 35 }
    const overlapping = { ...b, x: a.x }
    const vertical = { ...b, x: a.x, y: a.y + 10 }
    input({ kind: 'start', touches: [a, b], changedTouches: [a, b] })
    input({ kind: 'start', touches: [a, b, c], changedTouches: [c] })
    input({ kind: 'move', touches: [a, b, c], changedTouches: [c] })
    input({ kind: 'move', touches: [a, overlapping, c], changedTouches: [overlapping] })
    input({ kind: 'move', touches: [a, vertical, c], changedTouches: [vertical] })
    input({ kind: 'cancel', touches: [a, c], changedTouches: [vertical] })
    input({ kind: 'move', touches: [{ ...a, x: 5 }, c], changedTouches: [{ ...a, x: 5 }] })
    input({ kind: 'cancel', touches: [], changedTouches: [a, c] })
    input({ kind: 'start', touches: [a, vertical], changedTouches: [a, vertical] })
    input({ kind: 'move', touches: [b, a], changedTouches: [b] })
    expect(onTransform.mock.calls).toEqual([
      [0, 0, 6, 0],
      [1, 0, 11, 0],
      [1, 5, 6, -Math.PI / 2],
    ])
  })
})
