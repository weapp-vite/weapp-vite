import { describe, expect, it } from 'vitest'
import { createHeatmapIndex, createScatterIndex } from './dense'

describe('heatmap index', () => {
  it('maps a zoomed window of 30,000 cells back to the original rows', () => {
    const source = Array.from({ length: 30_000 }, (_, i) => {
      const cell = (i * 137) % 30_000
      return [cell % 200, Math.floor(cell / 200), (cell * 37 + cell * cell) % 101]
    })
    const index = createHeatmapIndex(source)
    const bounds = { xMin: 172, xMax: 199, yMin: 140, yMax: 149 }
    const { data, sourceIndices } = index.window(bounds)
    const expected: number[] = []
    source.forEach(([x, y], i) => {
      if (x >= 172 && y >= 140) {
        expected.push(i)
      }
    })
    expect(sourceIndices).toEqual(expected)
    expect(data).toEqual(expected.map(i => source[i]))
    for (let i = 0; i < data.length; i++) {
      const [x, y] = data[i]
      expect(index.hit(x, y, bounds)).toBe(sourceIndices[i])
      expect(data[i]).toBe(source[sourceIndices[i]])
    }
    expect(index.hit(0, 0)).toBe(0)
    expect(index.hit(0, 0, bounds)).toBe(-1)
    expect(index.hit(172.5, 141, bounds)).toBe(-1)
  })

  it('keeps sparse cells distinct and hits the last drawn duplicate, not an adjacent cell', () => {
    const source = [[-10, 2, 0], [99_999_999, 2, 4], [-10, 2, 7], [Number.NaN, 2, 9]] as const
    const index = createHeatmapIndex(source)
    expect(index.hit(-10, 2)).toBe(2)
    expect(index.hit(-9, 2)).toBe(-1)
    expect(index.hit(99_999_999, 2)).toBe(1)
    expect(index.window({ xMin: -10, xMax: 99_999_999, yMin: 2, yMax: 2 })).toEqual({
      data: source.slice(0, 3),
      sourceIndices: [0, 1, 2],
    })
    expect(index.window({ xMin: 0, xMax: 10, yMin: 1, yMax: 3 }).data).toEqual([])
    expect(createHeatmapIndex([]).hit(0, 0)).toBe(-1)
  })
})

describe('scatter index', () => {
  it('matches a full scan of 50,000 visit samples after zooming both axes', () => {
    const source = Array.from({ length: 50_000 }, (_, i) => {
      const minutes = 1 + (i * 137 % 580) / 10
      return [minutes, Math.round(minutes * 0.55 + 1 + (i * 31 % 97) / 6)]
    })
    const index = createScatterIndex(source)
    const bounds = { xMin: 30, xMax: 42, yMin: 23, yMax: 30 }
    const { data, sourceIndices } = index.window(bounds)
    const expected: number[] = []
    source.forEach(([x, y], i) => {
      if (x >= 30 && x <= 42 && y >= 23 && y <= 30) {
        expected.push(i)
      }
    })
    expect(sourceIndices).toEqual(expected)
    expect(data).toEqual(expected.map(i => source[i]))
    const options = { bounds, xScale: 24, yScale: 32 }
    for (const [x, y] of [[30, 23], [31.73, 24.85], [38.1, 29.3], [40.24, 27.01], [42, 30]]) {
      let nearest = -1
      let distance = Infinity
      for (const i of expected) {
        const d = ((source[i][0] - x) * 24) ** 2 + ((source[i][1] - y) * 32) ** 2
        if (d <= 8 ** 2 && d < distance) {
          distance = d
          nearest = i
        }
      }
      expect(index.nearest(x, y, 8, options)).toBe(nearest)
    }
  })

  it('searches across grid boundaries and resolves equal distances in source order', () => {
    const source = Array.from({ length: 400 }, (_, i) => [i % 20, Math.floor(i / 20)])
    const index = createScatterIndex(source)
    expect(index.nearest(9.55, 9.7, 1)).toBe(210)
    expect(index.nearest(9.5, 9.5, 1)).toBe(189)
    expect(index.nearest(9.5, 9.5, 0.7)).toBe(-1)
  })

  it('uses circular pixel tolerance and excludes hidden points and touches', () => {
    const index = createScatterIndex([[-0.1, 0], [0, 2], [1, 0], [1, 0]])
    const bounds = { xMin: 0, xMax: 1, yMin: 0, yMax: 2 }
    expect(index.nearest(0, 0, 1)).toBe(0)
    expect(index.nearest(0, 0, 1, { bounds })).toBe(2)
    expect(index.nearest(0, 0, 4, { bounds, xScale: 6, yScale: -2 })).toBe(1)
    expect(index.nearest(0, 0, 3.99, { bounds, xScale: 6, yScale: -2 })).toBe(-1)
    expect(index.nearest(-0.1, 0, 4, { bounds })).toBe(-1)
    expect(index.nearest(1, 0, 0)).toBe(2)
    expect(index.nearest(1, 0, -1)).toBe(-1)
    expect(index.nearest(1, 0, 1, { xScale: 0 })).toBe(-1)
    const single = createScatterIndex([[3, 4]])
    expect(single.nearest(0, 0, 4)).toBe(-1)
    expect(single.nearest(0, 0, 5)).toBe(0)
    expect(createScatterIndex([]).nearest(1, 0, 10)).toBe(-1)
  })
})
