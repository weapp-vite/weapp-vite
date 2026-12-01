import type { A2uiSession, A2uiSessionOptions } from './types'
import { createA2uiCatalog } from './catalog'
import { createSession } from './session/runtime'

/** 使用运行时加载的目录创建 A2UI 会话。 */
export function createA2uiSession(options: A2uiSessionOptions): A2uiSession {
  const { catalog } = createA2uiCatalog(options.catalog, options.functionImplementations, { locale: options.locale })
  return createSession(options, catalog)
}
