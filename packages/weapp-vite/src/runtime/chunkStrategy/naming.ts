import type { SharedChunkMode, SharedChunkStrategy } from '../../types'
import type { ChunkingContextLike, ImporterRootResolver } from './collector'
import { removeExtensionDeep } from '@weapp-core/shared'
import { posix as path } from 'pathe'
import { nativeAsyncOutput } from '../../moduleGraph/nativeAsync'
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
  /**
   * 是否为第三方依赖模块。hoist + common 下 vendor 使用 `vendors` 桶：
   * 同一普通分包内复用或需要动态成块时落到 `<分包根>/vendors`；
   * 主包内复用或跨包复用落到根 `vendors`；仅单个静态消费者的依赖不单独抽块。
   */
  isVendor?: (id: string) => boolean
  resolveHoistRoot?: ImporterRootResolver
  resolvePreservedName?: (id: string, ctx: ChunkingContextLike) => string | undefined
}

interface ResolveTakeSharedChunkNameOptions {
  id: string
  ctx: ChunkingContextLike
  relativeAbsoluteSrcRoot: (id: string) => string
  subPackageRoots: string[]
  importers: string[]
  bucket?: string
}

function resolveTakeSharedChunkName(options: ResolveTakeSharedChunkNameOptions) {
  const {
    ctx,
    relativeAbsoluteSrcRoot,
    subPackageRoots,
    importers,
    bucket = 'common',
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

  const sharedName = createSharedChunkNameFromKeys(keys, bucket)
  markForceDuplicateSharedChunk(sharedName)
  return sharedName
}

function createSharedChunkNameFromKeys(keys: string[], bucket = 'common') {
  const combination = keys
    .sort()
    // Rolldown 会将分隔符 `+` 转成 `_`，两者与转义标记 `~` 都不能原样出现在分包名中。
    .map(root => root.replace(/[^a-z\d-]/gi, char => `~${char.charCodeAt(0).toString(16).padStart(4, '0')}`))
    .join('+')
  return `${SHARED_CHUNK_VIRTUAL_PREFIX}/${combination}/${bucket}`
}

function createSingleConsumerSharedChunkName(prefixes: string[]) {
  const prefix = prefixes[0]
  return prefix ? path.join(prefix, 'common') : 'common'
}

/** 复用策略函数，模块图和分包根始终取自当前构建。 */
export function createHoistRootResolver(options: Pick<ResolveSharedChunkNameOptions, 'resolvePreservedName' | 'resolveSharedMode' | 'resolveSharedPath' | 'isVendor'>): ImporterRootResolver {
  const { resolvePreservedName, resolveSharedMode, resolveSharedPath, isVendor } = options
  return (importer, relative, info, { ctx, subPackageRoots: subPackageRootList }) => {
    const preserved = resolvePreservedName?.(importer, ctx)
    if (preserved) {
      return resolveSubPackagePrefix(preserved, subPackageRootList)
    }
    const staticCount = info?.importers?.length ?? 0
    const dynamic = Boolean(info?.dynamicImporters?.length)
    if (info?.isEntry || (!staticCount && !dynamic)) {
      return resolveSubPackagePrefix(relative, subPackageRootList)
    }
    const mode = resolveSharedMode?.(relative, importer) ?? 'common'
    if (mode === 'path' && collectModuleImporters(info).length > 1) {
      return resolveSubPackagePrefix(resolveSharedPath?.(importer, relative) ?? relative, subPackageRootList)
    }
    // 分包源码也可能成为主包的独立动态入口。只有参与命名的共享模块才随消费方落位。
    const grouped = mode === 'common' && (staticCount > 1 || (dynamic && isVendor?.(importer)))
    if (!grouped && (dynamic || staticCount > 1)) {
      return ''
    }
    return undefined
  }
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
    isVendor,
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

  // 异步调用方只决定可达性；实际加载共享代码的是按 fileName 发射的目标入口。
  const asyncOutput = nativeAsyncOutput(moduleInfo?.meta)
  const vendor = strategy === 'hoist' && isVendor?.(id)
  const takeImporters = getTakeImporters(id)
  if (takeImporters?.size) {
    const takeSharedName = resolveTakeSharedChunkName({
      id,
      ctx,
      relativeAbsoluteSrcRoot,
      subPackageRoots: subPackageRootList,
      importers: Array.from(takeImporters),
      bucket: vendor ? 'vendors' : 'common',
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
    }

    const staticCount = moduleInfo?.importers?.length ?? 0
    const hasDynamicImporter = Boolean(moduleInfo?.dynamicImporters?.length)
    if (staticCount <= 1 && !(vendor && hasDynamicImporter)) {
      setCachedSharedChunkName(id, undefined)
      return undefined
    }

    const { summary } = summarizeImportPrefixes({
      ctx,
      importers: moduleInfo?.importers ?? [],
      dynamicImporters: moduleInfo?.dynamicImporters,
      includeDynamicImporters: true,
      relativeAbsoluteSrcRoot,
      subPackageRoots: subPackageRootList,
      resolveImporterRoot: options.resolveHoistRoot ?? createHoistRootResolver(options),
    })
    if (asyncOutput) {
      summary[resolveSubPackagePrefix(asyncOutput, subPackageRootList)] = 1
    }
    const roots = Object.keys(summary)
    const bucket = vendor ? 'vendors' : 'common'
    const sharedName = roots.length === 1 && roots[0] ? path.join(roots[0], bucket) : bucket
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

  if (asyncOutput) {
    summary[resolveSubPackagePrefix(asyncOutput, subPackageRootList)] = 1
  }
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
