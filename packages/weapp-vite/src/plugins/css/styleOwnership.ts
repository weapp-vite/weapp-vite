import { isCSSRequest } from '../../utils'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { getCssRealPath, parseRequest } from '../utils/parse'

interface StyleModuleInfo {
  importedIds: string[]
  meta?: Record<string, unknown>
}

/** 在样式模块上保存实际消费的源文件，避免把仅用于失效的图边当作产物所有权。 */
export function createStyleSourceMeta(sources: Iterable<string>) {
  return { weappViteStyleSources: Array.from(sources, source => normalizeFsResolvedId(source)) }
}

interface StyleGraph {
  getModuleInfo?: (id: string) => StyleModuleInfo | null
}

function readStyleModule(pluginCtx: StyleGraph, id: string) {
  const query = new URLSearchParams(id.split('?')[1] ?? '')
  if (query.has('raw') || query.has('url')) {
    return
  }
  const info = pluginCtx.getModuleInfo?.(id)
  if (!info) {
    return
  }
  const sources: string[] = []
  if (isCSSRequest(id)) {
    sources.push(normalizeFsResolvedId(getCssRealPath(parseRequest(id))))
    const styleSources = info.meta?.weappViteStyleSources
    if (Array.isArray(styleSources)) {
      for (const source of styleSources) {
        if (typeof source === 'string') {
          sources.push(normalizeFsResolvedId(source))
        }
      }
    }
  }
  return { importedIds: info.importedIds, sources }
}

/** 在同一批产物内复用模块读取。每个入口独立遍历，避免循环引用导致样式归属缺失。 */
export function createRenderedStyleSourceCollector(pluginCtx: StyleGraph) {
  const modules = new Map<string, ReturnType<typeof readStyleModule>>()
  return (owner: string) => {
    const sources = new Set<string>()
    const visited = new Set<string>()
    const visit = (id: string) => {
      if (visited.has(id)) {
        return
      }
      visited.add(id)
      if (!modules.has(id)) {
        modules.set(id, readStyleModule(pluginCtx, id))
      }
      const info = modules.get(id)
      if (!info) {
        return
      }
      for (const source of info.sources) {
        sources.add(source)
      }
      for (const imported of info.importedIds) {
        visit(imported)
      }
    }
    visit(owner)
    return sources
  }
}

/** 从当前入口的真实模块导入图收集 CSS 来源，不读取历史构建缓存。 */
export function collectRenderedStyleSources(pluginCtx: StyleGraph, owner: string) {
  return createRenderedStyleSourceCollector(pluginCtx)(owner)
}
