import type { OutputBundle, OutputChunk } from 'rolldown'
import type { RuntimeChunkDuplicatePayload, SharedChunkDuplicatePayload, VendorChunkLocalizationDetail } from '../../../../runtime/chunkStrategy'
import type { SubPackageMetaValue } from '../../../../types'
import type { CorePluginState } from '../../helpers'
import type { BundleChunkSnapshot } from '../../helpers/bundle'
import type { ChunkScriptAnalysisCache } from './rewrite'
import { WEVU_APP_SHELL_VIRTUAL_PREFIX } from '@weapp-core/constants'
import { resolveAstEngine } from '../../../../ast'
import logger from '../../../../logger'
import { parseLogicalEntryId } from '../../../../moduleGraph/protocol'
import { shouldRewriteBundleNpmImports } from '../../../../platform'
import { applyRuntimeChunkLocalization, applySharedChunkStrategy, applyVendorChunkLocalization, DEFAULT_SHARED_CHUNK_STRATEGY } from '../../../../runtime/chunkStrategy'
import { resolveRequestRuntimeOptions } from '../../../../runtime/config/internal/injectRequestGlobals'
import { getHmrRuntimeSession } from '../../../../runtime/hmrRuntimeSession'
import { resolveNpmBuildCandidateDependencyRecordSync } from '../../../../runtime/npmPlugin/service'
import { isWevuStableVendorFileName } from '../../../../runtime/wevuModules'
import { toPosixPath } from '../../../../utils'
import { createHmrProfileCheckpoint, recordHmrProfileDuration } from '../../../../utils/hmrProfile'
import { normalizeFsResolvedId } from '../../../../utils/resolvedId'
import { emitStyleSidecarAsset } from '../../../css'
import { normalizePreprocessorStyleAssets, pruneUneventedDevHmrChunks } from '../../../outputFinalizer'
import { shouldPublishClassicGeneration } from '../../../outputFinalizer/classicGeneration'
import {
  createBundleChunkSnapshot,
  filterPluginBundleOutputs,
  formatBytes,
  refreshPartialSharedChunkImporters,
  refreshSharedChunkImporters,
  removeImplicitPagePreloads,
  rewriteWevuInternalRuntimeImports,
  stabilizeWevuRuntimeChunkAccess,
  syncChunkImportsFromRequireCalls,
} from '../../helpers'
import { injectAppPreludeCode, resolveAppPreludeCode, resolveAppPreludeOptions } from './appPrelude'
import { PRETTY_NODE_MODULES_RE } from './constants'
import { collectNativePublicationDependencies, registerNativePublicationDependencies } from './nativePublicationDependencies'
import { readPreConsumerOutputFileNames } from './preConsumerOutputs'
import {
  injectAxiosFetchAdapterEnv,
  injectRequestGlobalsAppRegistration,
  injectRequestGlobalsBundleRuntime,
  injectRequestGlobalsLocalBindings,
  injectRequestGlobalsPassiveBindings,
  inlineRequestGlobalsAppRegisteredInstallerChunks,
  moveInstallerChunkPath,
  resolveRequestGlobalsEagerTargets,
} from './requestGlobals'
import { getSessionRequestGlobalsAnalysisCache } from './requestGlobals/analysis'
import {
  rewriteBundleDynamicGlobalResolution,
  rewriteBundleNpmImportsByPlatform,
  rewriteBundleNpmImportsToLocalRoots,
  rewriteBundlePlatformApi,
  rewriteChunkNpmImportsToLocalRoot,
  rewriteJsonNpmImportsToLocalRoot,
  warmupBundleScriptAnalysis,
} from './rewrite'
import { ContentAnalysisCache } from './rewrite/contentAnalysisCache'

function resolveInjectWeapiGlobalName(state: CorePluginState) {
  const injectWeapi = state.ctx.configService.weappViteConfig?.injectWeapi
  if (!injectWeapi) {
    return null
  }
  const enabled = typeof injectWeapi === 'object' ? injectWeapi.enabled === true : injectWeapi === true
  if (!enabled || typeof injectWeapi !== 'object' || injectWeapi.replaceWx !== true) {
    return null
  }
  return injectWeapi.globalName?.trim() || 'wpi'
}

function hasChunkOutputs(bundle: OutputBundle) {
  return Object.values(bundle).some(output => output?.type === 'chunk')
}

function requiresClassicRootPublication(state: CorePluginState) {
  return !state.subPackageMeta
    && state.resolvedConfig?.build?.write !== false
    && state.resolvedConfig?.experimental?.bundledDev !== true
    && shouldPublishClassicGeneration(state.ctx)
}

function pruneHmrMetadataOnlyChunks(bundle: OutputBundle, state: CorePluginState) {
  if (
    !state.ctx.configService.isDev
    || !state.hmrState.hasBuiltOnce
    || !state.hmrState.skipSharedChunkRefresh
    // classic 由原生 input 重新生成完整注册图，资产更新也需要根入口发出完整重载信号。
    || requiresClassicRootPublication(state)
  ) {
    return hasChunkOutputs(bundle)
  }

  for (const [fileName, output] of Object.entries(bundle)) {
    if (output?.type === 'chunk') {
      delete bundle[fileName]
    }
  }
  return false
}

function isAssetOnlyDevHmrBundle(hasChunkOutput: boolean, state: CorePluginState) {
  return state.ctx.configService.isDev
    && state.hmrState.hasBuiltOnce
    && state.hmrState.skipSharedChunkRefresh
    && !hasChunkOutput
}

function isStableHmrSharedChunk(fileName: string) {
  return fileName.startsWith('weapp-vendors/')
    || (!fileName.includes('/') && fileName !== 'app.js')
}

