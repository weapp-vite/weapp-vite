import { expect, it, vi } from 'vitest'
import { createCanvasAdapter } from './canvas'
import { createRotation } from './rotation'

it.each([0, 18, 45, 90, 123, 180, -90, 450])('fits and reverses %i degree rotation for asymmetric dimensions', (degrees) => {
  const r = createRotation(degrees)
  const w = r.swap ? 170 : 320
  const h = r.swap ? 320 : 170
  for (const [x, y] of [[0, 0], [0, h], [w, 0], [w, h], [27, 49]] as const) {
    const point = r.point(w, h, x, y, false)
    expect(point.x).toBeGreaterThanOrEqual(-0.0001)
    expect(point.x).toBeLessThanOrEqual(320.0001)
    expect(point.y).toBeGreaterThanOrEqual(-0.0001)
    expect(point.y).toBeLessThanOrEqual(170.0001)
    const source = r.point(w, h, point.x, point.y, true)
    expect(source.x).toBeCloseTo(x)
    expect(source.y).toBeCloseTo(y)
  }
})

it('composes local transforms with clockwise orientation and restores the base transform after resize', () => {
  const setTransform = vi.fn()
  const native = { setTransform, clearRect: vi.fn() } as unknown as CanvasRenderingContext2D
  const node = { width: 1, height: 1, getContext: () => native }
  const rotation = createRotation(90)
  const adapter = createCanvasAdapter({ id: 'test', rotation, node, width: 120, height: 200 })
  adapter.width = 240
  adapter.height = 400
  const ctx = adapter.getContext('2d') as CanvasRenderingContext2D
  expect(node.width).toBe(400)
  expect(node.height).toBe(240)
  expect(rotation.point(120, 200, 10, 30, false)).toEqual({ x: 170, y: 10 })
  ctx.setTransform(2, 0, 0, 2, 20, 60)
  expect(setTransform).toHaveBeenLastCalledWith(0, 2, -2, 0, 340, 20)
  adapter.height = 720
  expect(setTransform).toHaveBeenLastCalledWith(0, 1, -1, 0, 720, 0)
  ctx.clearRect(0, 0, 720, 240)
  expect(vi.mocked(native.clearRect).mock.contexts[0]).toBe(native)
  expect(native.setTransform).toBe(setTransform)
})

it('rejects invalid rotations and hosts without absolute transforms', () => {
  expect(() => createRotation(Infinity)).toThrow(RangeError)
  expect(() => createCanvasAdapter({ id: 'legacy', rotation: createRotation(180), width: 320, height: 200, legacyContext: {} })).toThrow('setTransform')
})
