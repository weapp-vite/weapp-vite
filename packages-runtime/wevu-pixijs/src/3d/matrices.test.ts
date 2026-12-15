import { describe, expect, it } from 'vitest'
import { pickProjectedPoint, projectPoint, writeScreenRay } from './matrices'
import { intersectScreenPlane } from './planeProjection'
import { createProjection3D } from './projection'

describe('3D projection', () => {
  it('projects editable boxes and maps a tap back to the ground without a WebGL canvas', () => {
    const position: [number, number, number] = [0, 6, 8]
    const projection = createProjection3D(360, 640, { position })
    position[2] = -8
    const point = [1.2, 0, -2.5] as const
    const screen = projection.project(point)!
    const expected = projectPoint(new Float32Array(16), 360, 640, point, { position: [0, 6, 8] })!
    expect(screen.x).toBeCloseTo(expected.x, 4)
    expect(screen.y).toBeCloseTo(expected.y, 4)
    const hit = projection.unprojectToPlane(screen.x, screen.y, { point: [0, 0, 0], normal: [0, 1, 0] })!
    expect(hit[0]).toBeCloseTo(point[0], 6)
    expect(hit[2]).toBeCloseTo(point[2], 6)
    const faces: number[] = []
    projection.projectBox({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [2, 2, 2] }, (index, a, b, c, d) => {
      faces.push(index)
      if (index === 0) {
        expect(a.x).toBeLessThan(b.x)
        expect(a.y).toBeGreaterThan(d.y)
        expect(c.x).toBeCloseTo(projection.project([1, 1, 1])!.x)
      }
    })
    expect(faces).toEqual([0, 4])
  })

  it('uses the same face numbering after rotation and skips clipped boxes', () => {
    const projection = createProjection3D(100, 100)
    const faces: number[] = []
    projection.projectBox({ position: [0, 0, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 1, 1] }, index => faces.push(index))
    expect(faces).toEqual([3])
    projection.projectBox({ position: [0, 0, 5], rotation: [0, 0, 0], scale: [1, 1, 1] }, index => faces.push(index))
    expect(faces).toEqual([3])
    expect(projection.project([0, 0, 5])).toBeNull()
    expect(() => createProjection3D(0, 90)).toThrow(RangeError)
  })

  it('uses camera orientation and logical viewport coordinates for off-center points', () => {
    const matrix = new Float32Array(16)
    const camera = { position: [10, 2, 3], target: [0, 2, 3] } as const
    const width = 320.5
    const height = 150.25
    const out = { x: 0, y: 0 }
    const offset = height * Math.sqrt(3) / 20

    expect(projectPoint(matrix, width, height, [0, 3, 2], camera, out)).toBe(out)
    expect(out.x).toBeCloseTo(width / 2 + offset)
    expect(out.y).toBeCloseTo(height / 2 - offset)
  })

  it('rejects points on and behind an oblique camera plane without writing output', () => {
    const matrix = new Float32Array(16)
    const camera = { position: [1, 2, 3], target: [0, 0, 0] } as const
    const out = { x: 7, y: 8 }

    expect(projectPoint(matrix, 320, 150, camera.position, camera, out)).toBeNull()
    expect(projectPoint(matrix, 320, 150, [-2, 2, 4], camera, out)).toBeNull()
    expect(projectPoint(matrix, 320, 150, [2, 4, 6], camera, out)).toBeNull()
    expect(out).toEqual({ x: 7, y: 8 })
  })

  it('round-trips an oblique camera and a non-unit plane normal at a fractional viewport size', () => {
    const matrix = new Float32Array(16)
    const camera = { position: [6, 4, 8], target: [-1, 1, 0] } as const
    const point = [0.7, -0.5, 1.25] as const
    const width = 338.5
    const height = 170.25
    const screen = projectPoint(matrix, width, height, point, camera)!
    const ray = writeScreenRay(undefined, new Float64Array(16), width, height, screen.x, screen.y, camera)
    const out: [number, number, number] = [99, 98, 97]
    expect(intersectScreenPlane(ray, { point, normal: [3e250, -5e250, 2e250] }, out)).toBe(out)
    // 投影矩阵与 WebGL 共用 Float32 表示，往返不会是双精度恒等变换。
    expect(out[0]).toBeCloseTo(point[0], 5)
    expect(out[1]).toBeCloseTo(point[1], 5)
    expect(out[2]).toBeCloseTo(point[2], 5)
  })

  it('does not overwrite a hit for a parallel, clipped or invalid plane', () => {
    const ray = writeScreenRay(undefined, new Float64Array(16), 100, 80, 50, 40)
    const out: [number, number, number] = [12, 34, 56]
    expect(intersectScreenPlane(ray, { point: [0, 1, 0], normal: [0, 1, 0] }, out)).toBeNull()
    for (const z of [4.99, 9, -995, NaN]) {
      expect(intersectScreenPlane(ray, { point: [0, 0, z], normal: [0, 0, 1] }, out)).toBeNull()
    }
    for (const normal of [[0, 0, 0], [0, Infinity, 0]] as const) {
      expect(intersectScreenPlane(ray, { point: [0, 0, 0], normal }, out)).toBeNull()
    }
    expect(out).toEqual([12, 34, 56])
  })

  it('continues a projected drag beyond the canvas instead of clamping to its edge', () => {
    const matrix = new Float32Array(16)
    const ray = writeScreenRay(undefined, new Float64Array(16), 100, 80, -20, 40)
    const hit = intersectScreenPlane(ray, { point: [0, 0, 0], normal: [0, 0, 1] })!
    expect(hit[0]).toBeLessThan(0)
    const projected = projectPoint(matrix, 100, 80, hit)!
    expect(projected.x).toBeCloseTo(-20, 5)
    expect(projected.y).toBeCloseTo(40, 5)
  })

  it('keeps oblique rays parallel and applies the near-inclusive far-exclusive depth range', () => {
    const camera = { position: [0, 0, 0], target: [3, 4, 0] } as const
    const ray = writeScreenRay(undefined, new Float64Array(16), 100, 100, 50, 50, camera)
    expect(intersectScreenPlane(ray, { point: [2 ** -20, 0, 0], normal: [4, -3, 0] })).toBeNull()
    const near = intersectScreenPlane(ray, { point: [0.06, 0.08, 0], normal: [3, 4, 0] })!
    expect(near[0]).toBeCloseTo(0.06)
    expect(near[1]).toBeCloseTo(0.08)
    expect(intersectScreenPlane(ray, { point: [600, 800, 0], normal: [3, 4, 0] })).toBeNull()
  })

  it.each([100, 1])('projects finite off-canvas coordinates in a 1 × %s viewport without overflowing NDC', (height) => {
    const ray = writeScreenRay(undefined, new Float64Array(16), 1, height, 1e308, height / 2)
    const hit = intersectScreenPlane(ray, { point: [0, 0, 4], normal: [0, 0, 1] })!
    expect(hit[0] / (1e308 / height)).toBeCloseTo(2 / Math.sqrt(3))
    expect(hit[2]).toBe(4)
  })

  it('compares logical screen distances without using camera depth as a tie breaker', () => {
    const scratch = { matrix: new Float32Array(16), screen: { x: 0, y: 0 } }
    const far = { anchor: [0, 0, -2] } as const
    const near = { anchor: [0, 0, 1] } as const
    const behind = { anchor: [0, 0, 7] } as const
    const onCameraPlane = { anchor: [0, 0, 5] } as const
    const decoration = { anchor: undefined }
    const unordered = [decoration, behind, onCameraPlane, far, near]
    expect(pickProjectedPoint(scratch, 160, 100, 88, 50, unordered, item => item.anchor, 8)).toBeUndefined()
    expect(pickProjectedPoint(scratch, 160, 100, 88, 50, unordered, item => item.anchor, 8.01)).toBe(far)
    expect(pickProjectedPoint(scratch, 160, 100, 88, 50, [far, near], item => item.anchor, 12, undefined, () => 9)).toBe(far)
    expect(pickProjectedPoint(scratch, 160, 100, 88, 50, [far, near], item => item.anchor, 12, undefined, item => item === far ? 8 : 9)).toBe(near)
  })

  it('uses the nearest eligible anchor within both the global and per-target radii', () => {
    const scratch = { matrix: new Float32Array(16), screen: { x: 0, y: 0 } }
    const small = { anchor: [0, 0, 0], radius: 4 } as const
    const large = { anchor: [-0.8, 0, 0], radius: 32 } as const
    const candidates = [large, small]
    const pick = (x: number, radius: number, radiusOf: (candidate: typeof candidates[number]) => number | undefined) =>
      pickProjectedPoint(scratch, 160, 100, x, 50, candidates, item => item.anchor, radius, undefined, radiusOf)
    expect(pick(83, 32, item => item.radius)).toBe(small)
    expect(pick(84, 32, item => item.radius)).toBe(large)
    expect(pick(84, 6, item => item.radius)).toBeUndefined()
    expect(pick(84, 6, item => item === small ? undefined : item.radius)).toBe(small)
    for (const disabledRadius of [0, -1, NaN]) {
      expect(pick(80, 6, () => disabledRadius)).toBeUndefined()
    }
  })
})
