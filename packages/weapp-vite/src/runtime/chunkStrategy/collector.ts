import type { BuildModuleInfo } from '../../moduleGraph/types'
import { parseLogicalEntryId, parseSidecarModuleId, parseSidecarSourceRequest } from '../../moduleGraph/protocol'

/**
 * 汇总模块的静态与动态引用方（去重）。动态 `import()` 同样是运行时依赖，
 * 跨分包约束检查必须同时看到两种引用。
 */
export function collectModuleImporters(moduleInfo: BuildModuleInfo | null | undefined): string[] {
  const importers = moduleInfo?.importers ?? []
  const dynamicImporters = moduleInfo?.dynamicImporters ?? []
  if (!dynamicImporters.length) {
    return [...importers]
  }
  return Array.from(new Set([...importers, ...dynamicImporters]))
}

export interface ChunkingContextLike {
  getModuleInfo: (id: string) => BuildModuleInfo | null
}

interface SummarizeOptions extends CollectorOptions {
  importers: readonly string[]
  dynamicImporters?: readonly string[]
}

interface CollectorResult {
  prefixes: string[]
  hasRealMain: boolean
  ignored: string[]
}

interface CollectorState {
  cache: Map<string, CollectorResult>
  stack: Set<string>
}

interface EffectivePrefixCacheEntry {
  rootsKey: string
  tester: CollectorOptions['forceDuplicateTester']
  relativeAbsoluteSrcRoot: CollectorOptions['relativeAbsoluteSrcRoot']
  includeDynamicImporters: boolean
  resolveImporterRoot: CollectorOptions['resolveImporterRoot']
  cache: Map<string, CollectorResult>
}

let effectivePrefixCacheByCtx = new WeakMap<ChunkingContextLike, EffectivePrefixCacheEntry>()

/** 在分块注册表重置时清空按构建上下文缓存的前缀汇总表。 */
export function resetEffectivePrefixCache(): void {
  effectivePrefixCacheByCtx = new WeakMap()
}

interface CollectorOptions {
  ctx: ChunkingContextLike
  includeDynamicImporters?: boolean
  /** 返回消费方的输出包根。空串表示主包，未确定时继续追溯引用方。 */
  resolveImporterRoot?: (id: string, relativeId: string, info: BuildModuleInfo | null) => string | undefined
  relativeAbsoluteSrcRoot: (id: string) => string
  subPackageRoots: string[]
  forceDuplicateTester?: (relativeId: string, absoluteId: string) => boolean
}

function getConsumerImporters(info: BuildModuleInfo | null, includeDynamicImporters?: boolean) {
  const importers = info?.importers ?? []
  if (!includeDynamicImporters || !info?.dynamicImporters?.length) {
    return importers
  }
  // 静态引用不足以形成共享块的动态入口会独立输出到主包，不能穿透它把依赖下沉到分包。
  if (importers.length <= 1) {
    return []
  }
  return [...new Set([...importers, ...info.dynamicImporters])]
}

function resolveChunkGraphSourceId(id: string) {
  return parseLogicalEntryId(id)?.sourceId
    ?? parseSidecarModuleId(id)?.ownerId
    ?? parseSidecarSourceRequest(id)?.ownerId
    ?? id
}

export function resolveSubPackagePrefix(fileName: string, subPackageRoots: string[]): string {
  for (const root of subPackageRoots) {
    if (!root) {
      continue
    }
    if (fileName === root || fileName.startsWith(`${root}/`)) {
      return root
    }
  }
  return ''
}

function collectEffectivePrefixes(
  importer: string,
  options: CollectorOptions,
  state: CollectorState,
): CollectorResult {
  const cached = state.cache.get(importer)
  if (cached) {
    return {
      prefixes: [...cached.prefixes],
      hasRealMain: cached.hasRealMain,
      ignored: [...cached.ignored],
    }
  }

  if (state.stack.has(importer)) {
    return {
      prefixes: [''],
      hasRealMain: true,
      ignored: [],
    }
  }

  state.stack.add(importer)

  const {
    ctx,
    relativeAbsoluteSrcRoot,
    subPackageRoots,
    forceDuplicateTester,
  } = options

  const sourceImporter = resolveChunkGraphSourceId(importer)
  const relativeId = relativeAbsoluteSrcRoot(sourceImporter)
  const moduleInfo = ctx.getModuleInfo(importer)
  let prefix: string | undefined
  let importerParents: readonly string[]

  if (options.resolveImporterRoot) {
    prefix = options.resolveImporterRoot(importer, relativeId, moduleInfo)
    importerParents = collectModuleImporters(moduleInfo)
  }
  else {
    const subPackagePrefix = resolveSubPackagePrefix(relativeId, subPackageRoots)
    const isIndependentDynamicEntry = Boolean(
      options.includeDynamicImporters
      && moduleInfo?.dynamicImporters?.length
      && (moduleInfo.importers?.length ?? 0) <= 1,
    )
    prefix = subPackagePrefix && !isIndependentDynamicEntry ? subPackagePrefix : undefined
    importerParents = getConsumerImporters(moduleInfo, options.includeDynamicImporters)
  }

  if (prefix !== undefined) {
    const result: CollectorResult = {
      prefixes: [prefix],
      hasRealMain: !prefix,
      ignored: [],
    }
    state.cache.set(importer, result)
    state.stack.delete(importer)
    return result
  }

  const forcedDuplicate = forceDuplicateTester?.(relativeId, sourceImporter) ?? false

  if (!importerParents.length) {
    const result: CollectorResult = forcedDuplicate
      ? {
          prefixes: [],
          hasRealMain: false,
          ignored: [relativeId],
        }
      : {
          prefixes: [''],
          hasRealMain: true,
          ignored: [],
        }
    state.cache.set(importer, result)
    state.stack.delete(importer)
    return {
      prefixes: [...result.prefixes],
      hasRealMain: result.hasRealMain,
      ignored: [...result.ignored],
    }
  }

  const aggregatedPrefixes = new Set<string>()
  let hasRealMain = false
  const aggregatedIgnored: string[] = []

  for (const parent of importerParents) {
    const collectorResult = collectEffectivePrefixes(parent, options, state)
    for (const prefix of collectorResult.prefixes) {
      aggregatedPrefixes.add(prefix)
    }
    if (collectorResult.hasRealMain) {
      hasRealMain = true
    }
    if (collectorResult.ignored.length) {
      aggregatedIgnored.push(...collectorResult.ignored)
    }
  }

  if (!aggregatedPrefixes.size) {
    aggregatedPrefixes.add('')
    hasRealMain = true
  }

  const shouldIgnoreAsMain = !aggregatedPrefixes.has('') && importerParents.length > 0
  const ignored: string[] = shouldIgnoreAsMain || (forcedDuplicate && !aggregatedPrefixes.has(''))
    ? [relativeId]
    : []

  const result: CollectorResult = {
    prefixes: Array.from(aggregatedPrefixes),
    hasRealMain,
    ignored: Array.from(new Set([...aggregatedIgnored, ...ignored])),
  }

  state.cache.set(importer, result)
  state.stack.delete(importer)

  return {
    prefixes: [...result.prefixes],
    hasRealMain: result.hasRealMain,
    ignored: [...result.ignored],
  }
}

