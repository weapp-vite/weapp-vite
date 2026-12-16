import type { SharedChunkMode, SharedChunkStrategy } from '../../types'
import type { ChunkingContextLike } from './collector'
import { removeExtensionDeep } from '@weapp-core/shared'
import { posix as path } from 'pathe'
import { normalizeRelativePath } from '../../utils/path'
import { assertModuleScopedToRoot, collectModuleImporters, resolveSubPackagePrefix, summarizeImportPrefixes } from './collector'
import { SHARED_CHUNK_VIRTUAL_PREFIX } from './constants'
import { getCachedSharedChunkName, getTakeImporters, markForceDuplicateSharedChunk, recordSharedChunkDiagnostics, setCachedSharedChunkName } from './state'

export interface ResolveSharedChunkNameOptions {
  id: string
  ctx: ChunkingContextLike
  subPackageRoots: Iterable<string>
  relativeAbsoluteSrcRoot: (id: string) => string
  strategy: SharedChunkStrategy
  sharedMode?: SharedChunkMode
  resolveSharedMode?: (relativeId: string, absoluteId: string) => SharedChunkMode
  resolveSharedPath?: (absoluteId: string, relativeId: string) => string | undefined
  /**
   * 可选判定函数：当返回 true 时，即使模块位于主包目录，也允许将其视为“可安全复制”的共享模块。
   * 参数分别为：基于 srcRoot 的相对路径、以及绝对 id。
   */
  forceDuplicateTester?: (relativeId: string, absoluteId: string) => boolean
}

interface ResolveTakeSharedChunkNameOptions {
  id: string
  ctx: ChunkingContextLike
  relativeAbsoluteSrcRoot: (id: string) => string
  subPackageRoots: string[]
  importers: string[]
}

function resolveTakeSharedChunkName(options: ResolveTakeSharedChunkNameOptions) {
  const {
    ctx,
    relativeAbsoluteSrcRoot,
    subPackageRoots,
    importers,
  } = options

  if (!importers.length) {
    return undefined
  }

  const { summary } = summarizeImportPrefixes({
    ctx,
    importers,
    relativeAbsoluteSrcRoot,
    subPackageRoots,
  })

  const keys = Object.keys(summary).filter(Boolean)
  if (!keys.length) {
    return undefined
  }

  const sharedName = createSharedChunkNameFromKeys(keys)
  markForceDuplicateSharedChunk(sharedName)
  return sharedName
}

function createSharedChunkNameFromKeys(keys: string[]) {
  const combination = keys
    .sort()
    // Rolldown 会将分隔符 `+` 转成 `_`，两者与转义标记 `~` 都不能原样出现在分包名中。
    .map(root => root.replace(/[^a-z\d-]/gi, char => `~${char.charCodeAt(0).toString(16).padStart(4, '0')}`))
    .join('+')
  return `${SHARED_CHUNK_VIRTUAL_PREFIX}/${combination}/common`
}

function createSingleConsumerSharedChunkName(prefixes: string[]) {
  const prefix = prefixes[0]
  return prefix ? path.join(prefix, 'common') : 'common'
}

