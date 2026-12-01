import type { ComponentApi, FunctionApi } from '@a2ui/web_core/catalog'
import type { A2uiFunctionHandler, A2uiLocale } from './types'
import { Catalog } from '@a2ui/web_core/catalog'
import { bindCatalogFunctions } from './catalogFunctions'
import { installA2uiRuntimeCompat } from './compat'

/** 当前实现只接受 A2UI 1.0 消息与目录。 */
export const A2UI_PROTOCOL_VERSION = '1.0' as const

export interface A2uiCatalog {
  readonly id: string
  readonly catalog: Catalog<ComponentApi, FunctionApi>
}

export interface A2uiCatalogOptions {
  readonly locale?: A2uiLocale
}

/** 从消费方的 catalog 文档构建目录，并绑定宿主与兼容的标准函数。 */
export function createA2uiCatalog(
  document: Record<string, any>,
  functionImplementations: Readonly<Record<string, A2uiFunctionHandler>> = {},
  options: A2uiCatalogOptions = {},
): A2uiCatalog {
  installA2uiRuntimeCompat()
  const schemaCatalog = Catalog.fromJson(document)
  const protocolVersion = String(schemaCatalog.protocolVersion)
  if (protocolVersion !== A2UI_PROTOCOL_VERSION) {
    throw new TypeError(`@wevu/a2ui 仅支持 A2UI 1.0 catalog，收到 ${protocolVersion}。`)
  }
  const functions = bindCatalogFunctions(schemaCatalog, functionImplementations, options.locale)
  const catalog = schemaCatalog.copyWith({ functions })
  return { id: schemaCatalog.id, catalog }
}
