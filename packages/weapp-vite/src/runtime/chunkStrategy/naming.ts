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
  /**
   * 是否为第三方依赖模块。hoist + common 下 vendor 使用 `vendors` 桶：
   * 同一普通分包内复用或需要动态成块时落到 `<分包根>/vendors`；
   * 主包内复用或跨包复用落到根 `vendors`；仅单个静态消费者的依赖不单独抽块。
   */
  vendor?: boolean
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
    vendor = false,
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
      bucket: strategy === 'hoist' && vendor ? 'vendors' : 'common',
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
      if (vendor) {
        if (collectModuleImporters(moduleInfo).length <= 1 && !moduleInfo?.dynamicImporters?.length) {
          setCachedSharedChunkName(id, undefined)
          return undefined
        }
      }
      else if (!moduleInfo?.importers || moduleInfo.importers.length <= 1) {
        setCachedSharedChunkName(id, undefined)
        return undefined
      }
      const sharedName = path.join(moduleRoot, vendor ? 'vendors' : 'common')
      setCachedSharedChunkName(id, sharedName)
      return sharedName
    }

    const moduleImporters = collectModuleImporters(moduleInfo)
    const isShared = moduleImporters.length > 1
    const hasDynamicImporter = Boolean(moduleInfo?.dynamicImporters?.length)

    if (vendor) {
      if (!isShared && !hasDynamicImporter) {
        setCachedSharedChunkName(id, undefined)
        return undefined
      }
    }
    else if (!moduleInfo?.importers || moduleInfo.importers.length <= 1) {
      setCachedSharedChunkName(id, undefined)
      return undefined
    }

    // 普通模块由静态复用决定是否抽块；vendor 只有多个消费者或动态引用才抽块。
    // 落到单个分包前还要确认所有动态引用也来自该分包。
    // TODO(dynamicImports): `dynamicImports: 'native'` 在 transform 阶段就把跨分包 `import()` 改写为
    // `require.async`，Rolldown 图中不存在对应动态边，hoist 与 duplicate 都无法把这类消费方计入判定，
    // 待该模式单独支持。
    const { summary } = summarizeImportPrefixes({
      ctx,
      importers: moduleImporters,
      dynamicImporters: moduleInfo?.dynamicImporters,
      includeDynamicImporters: true,
      relativeAbsoluteSrcRoot,
      subPackageRoots: subPackageRootList,
    })
    const consumerRoots = Object.keys(summary)
    const [root] = consumerRoots
    const bucket = vendor ? 'vendors' : 'common'
    // 单静态消费者的 vendor 已在上面内联；其余 vendor 按消费者根或动态成块落到对应 vendors 桶。
    const singleSubPackage = consumerRoots.length === 1 && root
    let sharedName: string | undefined
    if (singleSubPackage) {
      sharedName = path.join(root, bucket)
    }
    else if (isShared || consumerRoots.length > 1 || (vendor && hasDynamicImporter)) {
      sharedName = bucket
    }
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
