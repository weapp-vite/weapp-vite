import { normalizeFsResolvedId } from '../utils/resolvedId'

interface NativeAsyncGraph {
  targets: Map<string, Set<string>>
  importers: Map<string, Set<string>>
}

const graphs = new WeakMap<object, NativeAsyncGraph>()
// Rolldown 的 moduleParsed 和分块回调不共享上下文，但共享同一模块的 meta。
const outputs = new WeakMap<object, { graph: NativeAsyncGraph, targetId: string, fileName: string }>()

/** 原生异步调用没有 Rolldown import 边，按插件实例保留调用方与目标的多对多关系。 */
export function replaceNativeAsyncDependencies(scope: object, importerId: string, targetIds: Iterable<string>) {
  importerId = normalizeFsResolvedId(importerId)
  let graph = graphs.get(scope)
  const previous = graph?.targets.get(importerId)
  if (previous && graph) {
    for (const id of previous) {
      const importers = graph.importers.get(id)!
      importers.delete(importerId)
      if (!importers.size) {
        graph.importers.delete(id)
      }
    }
    graph.targets.delete(importerId)
  }
  let targets: Set<string> | undefined
  for (const rawId of targetIds) {
    const id = normalizeFsResolvedId(rawId)
    if (!graph) {
      graph = { targets: new Map(), importers: new Map() }
      graphs.set(scope, graph)
    }
    if (!targets) {
      targets = new Set()
      graph.targets.set(importerId, targets)
    }
    targets.add(id)
    let importers = graph.importers.get(id)
    if (!importers) {
      importers = new Set()
      graph.importers.set(id, importers)
    }
    importers.add(importerId)
  }
}

/** 查询调用方用于失效传播，不把异步访问变成同步导入。 */
export function getNativeAsyncImporters(scope: object, targetId: string): ReadonlySet<string> | undefined {
  return graphs.get(scope)?.importers.get(normalizeFsResolvedId(targetId))
}

/** 只有成功发射的入口才能成为固定落位的消费者。 */
export function bindNativeAsyncOutput(scope: object, targetId: string, meta: object, fileName: string) {
  const graph = graphs.get(scope)
  if (graph) {
    outputs.set(meta, { graph, targetId: normalizeFsResolvedId(targetId), fileName })
  }
}

export function nativeAsyncOutput(meta?: object) {
  const output = meta && outputs.get(meta)
  return output?.graph.importers.has(output.targetId) ? output.fileName : undefined
}

export function resetNativeAsyncDependencies(scope: object) {
  const graph = graphs.get(scope)
  if (graph) {
    graph.importers.clear()
    graph.targets.clear()
    graphs.delete(scope)
  }
}
