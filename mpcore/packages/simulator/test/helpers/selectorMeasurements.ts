import { expect } from 'vitest'

export function assertSelectorMeasurements({ callbacks, results }: { callbacks: unknown[], results: unknown[] }) {
  const first = { id: 'empty', dataset: { itemId: 'alpha', index: 0 } }
  const second = { id: 'vertical', dataset: { itemId: 'beta', index: 1 } }
  const firstRect = { ...first, left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }
  const secondRect = { ...second, left: 0, top: 0, right: 0, bottom: 100, width: 0, height: 100 }
  const firstOffset = { ...first, scrollTop: 0, scrollLeft: 0 }
  const secondOffset = { ...second, scrollTop: 50, scrollLeft: 0 }
  expect(callbacks).toEqual([
    secondRect,
    [firstRect, secondRect],
    secondOffset,
    [firstOffset, secondOffset],
    { width: 0, height: 100 },
    null,
    [],
    { scrollTop: 0, scrollLeft: 0 },
  ])
  expect(results).toEqual(callbacks)
}
