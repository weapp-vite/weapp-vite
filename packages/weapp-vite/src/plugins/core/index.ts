import type { OutputBundle } from 'rolldown'
import type { Plugin } from 'vite'
import type { CompilerContext } from '../../context'
import type { SubPackageMetaValue } from '../../types'
import type { CorePluginState, RemoveImplicitPagePreloadOptions } from './helpers'
import { useLoadEntry } from '../hooks/useLoadEntry'
import { removeImplicitPagePreloads } from './helpers'
import { createCoreLifecyclePlugin } from './lifecycle'
import { createNativeEntryAssetOwnersPlugin } from './lifecycle/emit/owners'
import { createRequireAnalysisPlugin, createRequireAsyncOutputPlugin } from './requireAnalysis'
import { createWxssResolverPlugin } from './wxss'

export function weappVite(ctx: CompilerContext, subPackageMeta?: SubPackageMetaValue): Plugin[] {
  const buildTarget = ctx.currentBuildTarget ?? 'app'
  const hmrSharedChunksMode = ctx.configService?.weappViteConfig?.hmr?.sharedChunks ?? 'auto'
  const hmrSharedChunkImporters = new Map<string, Set<string>>()
  const hmrSharedChunksByEntry = new Map<string, Set<string>>()
  const hmrSharedChunkDependencies = new Map<string, Set<string>>()
  const outputChunksByModule = new Map<string, Set<string>>()
  const hmrSourceSharedChunks = new Set<string>()
  const hmrRootInputIds = new Set<string>()
  const hmrState = {
    didEmitAllEntries: false,
    hasBuiltOnce: false,
    affectedSharedChunkIds: new Set<string>(),
    lastHmrEntryIds: new Set<string>(),
    lastEmittedEntryIds: new Set<string>(),
    skipSharedChunkRefresh: false,
    requiredPublicationEntryIds: new Set<string>(),
  }
  const {
    loadEntry,
    loadedEntrySet,
    jsonEmitFilesMap,
    pendingJsonEmitFilesMap,
    entriesMap,
    resolvedEntryMap,
    markEntryDirty,
    emitDirtyEntries,
    entryChunkLifecycle,
  } = useLoadEntry(ctx, {
    buildTarget,
    isSubPackage: Boolean(subPackageMeta),
    hmr: {
      sharedChunks: hmrSharedChunksMode,
      sharedChunkImporters: hmrSharedChunkImporters,
      sharedChunksByEntry: hmrSharedChunksByEntry,
      sourceSharedChunks: hmrSourceSharedChunks,
      rootInputIds: hmrRootInputIds,
      requiredPublicationEntryIds: hmrState.requiredPublicationEntryIds,
      setDidEmitAllEntries: (value) => {
        hmrState.didEmitAllEntries = value
        if (ctx.runtimeState?.build?.hmr) {
          ctx.runtimeState.build.hmr.didEmitAllEntries = value
        }
      },
      setLastEmittedEntries: (entryIds) => {
        hmrState.lastEmittedEntryIds = new Set(entryIds)
        if (ctx.runtimeState?.build?.hmr) {
          ctx.runtimeState.build.hmr.lastEmittedEntryIds = new Set(entryIds)
        }
      },
      setLastHmrEntries: (entryIds) => {
        hmrState.lastHmrEntryIds = new Set(entryIds)
        if (ctx.runtimeState?.build?.hmr) {
          ctx.runtimeState.build.hmr.lastHmrEntryIds = new Set(entryIds)
        }
      },
      setSkipSharedChunkRefresh: (value) => {
        hmrState.skipSharedChunkRefresh = value
      },
    },
  })
  const state: CorePluginState = {
    ctx,
    subPackageMeta,
    loadEntry,
    loadedEntrySet,
    markEntryDirty,
    emitDirtyEntries,
    entryChunkLifecycle,
    entriesMap,
    jsonEmitFilesMap,
    pendingJsonEmitFilesMap,
    resolvedEntryMap,
    requireAsyncEmittedChunks: new Set<string>(),
    watchFilesSnapshot: [],
    buildTarget,
    hmrState,
    hmrSharedChunksMode,
    hmrSharedChunkImporters,
    hmrSharedChunksByEntry,
    hmrSharedChunkDependencies,
    outputChunksByModule,
    hmrSourceSharedChunks,
    hmrRootInputIds,
  }

  const lifecycle = createCoreLifecyclePlugin(state)
  const productionRoot = ctx.configService.isDev === false && !subPackageMeta
  const generateBundle = productionRoot ? lifecycle.generateBundle : undefined
  if (generateBundle) {
    delete lifecycle.generateBundle
  }
  const plugins: Plugin[] = [
    createWxssResolverPlugin(state),
    createNativeEntryAssetOwnersPlugin(state),
    lifecycle,
    createRequireAnalysisPlugin(state),
    createRequireAsyncOutputPlugin(),
  ]
  const generateBundleHandler = typeof generateBundle === 'function'
    ? generateBundle
    : generateBundle?.handler
  if (generateBundleHandler) {
    plugins.push({
      name: 'weapp-vite:core-output',
      enforce: 'post',
      // 插件位置保持在 post 组，以晚于消费插件发射页面资产；hook 本身仍按 normal 顺序执行，
      // 使其后 order:'post' 的输出变换（如 ES5 降级与异步标记改写）能看到本次收尾写入的代码。
      generateBundle: { order: null, handler: generateBundleHandler },
    })
  }
  return plugins
}

export function __removeImplicitPagePreloadsForTest(
  bundle: OutputBundle,
  options: RemoveImplicitPagePreloadOptions,
) {
  removeImplicitPagePreloads(bundle, options)
}
