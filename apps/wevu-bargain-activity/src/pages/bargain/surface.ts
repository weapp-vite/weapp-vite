import type { CanvasTarget, WeappCanvasQuery } from '@wevu/graphics'

export interface CanvasSurface {
  node: CanvasTarget
  width: number
  height: number
  pixelRatio: number
}

/** 画布只需绘图能力，浏览器原生节点不必提供微信的 createImage。 */
export function readCanvasSurface(query: WeappCanvasQuery, selector: string, pixelRatio: number) {
  return new Promise<CanvasSurface>((resolve, reject) => {
    query.select(selector).fields({ node: true, size: true }, (result) => {
      const { node, width, height } = (result ?? {}) as Partial<CanvasSurface>
      if (!node || typeof node.getContext !== 'function' || !width || !height) {
        reject(new Error(`未找到画布 ${selector}`))
        return
      }
      resolve({ node, width, height, pixelRatio })
    }).exec()
  })
}