function resolveTopLevelImporters(options: SummarizeOptions) {
  if (!options.includeDynamicImporters || !options.dynamicImporters?.length) {
    return options.importers
  }
  // 顶层直接合并静态与动态消费者；动态入口隔离只用于中间模块的依赖穿透。
  return [...new Set([...options.importers, ...options.dynamicImporters])]
}

export function summarizeImportPrefixes(options: SummarizeOptions) {
  const importers = resolveTopLevelImporters(options)
  const summary: Record<string, number> = {}
  const ignoredImporters = new Set<string>()
  const {
    ctx,
    relativeAbsoluteSrcRoot,
    subPackageRoots,
    forceDuplicateTester,
    resolveImporterRoot,
  } = options
  const includeDynamicImporters = Boolean(options.includeDynamicImporters)
  const rootsKey = Array.isArray(subPackageRoots) ? subPackageRoots.join('\0') : ''
  let cacheEntry = ctx && typeof ctx === 'object' ? effectivePrefixCacheByCtx.get(ctx) : undefined
  if (
    !cacheEntry
    || cacheEntry.rootsKey !== rootsKey
    || cacheEntry.tester !== forceDuplicateTester
    || cacheEntry.relativeAbsoluteSrcRoot !== relativeAbsoluteSrcRoot
    || cacheEntry.includeDynamicImporters !== includeDynamicImporters
    || cacheEntry.resolveImporterRoot !== resolveImporterRoot
  ) {
    cacheEntry = {
      rootsKey,
      tester: forceDuplicateTester,
      relativeAbsoluteSrcRoot,
      includeDynamicImporters,
      resolveImporterRoot,
      cache: new Map(),
    }
    if (ctx && typeof ctx === 'object') {
      effectivePrefixCacheByCtx.set(ctx, cacheEntry)
    }
  }
  const state: CollectorState = {
    cache: cacheEntry.cache,
    stack: new Set(),
  }

  for (const importer of importers) {
    const { prefixes, ignored } = collectEffectivePrefixes(importer, options, state)

    for (const prefix of prefixes) {
      summary[prefix] = (summary[prefix] || 0) + 1
    }

    for (const entry of ignored) {
      ignoredImporters.add(entry)
    }
  }

  return {
    summary,
    ignoredMainImporters: Array.from(ignoredImporters),
  }
}

interface ModuleScopeAssertionOptions {
  moduleInfo: BuildModuleInfo | null
  moduleRoot: string
  relativeAbsoluteSrcRoot: (id: string) => string
  subPackageRoots: string[]
  moduleId: string
}

export function assertModuleScopedToRoot(options: ModuleScopeAssertionOptions) {
  const {
    moduleInfo,
    moduleRoot,
    relativeAbsoluteSrcRoot,
    subPackageRoots,
    moduleId,
  } = options

  const importers = collectModuleImporters(moduleInfo)
  if (!moduleRoot || !importers.length) {
    return
  }

  for (const importer of importers) {
    const sourceImporter = resolveChunkGraphSourceId(importer)
    const importerRoot = resolveSubPackagePrefix(relativeAbsoluteSrcRoot(sourceImporter), subPackageRoots)
    if (importerRoot !== moduleRoot) {
      const moduleLabel = relativeAbsoluteSrcRoot(moduleId)
      const importerLabel = relativeAbsoluteSrcRoot(sourceImporter)
      throw new Error(
        `[分包] 模块 "${moduleLabel}" 位于分包 "${moduleRoot}"，但被 "${importerLabel}" 引用，`
        + '请将该模块移动到主包或公共目录以进行跨分包共享。',
      )
    }
  }
}
