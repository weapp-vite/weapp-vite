import type { CanvasTarget } from './canvas'

export type { CanvasTarget } from './canvas'

export interface WeappCanvasQuery {
  select: (selector: string) => {
    fields: (fields: { node: true, size: true }, callback: (result: unknown) => void) => {
      exec: () => void
    }
  }
}

export interface WeappCanvasImage {
  width: number
  height: number
  src: string
  onload?: () => void
  onerror?: (error: unknown) => void
}

export interface WeappCanvasNode extends CanvasTarget {
  createImage: () => WeappCanvasImage
}

export interface WeappCanvasSurface {
  node: WeappCanvasNode
  width: number
  height: number
}

function isWeappCanvasNode(node: unknown): node is WeappCanvasNode {
  return !!node && typeof node === 'object'
    && 'getContext' in node && typeof node.getContext === 'function'
    && 'createImage' in node && typeof node.createImage === 'function'
    && 'width' in node && typeof node.width === 'number' && 'height' in node && typeof node.height === 'number'
}

/** 在页面 ready 后查询画布；组件应传入已用 in() 限定作用域的查询。 */
export function getWeappCanvas(query: WeappCanvasQuery, selector: string): Promise<WeappCanvasSurface> {
  return new Promise((resolve, reject) => {
    query.select(selector).fields({ node: true, size: true }, (result) => {
      const { node, width, height } = (result ?? {}) as Partial<Record<'node' | 'width' | 'height', unknown>>
      if (!isWeappCanvasNode(node) || typeof width !== 'number' || !Number.isFinite(width) || width <= 0
        || typeof height !== 'number' || !Number.isFinite(height) || height <= 0) {
        reject(new Error(`Canvas ${selector} was not found or has no layout size`))
        return
      }
      resolve({ node, width, height })
    }).exec()
  })
}
