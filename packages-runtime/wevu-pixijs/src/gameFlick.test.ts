import type { MiniGameTouchFrame } from './gameInput'
import { expect, it, vi } from 'vitest'
import { createFlickGesture } from './gameEntry'

function at(timeStamp: number): MiniGameTouchFrame {
  return { kind: 'end', timeStamp, touches: [], changedTouches: [] }
}

it('preserves diagonal displacement at both limits and does not promote other contacts', () => {
  const onFlick = vi.fn()
  const input = createFlickGesture({ onFlick, threshold: 50, maxDurationMs: 120 })
  input('start', 30, 20, 7, at(0))
  input('start', 20, 30, 9, at(10))
  input('end', 80, 90, 9, at(80))
  input('end', 0, 60, 7, at(120))
  input('end', 0, 60, 7, at(120))
  expect(onFlick).toHaveBeenCalledExactlyOnceWith(-30, 40, 7)
})

it('rejects slow, reversed-time, canceled, interrupted and returning gestures', () => {
  const onFlick = vi.fn()
  const input = createFlickGesture({ onFlick })
  for (const time of [351, 99, Number.NaN]) {
    input('start', 0, 0, 0, at(100))
    input('end', 100, 100, 0, at(time))
  }
  input('start', 0, 0, 0)
  input('move', 60, 90, 0)
  input('end', 0, 4, 0)
  input('start', 0, 0, 0)
  input('cancel', 50, 50, 0)
  input('start', 0, 0, 0)
  input.reset()
  input('end', 50, 50, 0)
  expect(onFlick).not.toHaveBeenCalled()
})

it('does not mix host time and local time when the release has no timestamp', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1250)
  try {
    const onFlick = vi.fn()
    const input = createFlickGesture({ onFlick })
    input('start', 0, 0, 0, at(9000))
    input('end', 0, -36, 0)
    expect(onFlick).toHaveBeenCalledExactlyOnceWith(0, -36, 0)
  }
  finally {
    now.mockRestore()
  }
})
