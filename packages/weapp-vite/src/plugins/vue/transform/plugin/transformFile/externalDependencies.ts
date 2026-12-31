import type { ModuleGraphService } from '../../../../../moduleGraph/service'
import type { VueCompilationCache } from './types'
import { normalizeSourceId } from '../../../../../moduleGraph/traversal'
import { withRealpathScope } from '../../../../../utils/realpathScope'
import { getVueCompilationDependencies } from '../../componentResolutionDependencies'

/** 外部输入、JSX 展开或静态分析依赖变化时撤销编译副本；仅样式依赖仍交给原有刷新路径。 */
export function invalidateExternalSfcCompilation(file: string, compilationCache: VueCompilationCache, graph: ModuleGraphService) {
  const dependencies = new Set<string>()
  if (!compilationCache.size) {
    return dependencies
  }
  return withRealpathScope(() => {
    const scriptOwners = graph.collectAffectedEntries(file, 'script')
    const jsxOwners = graph.collectAffectedEntries(file, 'jsx')
    // 保存入口自身通常没有反向依赖，无需逐个解析其他缓存入口的真实路径。
    if (!scriptOwners.size && !jsxOwners.size) {
      return dependencies
    }
    for (const [owner, cached] of compilationCache) {
      const id = normalizeSourceId(owner)
      if (!scriptOwners.has(id) && !jsxOwners.has(id)) {
        continue
      }
      cached.source = undefined
      cached.styleIndependentSignature = undefined
      for (const dependency of getVueCompilationDependencies(cached.result)) {
        dependencies.add(dependency)
      }
    }
    return dependencies
  })
}
