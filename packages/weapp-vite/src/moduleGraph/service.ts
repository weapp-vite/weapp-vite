import type { SidecarModuleKind } from './protocol'
import type {
  BuildGraphContext,
  BuildModuleInfo,
  DevModuleNode,
  DevServerGraphHost,
  TopologyRescanRequest,
} from './types'
import { createDebugger } from '../debugger'
import { createBuildRealpathCache, withRealpathScope } from '../utils/realpathScope'
import { normalizeFsResolvedId } from '../utils/resolvedId'
import { getNativeAsyncImporters } from './nativeAsync'
import { isLogicalEntryId, parseLogicalEntryId, parseSidecarModuleId, parseSidecarSourceRequest } from './protocol'
import { collectBuildStartIds, collectDevStartNodes, hasBuildModule, hasDevModule, normalizeSourceId } from './traversal'

const debug = createDebugger('weapp-vite:module-graph')

export interface ModuleGraphService {
  /** 只替换指定 scope；返回仅对应本次绑定的释放器。 */
  bindBuildContext: (scope: object, context: BuildGraphContext) => () => void
  /** 撤销 scope 的图和插件上下文；传入 context 时仅释放仍归该 context 所有的绑定。 */
  unbindBuildContext: (scope: object, context?: BuildGraphContext) => void
  /** 返回仅对应本次绑定的释放器，避免旧 server 的异步关闭解绑新 server。 */
  bindDevServer: (server: DevServerGraphHost | undefined) => () => void
  bindPluginContext: (scope: object, context: BuildGraphContext) => void
  /** 仅用于整个会话关闭或替换，不用于普通增量构建或临时 snapshot。 */
  resetSession: () => void
  /** 指定 kind 时仅查询该类声明依赖，不展开构建引擎的模块图。 */
  collectAffectedEntries: (file: string, kind?: SidecarModuleKind) => Set<string>
  getPendingChanges: () => Array<{ event: string, file: string }>
  consumeTopologyRescan: () => TopologyRescanRequest | undefined
  hasModule: (file: string) => boolean
  invalidate: (file: string) => Set<string>
  isLogicalLayoutEntry: (file: string) => boolean
  load: (options: { id: string, resolveDependencies?: boolean }) => Promise<BuildModuleInfo>
  replaceEntryDependencies: (ownerId: string, kind: SidecarModuleKind, sourceIds: Iterable<string>, resolveSourceId?: (id: string) => string) => void
  /** 释放 owner 自己的依赖声明；实际 import graph 的更新仍由构建引擎负责。 */
  removeEntryDependencies: (ownerId: string) => void
  recordChangedFile: (file: string, event: string) => void
  clearPendingChanges: () => void
  requestTopologyRescan: (reason: string, file: string) => void
  resolve: (
    source: string,
    importer?: string,
    options?: { skipSelf?: boolean },
  ) => Promise<{ id: string } | null>
  syncDevGraph: (context: BuildGraphContext) => Promise<void>
  getTransformDependencies: (sourceId: string) => readonly string[]
  replaceTransformDependencies: (sourceId: string, dependencies: Iterable<string>) => void
  getEntryDependencies: (ownerId: string, options?: { preserveAliases: boolean }) => Array<{ kind: SidecarModuleKind, sourceId: string }>
}

/** 只复用本次同步输入规范化的路径读取，不向图更新回调或下一次登记保留缓存。 */
function normalizeDependencySources(owner: string, sources: Iterable<string>): [string, Set<string>] {
  return withRealpathScope(() => [normalizeSourceId(owner), new Set(Array.from(sources, normalizeSourceId))])
}

