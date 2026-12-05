import { describe, expect, it } from 'vitest'
import { projectPoint } from './matrices'

describe('3D projection', () => {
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
})
