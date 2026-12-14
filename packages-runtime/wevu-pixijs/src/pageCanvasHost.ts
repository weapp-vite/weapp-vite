import type { WeappCanvasQuery } from './canvasQuery'
import type { MiniGameFileSystemHost } from './gameAssetFiles'

export interface GraphicsPageHost extends MiniGameFileSystemHost {
  createSelectorQuery: () => WeappCanvasQuery
  getWindowInfo?: () => { pixelRatio?: number }
  getSystemInfoSync?: () => { pixelRatio?: number }
}

interface AlipayPageHost extends Omit<GraphicsPageHost, 'createSelectorQuery'> {
  createSelectorQuery: () => {
    select: (selector: string) => {
      fields: (fields: { node: true, size: true, rect?: true }) => {
        exec: (callback: (results: ArrayLike<unknown>) => void) => void
      }
    }
  }
}

declare const wx: GraphicsPageHost | undefined
declare const tt: GraphicsPageHost | undefined
declare const my: AlipayPageHost | undefined

function adaptAlipay(host: AlipayPageHost): GraphicsPageHost {
  return {
    getWindowInfo: host.getWindowInfo?.bind(host),
    getSystemInfoSync: host.getSystemInfoSync?.bind(host),
    getFileSystemManager: host.getFileSystemManager?.bind(host),
    createSelectorQuery() {
      const query = host.createSelectorQuery()
      return {
        select: selector => ({
          fields: (fields, callback) => ({
            // 支付宝支持 fields 查询 Canvas，exec 统一返回批量结果。
            exec: () => query.select(selector).fields(fields).exec(results => callback(results[0])),
          }),
        }),
      }
    },
  }
}

function readWebCanvasLayout(doc: Document, selector: string) {
  const { getCurrentPages } = globalThis as {
    getCurrentPages?: () => { renderRoot?: ParentNode, shadowRoot?: ShadowRoot }[]
  }
  const page = typeof getCurrentPages === 'function' ? getCurrentPages().at(-1) : undefined
  // Web 运行时的页面和 Canvas 组件可以各自拥有渲染根。
  const element = (page?.renderRoot ?? page?.shadowRoot ?? doc).querySelector(selector)
  if (!element) {
    return null
  }
  const node = element.localName === 'canvas'
    ? element
    : element.localName === 'weapp-canvas' ? element.shadowRoot?.querySelector('canvas') : undefined
  if (!node) {
    return null
  }
  const { width, height, left, top } = element.getBoundingClientRect()
  return { node, width, height, left, top }
}

function createWebPageHost(doc: Document, view: Window): GraphicsPageHost {
  return {
    getWindowInfo: () => ({ pixelRatio: view.devicePixelRatio }),
    createSelectorQuery: () => ({
      select: selector => ({
        fields: (_fields, callback) => ({
          exec: () => callback(readWebCanvasLayout(doc, selector)),
        }),
      }),
    }),
  }
}

// 保留直接成员访问，让构建器固定目标；独立的 ESM 运行环境可能没有 env。
export function resolveGraphicsPageHost(platform = import.meta.env && import.meta.env.PLATFORM): GraphicsPageHost {
  const hasDOM = typeof window !== 'undefined' && typeof document !== 'undefined'
  const target = platform ?? (typeof wx !== 'undefined' ? 'weapp' : hasDOM ? 'web' : typeof tt !== 'undefined' ? 'tt' : typeof my !== 'undefined' ? 'alipay' : undefined)
  switch (target) {
    case 'web':
      if (hasDOM) {
        // eslint-disable-next-line mini-program/no-unsupported-runtime-api -- 只在已确认存在 DOM 的 Web 分支访问。
        return createWebPageHost(document, window)
      }
      break
    case 'weapp':
      if (typeof wx !== 'undefined') {
        return wx
      }
      break
    case 'tt':
      if (typeof tt !== 'undefined') {
        return tt
      }
      break
    case 'alipay':
      if (typeof my !== 'undefined') {
        return adaptAlipay(my)
      }
      break
  }
  throw new Error(`No supported graphics page Canvas host${target ? ` for ${target}` : ''}; provide options.resolveCanvas`)
}
