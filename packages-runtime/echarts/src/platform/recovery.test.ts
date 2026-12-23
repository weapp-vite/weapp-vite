import { expect, it, vi } from 'vitest'
import { createRecoveryGate, observeContextLoss } from './recovery'

it('limits repeated failures per chart without retrying a cancelled or over-budget mount', () => {
  vi.useFakeTimers()
  try {
    const first = createRecoveryGate()
    const second = createRecoveryGate()
    expect(first(new RangeError('pixel budget'))).toBe(false)
    expect(first(Object.assign(new Error('cancelled'), { name: 'AbortError' }))).toBe(false)
    expect(first(new Error('load'))).toBe(true)
    expect(first(new Error('paint'))).toBe(false)
    expect(second(new Error('paint'))).toBe(true)
    vi.advanceTimersByTime(9999)
    expect(first(new Error('paint'))).toBe(false)
    vi.advanceTimersByTime(1)
    expect(first(new Error('context lost'))).toBe(true)
  }
  finally {
    vi.useRealTimers()
  }
})

it('detaches only the old canvas listener when the native node changes', () => {
  const node = Object.assign(new EventTarget(), { width: 1, height: 1, getContext: () => ({} as CanvasRenderingContext2D) })
  const first = vi.fn()
  const second = vi.fn()
  const release = observeContextLoss(node, first)
  node.dispatchEvent(new Event('contextlost'))
  release?.()
  const next = observeContextLoss(node, second)
  node.dispatchEvent(new Event('contextlost'))
  expect(first).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: 'Canvas 2D context lost.' }))
  expect(second).toHaveBeenCalledOnce()
  next?.()
})
