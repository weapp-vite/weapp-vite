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

// 保留直接成员访问，让构建器固定目标；独立的 ESM 运行环境可能没有 env。
export function resolveGraphicsPageHost(platform = import.meta.env && import.meta.env.PLATFORM): GraphicsPageHost {
  const native = platform ?? (typeof wx !== 'undefined' ? 'weapp' : typeof tt !== 'undefined' ? 'tt' : typeof my !== 'undefined' ? 'alipay' : undefined)
  switch (native) {
    case 'web':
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
  throw new Error(`No supported graphics page Canvas host${native ? ` for ${native}` : ''}; provide options.resolveCanvas`)
}