function isRuntimeVendorSharedChunk(fileName: string) {
  return !isWevuStableVendorFileName(fileName)
    && fileName.startsWith('weapp-vendors/')
    && /(?:^|[-/])[\w-]*runtime[\w-]*(?:[-.]|$)/.test(fileName)
}

function addEmittedChunkFileName(
  emittedChunkFileNames: Set<string> | undefined,
  fileName: string,
  chunk: OutputChunk,
) {
  if (!emittedChunkFileNames) {
    return
  }
  emittedChunkFileNames.add(fileName)
  if (chunk.fileName) {
    emittedChunkFileNames.add(chunk.fileName)
  }
}

export function createSubPackageMatcher(subPackageRoots: string[]) {
  const candidates = subPackageRoots.map(root => ({
    prefix: `${root}/`,
    root,
  }))
  const cache = new Map<string, string | undefined>()

  return function matchSubPackage(filePath: string) {
    const cached = cache.get(filePath)
    if (cached !== undefined || cache.has(filePath)) {
      return cached
    }

    let matched: string | undefined
    for (const { prefix, root } of candidates) {
      if (filePath === root || filePath.startsWith(prefix)) {
        matched = root
        break
      }
    }
    cache.set(filePath, matched)
    return matched
  }
}

function createBundleChunkResolver(bundle: OutputBundle) {
  const chunksByFileName = new Map<string, OutputChunk>()
  for (const [fileName, output] of Object.entries(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const chunk = output as OutputChunk
    chunksByFileName.set(fileName, chunk)
    if (chunk.fileName) {
      chunksByFileName.set(chunk.fileName, chunk)
    }
  }

  return (fileName: string) => chunksByFileName.get(fileName)
}

async function emitCurrentStyleSidecarAssets(this: any, state: CorePluginState, bundle: OutputBundle) {
  const files = [...state.hmrState.styleSidecarFiles ?? []]
  for (const file of files) {
    await emitStyleSidecarAsset(state.ctx, this, bundle, file, state.resolvedConfig)
  }
}

function resolveImportedChunkId(importerFileName: string, imported: string) {
  if (!imported.startsWith('.')) {
    return imported
  }
  const importerSegments = importerFileName.split('/')
  importerSegments.pop()
  for (const segment of imported.split('/')) {
    if (!segment || segment === '.') {
      continue
    }
    if (segment === '..') {
      importerSegments.pop()
      continue
    }
    importerSegments.push(segment)
  }
  return importerSegments.join('/')
}

function collectResolvedImportedChunkIds(
  importedChunkIds: Set<string>,
  importerFileName: string,
  imports: unknown,
) {
  if (!Array.isArray(imports)) {
    return
  }
  for (const imported of imports) {
    if (typeof imported !== 'string') {
      continue
    }
    importedChunkIds.add(resolveImportedChunkId(importerFileName, imported))
  }
}

export function isActiveHmrEntryFacade(
  facadeModuleId: string | null | undefined,
  activeEntryIds: Set<string> | undefined,
) {
  if (!facadeModuleId || !activeEntryIds?.size) {
    return false
  }
  if (activeEntryIds.has(facadeModuleId)) {
    return true
  }
  const sourceId = facadeModuleId.startsWith(WEVU_APP_SHELL_VIRTUAL_PREFIX)
    ? facadeModuleId.slice(WEVU_APP_SHELL_VIRTUAL_PREFIX.length)
    : parseLogicalEntryId(facadeModuleId)?.sourceId
  return sourceId ? activeEntryIds.has(normalizeFsResolvedId(sourceId)) : false
}

export function collectActiveHmrImportedChunkIds(bundle: OutputBundle, activeEntryIds?: Set<string>) {
  if (!activeEntryIds?.size) {
    return new Set<string>()
  }
  const importedChunkIds = new Set<string>()
  for (const [bundleFileName, output] of Object.entries(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const chunk = output as OutputChunk
    if (!isActiveHmrEntryFacade(chunk.facadeModuleId, activeEntryIds)) {
      continue
    }
    const importerFileName = chunk.fileName || bundleFileName
    collectResolvedImportedChunkIds(importedChunkIds, importerFileName, chunk.imports)
    collectResolvedImportedChunkIds(importedChunkIds, importerFileName, chunk.dynamicImports)
  }
  return importedChunkIds
}

export function mergeActiveHmrEntryIds(
  lastHmrEntryIds: Set<string> | undefined,
  lastEmittedEntryIds: Set<string> | undefined,
) {
  if (!lastHmrEntryIds?.size) {
    return lastEmittedEntryIds
  }
  if (!lastEmittedEntryIds?.size) {
    return lastHmrEntryIds
  }
  return new Set([...lastHmrEntryIds, ...lastEmittedEntryIds])
}

function resolveActiveHmrEntryIds(state: CorePluginState) {
  return mergeActiveHmrEntryIds(
    state.hmrState.lastHmrEntryIds,
    state.hmrState.lastEmittedEntryIds,
  )
}

function shouldRewriteDevHmrChunk(
  fileName: string,
  output: OutputBundle[string],
  state: CorePluginState,
  activeEntryIds: Set<string> | undefined,
  activeImportedChunkIds: Set<string>,
) {
  if (output?.type !== 'chunk') {
    return true
  }

  if (!activeEntryIds?.size) {
    return true
  }

  const chunk = output as OutputChunk
  if (requiresClassicRootPublication(state) && chunk.isEntry && fileName === 'app.js') {
    return true
  }
  if (isActiveHmrEntryFacade(chunk.facadeModuleId, activeEntryIds)) {
    return true
  }
  if (state.hmrState.affectedSharedChunkIds?.has(fileName) || state.hmrState.affectedSharedChunkIds?.has(chunk.fileName)) {
    return true
  }
  // 发布计划已保留的传递依赖也必须完成重写，不能只处理入口的直接 import。
  const emittedChunkFileNames = state.ctx.runtimeState?.build?.hmr?.lastEmittedChunkFileNames
  if (emittedChunkFileNames?.has(fileName) || emittedChunkFileNames?.has(chunk.fileName)) {
    return true
  }
  return activeImportedChunkIds.has(fileName)
}

function resolveDevHmrRewriteBundle(
  bundle: OutputBundle,
  state: CorePluginState,
  precomputedActiveImportedChunkIds?: Set<string>,
) {
  if (
    !state.ctx.configService.isDev
    || !state.hmrState.hasBuiltOnce
    || state.hmrState.didEmitAllEntries
    // 元数据批次保留了全部原生 chunk，必须完成全部转换后再按最终字节去重。
    || (state.hmrState.skipSharedChunkRefresh && requiresClassicRootPublication(state))
  ) {
    return bundle
  }

  const rewriteBundle: OutputBundle = {}
  const activeEntryIds = resolveActiveHmrEntryIds(state)
  const activeImportedChunkIds = precomputedActiveImportedChunkIds
    ?? collectActiveHmrImportedChunkIds(bundle, activeEntryIds)
  for (const [fileName, output] of Object.entries(bundle)) {
    if (shouldRewriteDevHmrChunk(fileName, output, state, activeEntryIds, activeImportedChunkIds)) {
      rewriteBundle[fileName] = output
    }
  }
  return rewriteBundle
}

function createDevHmrRuntimeRewriteSnapshot(
  bundle: OutputBundle,
  rewriteBundle: OutputBundle,
) {
  if (bundle === rewriteBundle) {
    return createBundleChunkSnapshot(bundle)
  }

  const fullSnapshot = createBundleChunkSnapshot(bundle)
  const rewriteSnapshot = createBundleChunkSnapshot(rewriteBundle)
  return {
    ...rewriteSnapshot,
    chunkFileNames: fullSnapshot.chunkFileNames,
    vendorChunks: fullSnapshot.vendorChunks,
    wevuChunks: fullSnapshot.wevuChunks,
    wevuChunkFileNames: fullSnapshot.wevuChunkFileNames,
  } satisfies BundleChunkSnapshot
}

export function shouldWarmupBundleScriptAnalysis(options: {
  rewritesBundleNpmImports: boolean
  hasNpmBuildCandidateDependencies: boolean
  hasLocalRootNpmRewriteTargets: boolean
  hasPlatformApiRewrite: boolean
}) {
  return !options.rewritesBundleNpmImports && (
    options.hasNpmBuildCandidateDependencies
    || options.hasLocalRootNpmRewriteTargets
    || options.hasPlatformApiRewrite
  )
}

function prunePartialHmrStableSharedChunks(bundle: OutputBundle, state: CorePluginState, publicationDependencies: ReadonlySet<string>) {
  if (
    !state.ctx.configService.isDev
    || !state.hmrState.hasBuiltOnce
    || state.hmrState.didEmitAllEntries
    || state.hmrState.skipSharedChunkRefresh
    || !state.hmrState.lastEmittedEntryIds?.size
  ) {
    return undefined
  }

  const activeEntryIds = resolveActiveHmrEntryIds(state)
  const activeImportedChunkIds = new Set<string>()
  const pendingRuntimeVendorChunks: Array<{ fileName: string, chunk: OutputChunk }> = []
  const emittedChunkFileNames = state.ctx.runtimeState?.build?.hmr?.lastEmittedChunkFileNames
  for (const [fileName, output] of Object.entries(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }

    const chunk = output as OutputChunk
    if (isActiveHmrEntryFacade(chunk.facadeModuleId, activeEntryIds)) {
      const importerFileName = chunk.fileName || fileName
      addEmittedChunkFileName(emittedChunkFileNames, fileName, chunk)
      collectResolvedImportedChunkIds(activeImportedChunkIds, importerFileName, chunk.imports)
      collectResolvedImportedChunkIds(activeImportedChunkIds, importerFileName, chunk.dynamicImports)
    }

    if (publicationDependencies.has(toPosixPath(chunk.fileName))) {
      continue
    }

    if (!isStableHmrSharedChunk(fileName)) {
      continue
    }
    const knownImporters = state.hmrSharedChunkImporters.get(fileName)
    if (!knownImporters?.size) {
      delete bundle[fileName]
      continue
    }

    const isAffectedSharedChunk = state.hmrState.affectedSharedChunkIds?.has(fileName) === true
      || (output.fileName ? state.hmrState.affectedSharedChunkIds?.has(output.fileName) === true : false)
    if (isAffectedSharedChunk) {
      addEmittedChunkFileName(emittedChunkFileNames, fileName, chunk)
      continue
    }

    if (isRuntimeVendorSharedChunk(fileName)) {
      pendingRuntimeVendorChunks.push({ fileName, chunk })
      continue
    }

    let isCompleteSharedChunkRefresh = true
    for (const entryId of knownImporters) {
      if (!activeEntryIds?.has(entryId)) {
        isCompleteSharedChunkRefresh = false
        break
      }
    }
    if (!isCompleteSharedChunkRefresh) {
      delete bundle[fileName]
      continue
    }

    addEmittedChunkFileName(emittedChunkFileNames, fileName, chunk)
  }

  for (const { fileName, chunk } of pendingRuntimeVendorChunks) {
    if (activeImportedChunkIds.has(fileName) || (chunk.fileName ? activeImportedChunkIds.has(chunk.fileName) : false)) {
      addEmittedChunkFileName(emittedChunkFileNames, fileName, chunk)
      continue
    }

    const knownImporters = state.hmrSharedChunkImporters.get(fileName)
    let isCompleteSharedChunkRefresh = true
    for (const entryId of knownImporters ?? []) {
      if (!activeEntryIds?.has(entryId)) {
        isCompleteSharedChunkRefresh = false
        break
      }
    }
    if (!isCompleteSharedChunkRefresh) {
      delete bundle[fileName]
      continue
    }

    addEmittedChunkFileName(emittedChunkFileNames, fileName, chunk)
  }
  return activeImportedChunkIds
}

function retainFullEntryHmrChunks(bundle: OutputBundle, state: CorePluginState) {
  if (
    !state.ctx.configService.isDev
    || !state.hmrState.hasBuiltOnce
    || !state.hmrState.didEmitAllEntries
  ) {
    return
  }

  const emittedChunkFileNames = state.ctx.runtimeState?.build?.hmr?.lastEmittedChunkFileNames
  if (!emittedChunkFileNames?.size) {
    return
  }

  for (const [fileName, output] of Object.entries(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    addEmittedChunkFileName(emittedChunkFileNames, fileName, output as OutputChunk)
  }
}

export function createGenerateBundleHook(state: CorePluginState, isPluginBuild: boolean) {
  const { ctx, subPackageMeta } = state
  const { scanService, configService } = ctx
  const astEngine = resolveAstEngine(configService.weappViteConfig)
  // 同一编译 session 复用纯内容事实；容量有界，构建代次仍独立持有 chunk 与 hook。
  const contentAnalysisCache = configService.isDev ? new ContentAnalysisCache() : undefined
  const requestGlobalsAnalysisCache = configService.isDev
    ? getSessionRequestGlobalsAnalysisCache(getHmrRuntimeSession(ctx), configService)
    : undefined
  const injectRequestGlobalsOptions = resolveRequestRuntimeOptions({
    appPrelude: configService.weappViteConfig?.appPrelude,
    webRuntime: configService.weappViteConfig?.injectWebRuntimeGlobals,
    injectRequestGlobals: configService.weappViteConfig?.injectRequestGlobals,
  }, configService.packageJson, message => logger.warn(message))
  const nativeWebRuntimeInjectConfigured = injectRequestGlobalsOptions?.native === true
    && Boolean(injectRequestGlobalsOptions.targets.length)
  const npmBuildCandidateDependencies = resolveNpmBuildCandidateDependencyRecordSync(ctx, configService.packageJson)

  return async function generateBundle(this: any, _options: any, bundle: any) {
    const startedAt = performance.now()
    try {
      ctx.moduleGraphService?.bindBuildContext(state, this)
      ctx.moduleGraphService?.bindPluginContext(state, this)
      const rolldownBundle = bundle as unknown as OutputBundle
      // 策略属于整个编译 session；局部 HMR 产物可能不包含未变化的 shim chunk。
      const usesNativeWebRuntimeInject = state.nativeWebRuntimeInjectEnabled === true && nativeWebRuntimeInjectConfigured
      const scriptAnalysisCache: ChunkScriptAnalysisCache = new WeakMap()
      scriptAnalysisCache.contentCache = contentAnalysisCache
      scriptAnalysisCache.profile = ctx.runtimeState?.build?.hmr?.profile
      const requestGlobalsAnalysis = requestGlobalsAnalysisCache
        ? { cache: requestGlobalsAnalysisCache, astEngine, profile: scriptAnalysisCache.profile }
        : undefined
      const nativeDevBundle = state.resolvedConfig?.experimental?.bundledDev === true
      // 原生 DevEngine 自己管理 patch 与 bundle，不能套用 classic 的局部入口发射计划。
      const hasChunkOutput = nativeDevBundle
        ? Object.values(rolldownBundle).some(output => output.type === 'chunk')
        : pruneHmrMetadataOnlyChunks(rolldownBundle, state)
      await emitCurrentStyleSidecarAssets.call(this, state, rolldownBundle)
      const assetOnlyDevHmrBundle = !nativeDevBundle && isAssetOnlyDevHmrBundle(hasChunkOutput, state)

      if (isPluginBuild) {
        filterPluginBundleOutputs(rolldownBundle, configService)
        if (!shouldRewriteBundleNpmImports(configService.platform)) {
          warmupBundleScriptAnalysis(rolldownBundle, {
            astEngine,
            cache: scriptAnalysisCache,
          })
          for (const output of Object.values(rolldownBundle)) {
            if (output?.type === 'chunk') {
              rewriteChunkNpmImportsToLocalRoot(output as OutputChunk, '', undefined, npmBuildCandidateDependencies, {
                collectPlatformApiAccess: false,
                analysisCache: scriptAnalysisCache,
                astEngine,
                basedir: configService.cwd,
              })
            }
          }
          rewriteJsonNpmImportsToLocalRoot(rolldownBundle, '', undefined, npmBuildCandidateDependencies, configService.cwd)
        }
        normalizePreprocessorStyleAssets(
          rolldownBundle,
          state.ctx.configService.outputExtensions?.wxss,
          asset => this.emitFile(asset),
        )
        // 插件目标提前结束 generate，仍须推进自身构建生命周期；后续增量不能被当成完整首轮发布。
        state.hmrState.hasBuiltOnce = true
        return
      }

      const sharedStartedAt = performance.now()
      if (assetOnlyDevHmrBundle) {
        state.hmrState.affectedSharedChunkIds?.clear()
        normalizePreprocessorStyleAssets(
          rolldownBundle,
          state.ctx.configService.outputExtensions?.wxss,
          asset => this.emitFile(asset),
        )
        return
      }
      const shouldInjectRequestGlobalsPrelude = !usesNativeWebRuntimeInject
        && injectRequestGlobalsOptions?.prelude === true
        && Boolean(scanService.appEntry || subPackageMeta)
      // 先移除无效预加载并同步当前 require 边，再推导本代真实发布依赖。
      removeImplicitPagePreloads(rolldownBundle, {
        configService,
        entriesMap: state.entriesMap,
      })
      syncChunkImportsFromRequireCalls(rolldownBundle)
      const subPackageRoots = [...scanService.subPackageMap.keys()].filter(Boolean)
      const shouldLogChunks = configService.weappViteConfig?.chunks?.logOptimization ?? true
      const analysisChunks = ctx.runtimeState?.build?.output?.analysisChunks
      // 已发射脚本需要按实际输出位置解析相对引用。
      const emittedChunkSources = new Map<string, string>()
      const recordEmittedChunk = (fileName: string, chunk: OutputChunk) => {
        if (chunk.code) {
          emittedChunkSources.set(fileName, chunk.code)
        }
        analysisChunks?.set(fileName, chunk)
      }
      let activeImportedChunkIds: Set<string> | undefined
      if (!subPackageMeta) {
        const sharedStrategy = configService.weappViteConfig?.chunks?.sharedStrategy ?? DEFAULT_SHARED_CHUNK_STRATEGY
        const duplicateWarningBytes = Number(configService.weappViteConfig?.chunks?.duplicateWarningBytes ?? 0)
        const shouldWarnOnDuplicate = Number.isFinite(duplicateWarningBytes) && duplicateWarningBytes > 0
        let redundantBytesTotal = 0

        // 所有模式都维护发布依赖与构建生命周期；off 只关闭共享 importer 的脏入口扩散。
        if (configService.isDev) {
          const forceFullSharedChunkRefresh = ctx.runtimeState.build.hmr.forceFullSharedChunkRefresh
          if (
            state.hmrSharedChunksMode === 'full'
            || state.hmrState.didEmitAllEntries
            || !state.hmrState.hasBuiltOnce
          ) {
            refreshSharedChunkImporters(rolldownBundle, state)
          }
          else if (forceFullSharedChunkRefresh) {
            refreshSharedChunkImporters(rolldownBundle, state)
          }
          else {
            // 编译注册图可以大于 HMR owner 集合，原生重新生成的依赖都必须刷新。
            const activeEntryIds = resolveActiveHmrEntryIds(state)
            if (activeEntryIds?.size) {
              refreshPartialSharedChunkImporters(rolldownBundle, state, activeEntryIds)
            }
          }
          state.hmrState.hasBuiltOnce = true
        }
        const matchSubPackage = createSubPackageMatcher(subPackageRoots)
        const resolveBundleChunk = createBundleChunkResolver(rolldownBundle)

        const resolveSharedChunkLabel = (sharedFileName: string, finalFileName: string) => {
          const prettifyModuleLabel = (label: string) => {
            const normalized = toPosixPath(label)
            const match = normalized.match(PRETTY_NODE_MODULES_RE)
            return match?.[1] || label
          }
          const chunk = resolveBundleChunk(sharedFileName) ?? resolveBundleChunk(finalFileName)
          if (!chunk) {
            return finalFileName
          }
          const seenModuleLabels = new Set<string>()
          const preview: string[] = []
          let moduleLabelCount = 0
          for (const id in chunk.modules ?? {}) {
            if (!id || id.startsWith('\0')) {
              continue
            }
            const label = configService.relativeAbsoluteSrcRoot(id)
            if (!label || seenModuleLabels.has(label)) {
              continue
            }
            seenModuleLabels.add(label)
            moduleLabelCount += 1
            if (preview.length < 3) {
              preview.push(prettifyModuleLabel(label))
            }
          }
          if (moduleLabelCount === 0) {
            return chunk.fileName || finalFileName
          }
          const suffix = moduleLabelCount > preview.length ? ` 等 ${moduleLabelCount} 个模块` : ''
          return `${preview.join('、')}${suffix}`
        }

        const runtimeLocalizationRoots = new Set<string>()
        const handleDuplicate = ({
          duplicates,
          ignoredMainImporters,
          chunkBytes,
          redundantBytes,
          retainedInMain,
          sourceRoot,
          sharedFileName,
          requiresRuntimeLocalization,
        }: SharedChunkDuplicatePayload) => {
          if (shouldWarnOnDuplicate) {
            const duplicateCount = duplicates.length
            const computedRedundant = typeof redundantBytes === 'number'
              ? redundantBytes
              : typeof chunkBytes === 'number'
                ? chunkBytes * Math.max(duplicateCount - 1, 0)
                : 0
            redundantBytesTotal += computedRedundant
          }
          if (requiresRuntimeLocalization) {
            for (const { fileName } of duplicates) {
              const match = matchSubPackage(fileName)
              if (match) {
                runtimeLocalizationRoots.add(match)
              }
            }
          }
          if (!shouldLogChunks) {
            return
          }
          const subPackageSet = new Set<string>()
          let totalReferences = 0
          for (const { fileName, importers } of duplicates) {
            totalReferences += importers.length
            const match = matchSubPackage(fileName)
            if (match) {
              subPackageSet.add(match)
            }
          }
          const subPackageList = [...subPackageSet].join('、') || '相关分包'
          const ignoredHint = ignoredMainImporters?.length ? `，忽略主包引用：${ignoredMainImporters.join('、')}` : ''
          logger.info(`[分包] 分包 ${subPackageList} 共享模块已复制到各自 weapp-shared/common.js（${totalReferences} 处引用${ignoredHint}）`)
          if (sourceRoot) {
            logger.warn(`[分包] 分包 ${sourceRoot} 中的模块 ${sharedFileName} 被其他分包引用，已复制到 ${subPackageList}，请确认是否需要将源代码移动到主包或公共目录。`)
          }
          else if (retainedInMain) {
            logger.warn(`[分包] 模块 ${sharedFileName} 同时被主包引用，因此仍保留在主包 common.js，并复制到 ${subPackageList}，请确认是否需要将源代码移动到主包或公共目录。`)
          }
        }

        applySharedChunkStrategy.call(this, rolldownBundle, {
          onEmitChunk: recordEmittedChunk,
          strategy: sharedStrategy,
          subPackageRoots,
          onDuplicate: handleDuplicate,
          onFallback: shouldLogChunks
            ? ({ reason, importers, sharedFileName, finalFileName }) => {
                const involvedSubs = new Set<string>()
                let hasMainReference = false
                for (const importer of importers) {
                  const match = matchSubPackage(importer)
                  if (match) {
                    involvedSubs.add(match)
                  }
                  else {
                    hasMainReference = true
                  }
                }
                const segments: string[] = []
                if (involvedSubs.size) {
                  segments.push(`分包 ${[...involvedSubs].join('、')}`)
                }
                if (hasMainReference) {
                  segments.push('主包')
                }
                const scope = segments.join('、') || '主包'
                const sharedChunkLabel = resolveSharedChunkLabel(sharedFileName, finalFileName)
                if (reason === 'main-package') {
                  logger.info(`[分包] ${scope} 共享模块 ${sharedChunkLabel}（${importers.length} 处引用）已提升到主包 common.js`)
                }
                else {
                  logger.info(`[分包] 仅主包使用共享模块 ${sharedChunkLabel}（${importers.length} 处引用），保留在主包 common.js`)
                }
              }
            : undefined,
        })

        applyRuntimeChunkLocalization.call(this, rolldownBundle, {
          onEmitChunk: recordEmittedChunk,
          subPackageRoots,
          forceRoots: runtimeLocalizationRoots,
          onDuplicate: shouldLogChunks
            ? ({ duplicates, runtimeFileName }: RuntimeChunkDuplicatePayload) => {
                const subPackageSet = new Set<string>()
                for (const { fileName } of duplicates) {
                  const match = matchSubPackage(fileName)
                  if (match) {
                    subPackageSet.add(match)
                  }
                }
                const subPackageList = [...subPackageSet].join('、') || '相关分包'
                logger.info(`[分包] 分包 ${subPackageList} 已本地化 ${runtimeFileName} 依赖，避免跨包 runtime 引用。`)
              }
            : undefined,
        })

        if (!nativeDevBundle) {
          // 共享转换依赖完整 importer 图；先统一最终路径，再按本代发布计划裁剪。
          const publicationDependencies = requiresClassicRootPublication(state)
            ? collectNativePublicationDependencies(rolldownBundle, { rootFileName: 'app.js', requestGlobalsPrelude: shouldInjectRequestGlobalsPrelude, analysis: requestGlobalsAnalysis })
            : new Set<string>()
          activeImportedChunkIds = prunePartialHmrStableSharedChunks(rolldownBundle, state, publicationDependencies)
          retainFullEntryHmrChunks(rolldownBundle, state)
          // 模板批次没有 script emit 也可能保留页面发射计划；根与 prelude 的依赖不能随 shared 优化早退。
          registerNativePublicationDependencies(rolldownBundle, publicationDependencies, ctx.runtimeState?.build?.hmr?.lastEmittedChunkFileNames, 'app.js')
          pruneUneventedDevHmrChunks(ctx, rolldownBundle)
        }

        if (shouldWarnOnDuplicate && redundantBytesTotal > duplicateWarningBytes) {
          logger.warn(`[分包] 分包复制共享模块产生冗余体积 ${formatBytes(redundantBytesTotal)}，已超过阈值 ${formatBytes(duplicateWarningBytes)}，建议调整分包划分或运行 weapp-vite analyze 定位问题。`)
        }
      }
      recordHmrProfileDuration(ctx.runtimeState?.build?.hmr?.profile, 'generateSharedMs', performance.now() - sharedStartedAt)

      const rewriteStartedAt = performance.now()
      const checkpointRewrite = createHmrProfileCheckpoint(ctx.runtimeState?.build?.hmr?.profile)
      const rewriteBundle = resolveDevHmrRewriteBundle(rolldownBundle, state, activeImportedChunkIds)
      const subPackageMap = scanService.subPackageMap ?? new Map<string, SubPackageMetaValue>()
      const localSubPackageMetas = [...subPackageMap.values()]
        .filter(meta => Array.isArray(meta?.subPackage?.dependencies) && meta.subPackage.dependencies.length > 0)
      const hasNpmBuildCandidateDependencies = npmBuildCandidateDependencies
        ? Object.keys(npmBuildCandidateDependencies).some(() => true)
        : false
      const hasLocalRootNpmRewriteTargets = localSubPackageMetas.length > 0
      const rewritesBundleNpmImports = shouldRewriteBundleNpmImports(configService.platform)
      const injectWeapiGlobalName = resolveInjectWeapiGlobalName(state)
      const needsScriptAnalysisWarmup = shouldWarmupBundleScriptAnalysis({
        rewritesBundleNpmImports,
        hasNpmBuildCandidateDependencies,
        hasLocalRootNpmRewriteTargets,
        hasPlatformApiRewrite: Boolean(injectWeapiGlobalName),
      })
      checkpointRewrite('generateRewritePrepareMs')
      if (needsScriptAnalysisWarmup) {
        warmupBundleScriptAnalysis(rewriteBundle, {
          astEngine,
          cache: scriptAnalysisCache,
        })
      }
      checkpointRewrite('generateRewriteAnalysisMs')
      if (rewritesBundleNpmImports) {
        rewriteBundleNpmImportsByPlatform(
          configService.platform,
          rewriteBundle,
          npmBuildCandidateDependencies,
          configService.weappViteConfig?.npm?.alipayNpmMode,
          {
            astEngine,
            analysisCache: scriptAnalysisCache,
            collectPlatformApiAccess: Boolean(injectWeapiGlobalName),
          },
        )
      }
      else if (hasNpmBuildCandidateDependencies || hasLocalRootNpmRewriteTargets) {
        rewriteBundleNpmImportsToLocalRoots(
          rewriteBundle,
          npmBuildCandidateDependencies,
          localSubPackageMetas.map(meta => ({
            root: meta.subPackage.root,
            dependencies: meta.subPackage.dependencies,
          })),
          {
            collectPlatformApiAccess: Boolean(injectWeapiGlobalName),
            analysisCache: scriptAnalysisCache,
            astEngine,
            basedir: configService.cwd,
            preConsumerFileNames: readPreConsumerOutputFileNames(state),
          },
        )
      }

      checkpointRewrite('generateRewriteNpmMs')
      if (injectWeapiGlobalName) {
        rewriteBundlePlatformApi(rewriteBundle, injectWeapiGlobalName, {
          analysisCache: scriptAnalysisCache,
          astEngine,
        })
      }
      rewriteBundleDynamicGlobalResolution(rewriteBundle)
      checkpointRewrite('generateRewritePlatformMs')

      const appPreludePath = scanService.appEntry?.preludePath
      const appPreludeOptions = resolveAppPreludeOptions(state)
      const usesNativeCustomAppPrelude = appPreludeOptions.mode === 'usage'
        && appPreludeOptions.enabled
        && Boolean(appPreludePath)
      const shouldRunAppPrelude = (!usesNativeCustomAppPrelude && appPreludeOptions.enabled && Boolean(appPreludePath))
        || shouldInjectRequestGlobalsPrelude
      const appPreludeCode = shouldRunAppPrelude
        ? await resolveAppPreludeCode(appPreludePath, {
            importMetaDefineRegistry: configService.importMetaDefineRegistry,
            relativePath: appPreludePath
              ? configService.relativeAbsoluteSrcRoot(appPreludePath)
              : undefined,
          })
        : undefined
      // auto 模式下，依赖规则提供基础 eager 集合，业务 chunk 与用户 prelude 的实际引用补充启动期目标。
      // native 走精确绑定，不生成安装器，eager 集合只保留显式声明。
      const preludeRoot = subPackageMeta?.subPackage.root ?? ''
      const requestGlobalsTargetsByRoot = new Map<string, NonNullable<typeof injectRequestGlobalsOptions>['targets']>()
      if (shouldInjectRequestGlobalsPrelude && injectRequestGlobalsOptions?.targets.length) {
        const roots = subPackageMeta ? [preludeRoot] : ['', ...subPackageRoots]
        for (const root of roots) {
          requestGlobalsTargetsByRoot.set(root, resolveRequestGlobalsEagerTargets(
            rolldownBundle,
            injectRequestGlobalsOptions.targets,
            injectRequestGlobalsOptions.mode,
            injectRequestGlobalsOptions.eagerTargets ?? injectRequestGlobalsOptions.targets,
            subPackageRoots,
            appPreludeCode,
            requestGlobalsAnalysis,
            root,
          ))
        }
      }
      const installerChunks = !usesNativeWebRuntimeInject && injectRequestGlobalsOptions?.targets?.length
        ? injectRequestGlobalsBundleRuntime(
            rolldownBundle,
            injectRequestGlobalsOptions.targets,
            injectRequestGlobalsOptions.mode,
            injectRequestGlobalsOptions.networkDefaults,
            requestGlobalsAnalysis,
          )
        : new Map<string, string>()
      if (injectRequestGlobalsOptions?.targets?.length && !usesNativeWebRuntimeInject) {
        injectRequestGlobalsPassiveBindings(rolldownBundle, installerChunks, injectRequestGlobalsOptions.targets, injectRequestGlobalsOptions.mode, state.entriesMap, requestGlobalsAnalysis)
        injectRequestGlobalsLocalBindings(
          rolldownBundle,
          installerChunks,
          injectRequestGlobalsOptions.targets,
          injectRequestGlobalsOptions.mode,
          state.entriesMap,
          injectRequestGlobalsOptions.networkDefaults,
          requestGlobalsAnalysis,
        )
        injectAxiosFetchAdapterEnv(rolldownBundle)
      }

      const localizeDependencies = () => {
        // 平台 API、动态全局、npm 导入以及 request-globals 运行时、透传绑定与 axios 适配都是
        // bundle 级脚本改写，必须先于搬迁完成；搬迁块以 emitFile 资产落盘，后续按 bundle
        // 遍历的注入看不到它。应用注册只处理未搬迁块，避免主包入口反过来引用分包文件。
        // 只有完整产物才能判定入口可达集合；局部 HMR 产物可能暂时缺少主包引用者。
        applyVendorChunkLocalization.call(this, rolldownBundle, {
          emittedChunkSources,
          onEmitChunk: analysisChunks
            ? (fileName, chunk) => analysisChunks.set(fileName, chunk)
            : undefined,
          subPackageRoots,
          usage: appPreludeOptions.mode === 'usage' && appPreludeOptions.enabled,
          onLocalize: ({ sourceFileName, targetFileName, subPackageRoot }: VendorChunkLocalizationDetail) => {
            analysisChunks?.delete(sourceFileName)
            // 安装器随后续 prelude 生成按产物路径反查；搬迁后把登记整体迁移到新路径，
            // 否则分包 prelude 会匹配失败，旧根级路径也会残留成无效条目。
            moveInstallerChunkPath(installerChunks, sourceFileName, targetFileName)
            if (shouldLogChunks) {
              logger.info(`[分包] 分包 ${subPackageRoot} 已本地化构建依赖 ${sourceFileName} → ${targetFileName}。`)
            }
          },
        })
      }
      const compilerPlugins = configService.weappViteConfig?.compilerPlugins
      // 编译器输出钩子稍后仍可增加主包引用，当前依赖图无法证明 vendor 由分包独占。
      const hasCompilerPlugins = Array.isArray(compilerPlugins) ? compilerPlugins.length > 0 : Boolean(compilerPlugins)
      const canLocalizeDependencies = !subPackageMeta && !configService.isDev && !hasCompilerPlugins
      const localizeUsageDependencies = canLocalizeDependencies && appPreludeOptions.mode === 'usage' && appPreludeOptions.enabled
      if (canLocalizeDependencies && !localizeUsageDependencies) {
        localizeDependencies()
      }

      if (injectRequestGlobalsOptions?.targets?.length && !usesNativeWebRuntimeInject) {
        injectRequestGlobalsAppRegistration(rolldownBundle, installerChunks)
      }

      checkpointRewrite('generateRewriteRequestGlobalsMs')
      const preservedRequestGlobalsInstallerChunks = shouldRunAppPrelude
        ? injectAppPreludeCode(
            rolldownBundle,
            appPreludeCode,
            {
              ...appPreludeOptions,
              enabled: appPreludeOptions.enabled || shouldInjectRequestGlobalsPrelude,
            },
            state,
            {
              enabled: shouldInjectRequestGlobalsPrelude,
              installerChunks,
              mode: injectRequestGlobalsOptions?.mode ?? 'explicit',
              networkDefaults: injectRequestGlobalsOptions?.networkDefaults,
              targets: requestGlobalsTargetsByRoot.get(preludeRoot) ?? [],
              targetsByRoot: requestGlobalsTargetsByRoot,
            },
            asset => this.emitFile(asset),
            requestGlobalsAnalysis,
          )
        : new Set<string>()
      if (injectRequestGlobalsOptions?.targets?.length && !usesNativeWebRuntimeInject) {
        inlineRequestGlobalsAppRegisteredInstallerChunks(rolldownBundle, installerChunks, preservedRequestGlobalsInstallerChunks)
      }

      checkpointRewrite('generateRewritePreludeMs')
      // usage 先解析运行时引用，再按最终依赖图搬迁。
      const runtimeRewriteBundle = resolveDevHmrRewriteBundle(rolldownBundle, state, activeImportedChunkIds)
      const finalBundleSnapshot = createDevHmrRuntimeRewriteSnapshot(rolldownBundle, runtimeRewriteBundle)
      rewriteWevuInternalRuntimeImports(runtimeRewriteBundle, {
        runtimeFileName: state.ctx.runtimeState?.build?.output?.wevuInternalRuntimeFileName,
        runtimeFileNames: state.ctx.runtimeState?.build?.output?.wevuInternalRuntimeFileNames,
        isRuntimeFileNameAvailable(fileName) {
          return state.ctx.runtimeState?.build?.output?.emittedSource.has(fileName) === true
        },
        onRuntimeFileName(fileName) {
          const outputState = state.ctx.runtimeState?.build?.output
          if (outputState) {
            outputState.wevuInternalRuntimeFileName = fileName
          }
        },
        onRuntimeModuleFileName(moduleId, fileName) {
          const outputState = state.ctx.runtimeState?.build?.output
          if (outputState) {
            outputState.wevuInternalRuntimeFileNames ??= new Map<string, string>()
            outputState.wevuInternalRuntimeFileNames.set(moduleId, fileName)
          }
        },
      }, finalBundleSnapshot)
      stabilizeWevuRuntimeChunkAccess(runtimeRewriteBundle, finalBundleSnapshot)
      syncChunkImportsFromRequireCalls(runtimeRewriteBundle, finalBundleSnapshot)
      if (localizeUsageDependencies) {
        localizeDependencies()
      }
      normalizePreprocessorStyleAssets(
        rolldownBundle,
        state.ctx.configService.outputExtensions?.wxss,
        asset => this.emitFile(asset),
      )
      checkpointRewrite('generateRewriteRuntimeMs')
      recordHmrProfileDuration(ctx.runtimeState?.build?.hmr?.profile, 'generateRewriteMs', performance.now() - rewriteStartedAt)
      state.hmrState.affectedSharedChunkIds?.clear()

      if (configService.weappViteConfig?.debug?.watchFiles) {
        const watcherService = ctx.watcherService
        const watcherRoot = subPackageMeta?.subPackage.root ?? '/'
        const watcher = watcherService?.getRollupWatcher(watcherRoot)
        let watchFiles: string[] | undefined
        if (watcher && typeof (watcher as any).getWatchFiles === 'function') {
          watchFiles = await (watcher as any).getWatchFiles()
        }
        else if (state.watchFilesSnapshot.length) {
          watchFiles = state.watchFilesSnapshot
        }
        if (watchFiles && watchFiles.length) {
          configService.weappViteConfig.debug.watchFiles(watchFiles, subPackageMeta)
        }
        state.watchFilesSnapshot = []
      }
    }
    finally {
      recordHmrProfileDuration(ctx.runtimeState?.build?.hmr?.profile, 'generateBundleMs', performance.now() - startedAt)
      if (!subPackageMeta) {
        ctx.moduleGraphService?.clearPendingChanges()
      }
    }
  }
}