export function resolveSharedChunkName(options: ResolveSharedChunkNameOptions): string | undefined {
  const {
    id,
    ctx,
    relativeAbsoluteSrcRoot,
    subPackageRoots,
    strategy,
    sharedMode,
    resolveSharedMode,
    resolveSharedPath,
    forceDuplicateTester,
  } = options

  const cached = getCachedSharedChunkName(id)
  if (cached !== undefined) {
    return cached ?? undefined
  }

  const subPackageRootList = Array.from(subPackageRoots)
  const moduleInfo = ctx.getModuleInfo(id)
  const relativeId = relativeAbsoluteSrcRoot(id)
  const resolvedMode = resolveSharedMode?.(relativeId, id) ?? sharedMode ?? 'common'

  if (resolvedMode === 'inline') {
    setCachedSharedChunkName(id, undefined)
    return undefined
  }

  if (resolvedMode === 'path') {
    if (collectModuleImporters(moduleInfo).length <= 1) {
      setCachedSharedChunkName(id, undefined)
      return undefined
    }

    const moduleRoot = resolveSubPackagePrefix(relativeId, subPackageRootList)
    if (moduleRoot) {
      assertModuleScopedToRoot({
        moduleInfo,
        moduleRoot,
        relativeAbsoluteSrcRoot,
        subPackageRoots: subPackageRootList,
        moduleId: id,
      })
    }

    const candidate = resolveSharedPath?.(id, relativeId) ?? relativeId
    const normalized = normalizeRelativePath(candidate)
    if (!normalized || normalized.startsWith('..')) {
      setCachedSharedChunkName(id, undefined)
      return undefined
    }
    const sharedName = removeExtensionDeep(normalized)
    if (!sharedName || sharedName === '.') {
      setCachedSharedChunkName(id, undefined)
      return undefined
    }
    setCachedSharedChunkName(id, sharedName)
    return sharedName
  }

  const takeImporters = getTakeImporters(id)
  if (takeImporters?.size) {
    const takeSharedName = resolveTakeSharedChunkName({
      id,
      ctx,
      relativeAbsoluteSrcRoot,
      subPackageRoots: subPackageRootList,
      importers: Array.from(takeImporters),
    })
    if (takeSharedName) {
      setCachedSharedChunkName(id, takeSharedName)
      return takeSharedName
    }
  }
  if (strategy === 'hoist') {
    const moduleRoot = resolveSubPackagePrefix(relativeId, subPackageRootList)

    if (moduleRoot) {
      assertModuleScopedToRoot({
        moduleInfo,
        moduleRoot,
        relativeAbsoluteSrcRoot,
        subPackageRoots: subPackageRootList,
        moduleId: id,
      })
      if (!moduleInfo?.importers || moduleInfo.importers.length <= 1) {
        setCachedSharedChunkName(id, undefined)
        return undefined
      }
      const sharedName = path.join(moduleRoot, 'common')
      setCachedSharedChunkName(id, sharedName)
      return sharedName
    }

    if (!moduleInfo?.importers || moduleInfo.importers.length <= 1) {
      setCachedSharedChunkName(id, undefined)
      return undefined
    }

    // 静态复用决定是否抽块，落到单个分包前还要确认所有动态引用也来自该分包。
    // TODO(dynamicImports): `dynamicImports: 'native'` 在 transform 阶段就把跨分包 `import()` 改写为
    // `require.async`，Rolldown 图中不存在对应动态边，hoist 与 duplicate 都无法把这类消费方计入判定，
    // 待该模式单独支持。
    const { summary } = summarizeImportPrefixes({
      ctx,
      importers: moduleInfo.importers,
      dynamicImporters: moduleInfo.dynamicImporters,
      includeDynamicImporters: true,
      relativeAbsoluteSrcRoot,
      subPackageRoots: subPackageRootList,
    })
    const consumerRoots = Object.keys(summary)
    const sharedName = consumerRoots.length === 1
      ? createSingleConsumerSharedChunkName(consumerRoots)
      : 'common'
    setCachedSharedChunkName(id, sharedName)
    return sharedName
  }

  if (!moduleInfo?.importers || moduleInfo.importers.length <= 1) {
    setCachedSharedChunkName(id, undefined)
    return undefined
  }

  const { summary, ignoredMainImporters } = summarizeImportPrefixes({
    ctx,
    importers: moduleInfo.importers,
    dynamicImporters: moduleInfo.dynamicImporters,
    includeDynamicImporters: true,
    relativeAbsoluteSrcRoot,
    subPackageRoots: subPackageRootList,
    forceDuplicateTester,
  })

  const keys = Object.keys(summary)
  if (keys.length === 0) {
    setCachedSharedChunkName(id, undefined)
    return undefined
  }

  if (keys.length === 1) {
    const sharedName = createSingleConsumerSharedChunkName(keys)
    setCachedSharedChunkName(id, sharedName)
    return sharedName
  }

  const hasMainImporter = keys.includes('')
  if (strategy === 'duplicate' && !hasMainImporter) {
    const sharedName = createSharedChunkNameFromKeys(keys)
    if (ignoredMainImporters.length) {
      recordSharedChunkDiagnostics(sharedName, ignoredMainImporters)
    }
    setCachedSharedChunkName(id, sharedName)
    return sharedName
  }

  setCachedSharedChunkName(id, 'common')
  return 'common'
}