export function createModuleGraphService(): ModuleGraphService {
  const buildContexts = new Map<object, BuildGraphContext>()
  const buildContextTokens = new Map<object, object>()
  const pluginContexts = new Map<object, BuildGraphContext>()
  const pluginContextTokens = new Map<object, object>()
  let pluginContext: BuildGraphContext | undefined
  const warmupClosers = new Set<() => void>()
  function invalidateWarmupPaths() {
    for (const close of warmupClosers) {
      close()
    }
    warmupClosers.clear()
  }
  let devServerBinding: object | undefined
  let devServer: DevServerGraphHost | undefined
  let topologyRescan: TopologyRescanRequest | undefined
  const entryDependencies = new Map<string, Map<SidecarModuleKind, Map<string, string>>>()
  const pendingChanges = new Map<string, string>()
  const transformDependencies = new Map<string, Set<string>>()
  const usesUnbundledDevGraph = () => Boolean(devServer && !devServer.environments?.client?.bundledDev)

  const releaseBuildContext = (scope: object, token: object) => {
    if (buildContextTokens.get(scope) !== token) {
      return
    }
    buildContextTokens.delete(scope)
    buildContexts.delete(scope)
    if (pluginContextTokens.get(scope) === token) {
      pluginContextTokens.delete(scope)
      if (pluginContexts.delete(scope)) {
        pluginContext = undefined
        for (const context of pluginContexts.values()) {
          pluginContext = context
        }
      }
    }
  }

  const unbindBuildContext = (scope: object, context?: BuildGraphContext) => {
    const currentContext = buildContexts.get(scope)
    if (context && currentContext !== context) {
      return
    }
    // 显式关闭整个 scope 时，所有 hook 包装对象都随其释放。
    buildContextTokens.delete(scope)
    buildContexts.delete(scope)
    if (pluginContexts.delete(scope)) {
      pluginContextTokens.delete(scope)
      pluginContext = undefined
      for (const boundContext of pluginContexts.values()) {
        pluginContext = boundContext
      }
    }
  }

  const matchesDependency = (bindings: ReadonlyMap<string, string>, file: string) => {
    for (const [alias, sourceId] of bindings) {
      if (sourceId === file || normalizeSourceId(alias) === file) {
        return true
      }
    }
    return false
  }

  const hasRegisteredEntryDependency = (file: string) => {
    if (entryDependencies.has(file)) {
      return true
    }
    for (const dependenciesByKind of entryDependencies.values()) {
      for (const bindings of dependenciesByKind.values()) {
        if (matchesDependency(bindings, file)) {
          return true
        }
      }
    }
    return false
  }

  const collectFromBuildGraph = (file: string, affected: Set<string>) => {
    for (const [scope, buildContext] of buildContexts) {
      if (typeof buildContext.getModuleInfo !== 'function') {
        continue
      }
      const queued = collectBuildStartIds(buildContext, file)
      const enqueue = (importers?: Iterable<string>) => {
        if (importers) {
          for (const importer of importers) {
            queued.add(importer)
          }
        }
      }
      // 原生异步目标可能不在打包器模块列表里；直接从反向索引补齐起点。
      if (!queued.has(file)) {
        enqueue(getNativeAsyncImporters(scope, file))
      }
      // Set 迭代会访问新增项，同时按 scope 去重并截断环。
      for (const id of queued) {
        const logicalEntry = parseLogicalEntryId(id)
        if (logicalEntry) {
          affected.add(normalizeSourceId(logicalEntry.sourceId))
          if (logicalEntry.type !== 'layout') {
            continue
          }
        }
        const sidecar = parseSidecarModuleId(id)
        if (sidecar) {
          affected.add(normalizeSourceId(sidecar.ownerId))
        }
        const sidecarSource = parseSidecarSourceRequest(id)
        if (sidecarSource) {
          affected.add(normalizeSourceId(sidecarSource.ownerId))
        }
        const info = buildContext.getModuleInfo(id)
        enqueue(info?.importers)
        enqueue(info?.dynamicImporters)
        enqueue(getNativeAsyncImporters(scope, id))
      }
    }
  }

  const collectFromDevGraph = (file: string, affected: Set<string>, startNodes?: Set<DevModuleNode>) => {
    if (!devServer) {
      return
    }
    const queue = [...(startNodes ?? collectDevStartNodes(devServer, file))]
    const visited = new Set<DevModuleNode>()
    for (let index = 0; index < queue.length; index += 1) {
      const module = queue[index]!
      if (visited.has(module)) {
        continue
      }
      visited.add(module)
      const logicalEntry = module.id ? parseLogicalEntryId(module.id) : undefined
      if (logicalEntry) {
        affected.add(normalizeSourceId(logicalEntry.sourceId))
        if (logicalEntry.type !== 'layout') {
          continue
        }
      }
      const sidecar = module.id ? parseSidecarModuleId(module.id) : undefined
      if (sidecar) {
        affected.add(normalizeSourceId(sidecar.ownerId))
        continue
      }
      const sidecarSource = module.id ? parseSidecarSourceRequest(module.id) : undefined
      if (sidecarSource) {
        affected.add(normalizeSourceId(sidecarSource.ownerId))
        continue
      }
      for (const importer of module.importers ?? []) {
        if (!visited.has(importer)) {
          queue.push(importer)
        }
      }
    }
  }

  const collectAffectedEntries = (rawFile: string, kind?: SidecarModuleKind, startNodes?: Set<DevModuleNode>) => withRealpathScope(() => {
    const file = normalizeSourceId(rawFile)
    const affected = new Set<string>()
    for (const [ownerId, dependenciesByKind] of entryDependencies) {
      for (const [dependencyKind, bindings] of dependenciesByKind) {
        if ((!kind || dependencyKind === kind) && matchesDependency(bindings, file)) {
          affected.add(ownerId)
          break
        }
      }
    }
    if (kind) {
      return affected
    }
    if (usesUnbundledDevGraph()) {
      collectFromDevGraph(file, affected, startNodes)
    }
    else {
      collectFromBuildGraph(file, affected)
    }
    return affected
  })

  const warmDevModule = async (id: string, server: DevServerGraphHost, binding: object | undefined, visited: Set<string>) => {
    if (!server.transformRequest) {
      return
    }
    // 依赖的 URL 不等于模块 id；保留节点才能继续展开传递依赖。
    const queue: Array<string | DevModuleNode> = [id]
    for (let index = 0; index < queue.length; index += 1) {
      if (devServerBinding !== binding) {
        return
      }
      const target = queue[index]!
      const request = typeof target === 'string' ? target : target.url ?? target.id
      if (!request || visited.has(request)) {
        continue
      }
      visited.add(request)
      let module = typeof target === 'string' ? server.moduleGraph.getModuleById(request) : target
      // Vite 失效时清空 transformResult。已热节点仍须展开当前依赖，子节点可能独立失效。
      if (!module?.transformResult) {
        try {
          await server.transformRequest(request)
        }
        catch (error) {
          debug?.(`dev graph 预热跳过无法展开的 external 终点 ${request}: ${String(error)}`)
          continue
        }
        if (devServerBinding !== binding) {
          return
        }
        if (typeof target === 'string') {
          module = server.moduleGraph.getModuleById(request)
        }
      }
      for (const dependency of module?.importedModules ?? []) {
        const dependencyRequest = dependency.url ?? dependency.id
        if (dependencyRequest && !visited.has(dependencyRequest)) {
          queue.push(dependency)
        }
      }
    }
  }

  return {
    bindBuildContext(scope, context) {
      const token = {}
      buildContexts.set(scope, context)
      buildContextTokens.set(scope, token)
      return () => releaseBuildContext(scope, token)
    },
    unbindBuildContext,
    bindDevServer(server) {
      invalidateWarmupPaths()
      const binding = {}
      devServerBinding = binding
      devServer = server
      return () => {
        if (devServerBinding === binding) {
          invalidateWarmupPaths()
          devServerBinding = undefined
          devServer = undefined
        }
      }
    },
    bindPluginContext(scope, context) {
      // 同一构建的各 hook 可提供不同包装对象，能力仍归当前 scope 的构建租约。
      const token = buildContextTokens.get(scope) ?? {}
      pluginContexts.delete(scope)
      pluginContextTokens.set(scope, token)
      pluginContexts.set(scope, context)
      pluginContext = context
    },
    resetSession() {
      invalidateWarmupPaths()
      buildContexts.clear()
      buildContextTokens.clear()
      pluginContexts.clear()
      pluginContextTokens.clear()
      pluginContext = undefined
      devServer = undefined
      devServerBinding = undefined
      entryDependencies.clear()
      transformDependencies.clear()
      pendingChanges.clear()
      topologyRescan = undefined
    },
    collectAffectedEntries,
    getPendingChanges() {
      return Array.from(pendingChanges, ([file, event]) => ({ event, file }))
    },
    consumeTopologyRescan() {
      const request = topologyRescan
      topologyRescan = undefined
      return request
    },
    hasModule(rawFile) {
      return withRealpathScope(() => {
        const file = normalizeSourceId(rawFile)
        if (hasRegisteredEntryDependency(file)) {
          return true
        }
        if (devServer && usesUnbundledDevGraph()) {
          return hasDevModule(devServer, file)
        }
        for (const context of buildContexts.values()) {
          if (hasBuildModule(context, file)) {
            return true
          }
        }
        return false
      })
    },
    invalidate(rawFile) {
      invalidateWarmupPaths()
      return withRealpathScope(() => {
        const file = normalizeSourceId(rawFile)
        // 失效与反向遍历读取同一批起点。下一次编辑重新查询，保留别名与侧车变化。
        const startNodes = devServer && usesUnbundledDevGraph() ? collectDevStartNodes(devServer, file) : undefined
        const affected = collectAffectedEntries(file, undefined, startNodes)
        if (devServer && startNodes) {
          for (const module of startNodes) {
            devServer.moduleGraph.invalidateModule(module)
          }
        }
        return affected
      })
    },
    isLogicalLayoutEntry(rawFile) {
      const file = normalizeSourceId(rawFile)
      for (const byKind of entryDependencies.values()) {
        const bindings = byKind.get('layout')
        if (bindings && matchesDependency(bindings, file) && /\.(?:[cm]?[jt]sx?|vue)$/.test(file)) {
          return true
        }
      }
      return false
    },
    async load(options) {
      if (typeof pluginContext?.load !== 'function') {
        throw new TypeError('ModuleGraphService 尚未绑定支持 load 的 PluginContext。')
      }
      return await pluginContext.load(options)
    },
    replaceEntryDependencies(rawOwnerId, kind, sourceIds, resolveSourceId = normalizeSourceId) {
      const [ownerId, normalized] = withRealpathScope(() => {
        const bindings = new Map<string, string>()
        for (const source of sourceIds) {
          const alias = normalizeFsResolvedId(source)
          bindings.set(alias, resolveSourceId(alias))
        }
        return [normalizeSourceId(rawOwnerId), bindings] as const
      })
      let byKind = entryDependencies.get(ownerId)
      if (!byKind) {
        byKind = new Map()
        entryDependencies.set(ownerId, byKind)
      }
      if (normalized.size) {
        byKind.set(kind, normalized)
      }
      else {
        byKind.delete(kind)
      }
      if (!byKind.size) {
        entryDependencies.delete(ownerId)
      }
    },
    removeEntryDependencies(rawOwnerId) {
      entryDependencies.delete(normalizeSourceId(rawOwnerId))
    },
    recordChangedFile(rawFile, event) {
      invalidateWarmupPaths()
      const file = normalizeSourceId(rawFile)
      pendingChanges.set(file, event)
    },
    clearPendingChanges() {
      pendingChanges.clear()
    },
    requestTopologyRescan(reason, rawFile) {
      topologyRescan ??= {
        files: new Set<string>(),
        reasons: new Set<string>(),
      }
      topologyRescan.files.add(normalizeSourceId(rawFile))
      topologyRescan.reasons.add(reason)
    },
    async resolve(source, importer, options) {
      if (typeof pluginContext?.resolve === 'function') {
        return await pluginContext.resolve(source, importer, options)
      }
      // snapshot 之间没有活动构建，源码预分析由仍存活的 dev 宿主解析。
      const container = devServer?.environments?.client?.pluginContainer ?? devServer?.pluginContainer
      if (container) {
        return await container.resolveId(source, importer)
      }
      throw new TypeError('ModuleGraphService 尚未绑定支持 resolve 的 PluginContext 或 dev 宿主。')
    },
    async syncDevGraph(context) {
      // bundledDev 的模块图由 DevEngine 编译维护，不能在 buildEnd 再执行 unbundled transform。
      const server = devServer
      const binding = devServerBinding
      if (!server || !usesUnbundledDevGraph() || typeof context.getModuleIds !== 'function') {
        return
      }
      const logicalEntryIds = Array.from(context.getModuleIds()).filter(isLogicalEntryId)
      const visited = new Set<string>()
      if (!logicalEntryIds.length) {
        return
      }
      // 入口、侧车和 Vite 解析钩子共享本轮预热的成功路径；不能把结果保留到下一次同步。
      const paths = createBuildRealpathCache()
      paths.begin()
      warmupClosers.add(paths.close)
      try {
        const warm = paths.wrap(warmDevModule)
        await Promise.all(logicalEntryIds.map(id => warm(id, server, binding, visited)))
      }
      finally {
        warmupClosers.delete(paths.close)
        paths.close()
      }
    },
    getTransformDependencies(sourceId) {
      if (!transformDependencies.size) {
        return []
      }
      return [...transformDependencies.get(normalizeSourceId(sourceId)) ?? []]
    },
    replaceTransformDependencies(sourceId, dependencies) {
      const [id, next] = normalizeDependencySources(sourceId, dependencies)
      const previous = transformDependencies.get(id)
      if ((!previous && !next.size) || (previous?.size === next.size && [...next].every(file => previous.has(file)))) {
        return
      }
      if (next.size) {
        transformDependencies.set(id, next)
      }
      else {
        transformDependencies.delete(id)
      }
      // 让 Vite 在下次图预热时重新收集声明的转换依赖，反向边仍由 Vite 持有。
      for (const module of devServer ? collectDevStartNodes(devServer, id) : []) {
        devServer?.moduleGraph.invalidateModule?.(module)
      }
    },
    getEntryDependencies(rawOwnerId, options) {
      const ownerId = normalizeSourceId(rawOwnerId)
      const byKind = entryDependencies.get(ownerId)
      if (!byKind) {
        return []
      }
      const dependencies: Array<{ kind: SidecarModuleKind, sourceId: string }> = []
      for (const [kind, bindings] of byKind) {
        for (const sourceId of new Set(options?.preserveAliases ? bindings.keys() : bindings.values())) {
          dependencies.push({ kind, sourceId })
        }
      }
      return dependencies
    },
  }
}
