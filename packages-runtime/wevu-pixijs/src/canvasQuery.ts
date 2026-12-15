import type { CanvasTarget } from './canvas'

export interface WeappCanvasQuery {
  select: (selector: string) => {
    fields: (fields: { node: true, size: true, rect?: true }, callback: (result: unknown) => void) => {
      exec: () => void
    }
  }
}

interface CanvasLayout {
  node: CanvasTarget
  width: number
  height: number
  left: number | undefined
  top: number | undefined
}

function isCanvasNode(node: unknown): node is CanvasTarget {
  return !!node && typeof node === 'object'
    && 'getContext' in node && typeof node.getContext === 'function'
    && 'width' in node && typeof node.width === 'number' && 'height' in node && typeof node.height === 'number'
}

/** 在创建渲染器前统一校验宿主画布及逻辑布局。 */
export function readCanvasLayout(result: unknown, selector: string, allowZeroSize?: boolean): CanvasLayout {
  const { node, width, height, left, top } = (result ?? {}) as Partial<Record<keyof CanvasLayout, unknown>>
  if (!isCanvasNode(node) || typeof width !== 'number' || !Number.isFinite(width) || width < 0
    || typeof height !== 'number' || !Number.isFinite(height) || height < 0
    || (!allowZeroSize && (width === 0 || height === 0))) {
    throw new Error(`Canvas ${selector} was not found or has no layout size`)
  }
  return { node, width, height, left: typeof left === 'number' ? left : undefined, top: typeof top === 'number' ? top : undefined }
}

/** 查询渲染所需的布局像素；不要求浏览器画布提供微信图片构造方法。 */
export function queryCanvas(
  query: WeappCanvasQuery,
  selector: string,
  options?: { rect?: boolean, allowZeroSize?: boolean },
): Promise<CanvasLayout> {
  const fields = options?.rect ? { node: true, size: true, rect: true } as const : { node: true, size: true } as const
  return new Promise((resolve, reject) => {
    query.select(selector).fields(fields, (result) => {
      try {
        resolve(readCanvasLayout(result, selector, options?.allowZeroSize))
      }
      catch (error) {
        reject(error)
      }
    }).exec()
  })
}
