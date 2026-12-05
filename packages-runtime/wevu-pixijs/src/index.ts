import type { CanvasTarget } from './canvas'
import type { WeappCanvasQuery } from './canvasQuery'
import { queryCanvas } from './canvasQuery'

export type { CanvasTarget } from './canvas'

export type { WeappCanvasQuery } from './canvasQuery'
export { createGraphicsPage } from './page'
export type { GraphicsPageHooks, GraphicsPageOptions, PageRenderer, SceneSize } from './page'
export { useGraphicsPage } from './wevu'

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

/** 在页面 ready 后查询带有微信图片接口的画布；组件应传入已限定作用域的查询。 */
export async function getWeappCanvas(query: WeappCanvasQuery, selector: string): Promise<WeappCanvasSurface> {
  const { node, width, height } = await queryCanvas(query, selector)
  if (!('createImage' in node && typeof node.createImage === 'function')) {
    throw new Error(`Canvas ${selector} does not provide WeChat image creation`)
  }
  return { node: node as WeappCanvasNode, width, height }
}
