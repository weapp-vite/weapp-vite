import type { A2uiSession, A2uiSessionOptions } from './types'
import { Catalog } from '@a2ui/web_core/catalog'
import { loadCatalog } from '@wevu/a2ui-precompiled/catalogs'
import { bindCatalogFunctions } from './catalogFunctions'
import { installA2uiRuntimeCompat } from './compat'
import { createSession } from './session/runtime'

export type * from './types'

export interface A2uiPrecompiledSessionOptions extends Omit<A2uiSessionOptions, 'catalog'> {
  /** 构建时注册的 A2UI 1.0 catalog ID。 */
  catalogId: string
}

/** 使用构建时预编译的目录创建 A2UI 会话。 */
export function createA2uiSession(options: A2uiPrecompiledSessionOptions): A2uiSession {
  installA2uiRuntimeCompat()
  const { components, functions, id, protocolVersion } = loadCatalog(options.catalogId)
  const implementations = bindCatalogFunctions({ id, functions }, options.functionImplementations, options.locale)
  return createSession(options, new Catalog(id, protocolVersion, [...components.values()], implementations))
}
