import { describe, expect, it } from 'vitest'
import { resizeCanvas } from './canvas'
import { getWeappCanvas } from './index'

function queryResult(result: unknown, previousResult?: unknown) {
  return {
    select: () => ({
      fields: (_fields: { node: true, size: true }, selected?: (result: unknown) => void) => ({
        exec: (finished?: (results: unknown[]) => void) => {
          selected?.(result)
          finished?.(previousResult === undefined ? [result] : [previousResult, result])
        },
      }),
    }),
  }
}

function createNode(width: number, height: number) {
  return { width, height, getContext: () => null, createImage: () => ({ width: 0, height: 0, src: '' }) }
}

describe('getWeappCanvas', () => {
  it('returns CSS dimensions without resizing the native node', async () => {
    const node = createNode(300, 150)
    const surface = await getWeappCanvas(queryResult({ node, width: 105.5, height: 80 }), '#canvas')
    expect(surface).toEqual({ node, width: 105.5, height: 80 })
    expect(surface.node).toBe(node)
    expect(node.width).toBe(300)
  })

  it('ignores preceding selections in the same query', async () => {
    const earlier = { node: createNode(300, 150), width: 20, height: 20 }
    const latest = { node: createNode(300, 150), width: 105.5, height: 80 }
    const surface = await getWeappCanvas(queryResult(latest, earlier), '#target')
    expect(surface.node).toBe(latest.node)
    expect(surface.width).toBe(105.5)
  })

  it.each([null, { node: { width: 1, height: 1 } }, { node: createNode(1, 1), width: 100, height: 0 }])('rejects an unavailable surface', async (result) => {
    await expect(getWeappCanvas(queryResult(result), '#canvas')).rejects.toThrow('#canvas')
  })
})

describe('resizeCanvas', () => {
  it('rounds at fractional DPR and leaves an unchanged backing store alone', () => {
    let width = 1
    let resizes = 0
    const canvas = {
      get width() {
        return width
      },
      set width(value: number) {
        width = value
        resizes++
      },
      height: 1,
      getContext: () => null,
    }
    resizeCanvas(canvas, 10, 11, 1.25)
    resizeCanvas(canvas, 10, 11, 1.25)
    expect([canvas.width, canvas.height, resizes]).toEqual([13, 14, 1])
  })

  it.each([0, -1, Number.NaN, Infinity])('rejects invalid DPR without clearing the backing store', (ratio) => {
    const canvas = { width: 30, height: 40, getContext: () => null }
    expect(() => resizeCanvas(canvas, 10, 10, ratio)).toThrow(RangeError)
    expect([canvas.width, canvas.height]).toEqual([30, 40])
  })
})
