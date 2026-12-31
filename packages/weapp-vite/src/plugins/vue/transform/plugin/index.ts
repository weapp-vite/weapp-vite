import type { Plugin } from 'vite'
import type { SFCStyleBlock } from 'vue/compiler-sfc'
import type { VueTransformResult } from 'wevu/compiler'
import type { CompilerContext } from '../../../../context'
import type { ReExportResolutionCache } from '../../../../utils/reExport'
import type { createPageEntryMatcher } from '../../../wevu'
import type { ResolvedAppShell } from '../appShell'
import type { AppShellRuntimeModule } from '../appShellRuntime'
import type { CompileVueFileResolvedOptions } from '../compileOptions'
import type { JsxDependencyGraph } from './jsxDependencies'
import { WEVU_APP_SHELL_VIRTUAL_PREFIX } from '@weapp-core/constants'
import { fs } from '@weapp-core/shared/fs'
import { WE_VU_COMPILER_REACTIVITY_MODULE_ID, WE_VU_COMPILER_RUNTIME_MODULE_ID, WE_VU_COMPILER_TEMPLATE_MODULE_ID, WE_VU_JSX_VUE_APIS, WE_VU_JSX_VUE_NAMESPACE } from 'wevu/compiler'
import { parseSidecarSourceMetadata } from '../../../../moduleGraph/protocol'
import { normalizeSourceId } from '../../../../moduleGraph/traversal'
import { createHmrProfileEventId, recordHmrProfileDuration, recordHmrProfileOperation } from '../../../../utils/hmrProfile'
import { createBuildRealpathCache, withRealpathScope } from '../../../../utils/realpathScope'
import { normalizeFsResolvedId } from '../../../../utils/resolvedId'
import { readNativeEntryAssetOwners } from '../../../utils/nativeEntryAssetOwners'
import { createReadAndParseSfcOptions, readAndParseSfc } from '../../../utils/vueSfc'
import { VUE_PLUGIN_NAME } from '../../index'
import { createCompilerAppShellSignature, isAppVueFile, resolveAppShellForCompilation } from '../appShell'
import { compileAppShellRuntime } from '../appShellRuntime'
import { emitVueBundleAssets } from '../bundle'
import { collectFallbackPageEntryIds } from '../fallbackEntries'
import { invalidateResolvedPageLayoutsCache, isLayoutFile } from '../pageLayout'
import { loadScopedSlotModule, resolveScopedSlotVirtualId } from '../scopedSlot'
import { findFirstResolvedVueLikeEntry } from '../shared'
import { parseWeappVueStyleRequest } from '../styleRequest'
import { canScopeJsxDependency, createJsxDependencyGraph, isProjectScript, JSX_DEPENDENCY_RE } from './jsxDependencies'
import { handleTransformLayoutInvalidation, handleTransformVueFileInvalidation, invalidatePageLayoutCaches, isVueLikeId, loadTransformStyleBlock, preloadNativeLayoutEntries } from './shared'
import { transformVueLikeFile } from './transformFile'
import { invalidateExternalSfcCompilation } from './transformFile/externalDependencies'

const VUE_TRANSFORM_FILTER_RE = /\.(?:vue|tsx|jsx)(?:\?.*)?$/
const VUE_LOAD_FILTER_RE = /^(?:\0weapp-vite:scoped-slot:|.*[?&]weapp-vite-vue(?:[=&]|$))/
const SCOPED_SLOT_VIRTUAL_ID_RE = /^\0weapp-vite:scoped-slot:/
const JSX_DEPENDENCY_QUERY = 'weapp-vite-jsx-dependency'

export function invalidateDirtyVueEntryCaches(
  dirtyVueEntryIds: Set<string> | undefined,
  compilationCache: Map<string, { source?: string, refreshToken?: number }>,
) {
  if (!dirtyVueEntryIds?.size) {
    return
  }

  let cachedEntriesByNormalizedId: typeof compilationCache | undefined
  for (const entryId of dirtyVueEntryIds) {
    let cached = compilationCache.get(entryId)
    if (!cached) {
      if (!cachedEntriesByNormalizedId) {
        cachedEntriesByNormalizedId = new Map()
        for (const [cachedId, entry] of compilationCache) {
          cachedEntriesByNormalizedId.set(normalizeFsResolvedId(cachedId), entry)
        }
      }
      cached = cachedEntriesByNormalizedId.get(normalizeFsResolvedId(entryId))
    }
    if (!cached) {
      continue
    }
    cached.refreshToken = (cached.refreshToken ?? 0) + 1
  }
}

export function invalidateComponentMetaCache(
  componentMetaCache: NonNullable<CompileVueFileResolvedOptions['componentMetaCache']>,
  id: string,
) {
  const sourceId = normalizeSourceId(id)
  for (const key of componentMetaCache.keys()) {
    if (normalizeSourceId(key) === sourceId) {
      componentMetaCache.delete(key)
    }
  }
}

export function createVueTransformPlugin(ctx: CompilerContext, options: { react?: boolean } = {}): Plugin {
  const paths = createBuildRealpathCache()
  const transformFile = paths.wrap(transformVueLikeFile)
  const emitAssets = paths.wrap(emitVueBundleAssets)
  let isBuild = false
  const compilationCache = new Map<string, { result: VueTransformResult, source?: string, isPage: boolean, autoRoutesSignature?: string, styleIndependentSignature?: string, pageLayoutSignature?: string, appShellSignature?: string }>()
  let appShell: ResolvedAppShell | undefined
  let appShellRuntimeModule: AppShellRuntimeModule | undefined
  let pageMatcher: ReturnType<typeof createPageEntryMatcher> | null = null
  let scanDirtySynced = false
  let isBundledDev = false
  const reExportResolutionCache: ReExportResolutionCache = new Map()
  const compileOptionsCache = new Map<string, CompileVueFileResolvedOptions>()
  const componentMetaCache: NonNullable<CompileVueFileResolvedOptions['componentMetaCache']> = new Map()
  const nativeSlotContextCache: NonNullable<CompileVueFileResolvedOptions['nativeSlotContextCache']> = new Map()
  const styleBlocksCache = new Map<string, SFCStyleBlock[]>()
  const styleRefreshTokens = new Map<string, number | string>()
  const scopedSlotModules = new Map<string, string>()
  const emittedScopedSlotChunks = new Set<string>()
  const classStyleRuntimeWarned = { value: false }
  let validatedCompilations = new WeakSet<VueTransformResult>()
  let jsxDependencies: JsxDependencyGraph | undefined

  function releaseHookContexts() {
    paths.close()
    jsxDependencies = undefined
    // 编译选项包含 warn/resolve/emitFile，生命周期只能到当前 bundle 结束。
    compileOptionsCache.clear()
    componentMetaCache.clear()
    nativeSlotContextCache.clear()
    reExportResolutionCache.clear()
    pageMatcher = null
    scanDirtySynced = false
    validatedCompilations = new WeakSet()
  }

  function updateAppShell(nextAppShell: ResolvedAppShell | undefined) {
    if (createCompilerAppShellSignature(appShell) === createCompilerAppShellSignature(nextAppShell)) {
      return
    }
    appShell = nextAppShell
    if (ctx.configService) {
      invalidatePageLayoutCaches(
        ctx.configService,
        compilationCache,
        styleBlocksCache,
        styleRefreshTokens,
      )
    }
  }

  function invalidateSourceFile(file: string) {
    return withRealpathScope(() => {
      const normalizedId = normalizeFsResolvedId(file)
      if (jsxDependencies?.tracks(normalizedId)) {
        jsxDependencies = undefined
      }
      invalidateComponentMetaCache(componentMetaCache, normalizedId)
      const sourceId = normalizeSourceId(file)
      for (const key of nativeSlotContextCache.keys()) {
        if (normalizeSourceId(key) === sourceId) {
          nativeSlotContextCache.delete(key)
        }
      }
      for (const dependency of invalidateExternalSfcCompilation(normalizedId, compilationCache, ctx.moduleGraphService)) {
        componentMetaCache.delete(dependency)
        nativeSlotContextCache.delete(dependency)
      }
      const isLayout = handleTransformLayoutInvalidation(normalizedId, {
        configService: ctx.configService,
        compilationCache,
        styleBlocksCache,
        styleRefreshTokens,
        isLayoutFile,
        invalidateResolvedPageLayoutsCache,
      })
      const isVue = handleTransformVueFileInvalidation(normalizedId, {
        compilationCache,
        styleBlocksCache,
        styleRefreshTokens,
        existsSync: fs.existsSync,
      })
      return isLayout || isVue
    })
  }

  return {
    name: `${VUE_PLUGIN_NAME}:transform`,

    buildEnd: paths.close,
    closeBundle: releaseHookContexts,
    closeWatcher: releaseHookContexts,

    configResolved(config) {
      isBuild = config.command === 'build'
      isBundledDev = config.command === 'serve' && Boolean(config.experimental.bundledDev)
    },

    async buildStart() {
      paths.close()
      jsxDependencies = undefined
      appShellRuntimeModule = undefined
      if (ctx.runtimeState?.build?.hmr?.fullEntryScan) {
        // 完整入口扫描重新建立可达图，历史编译结果不能继续作为独立资产入口。
        compilationCache.clear()
        styleBlocksCache.clear()
        styleRefreshTokens.clear()
      }
      // snapshot 不经过 watchChange；同批源变更必须撤销相同缓存，避免重发已删除 SFC 的产物。
      for (const { file } of ctx.moduleGraphService?.getPendingChanges?.() ?? []) {
        invalidateSourceFile(file)
      }
      scopedSlotModules.clear()
      emittedScopedSlotChunks.clear()
      validatedCompilations = new WeakSet()
      compileOptionsCache.clear()
      componentMetaCache.clear()
      nativeSlotContextCache.clear()

      updateAppShell(await resolveAppShellForCompilation(ctx, this))
      appShellRuntimeModule = await compileAppShellRuntime({
        ctx,
        pluginCtx: this,
        appShell,
        compileOptionsState: { reExportResolutionCache, classStyleRuntimeWarned, compileOptionsCache, componentMetaCache, nativeSlotContextCache },
      })
      if (appShellRuntimeModule) {
        this.emitFile({ type: 'chunk', id: appShellRuntimeModule.id, fileName: appShellRuntimeModule.fileName, preserveSignature: 'exports-only' })
      }
      await preloadNativeLayoutEntries({
        pluginCtx: this,
        ctx,
        configService: ctx.configService,
        scanService: ctx.scanService,
        collectFallbackPageEntryIds: async (configService, scanService) => {
          return Array.from(await collectFallbackPageEntryIds(configService, scanService))
        },
        findFirstResolvedVueLikeEntry,
        pathExists: fs.pathExists,
        readFile: fs.readFile,
      })
      // Classic 每轮快照独占路径身份，常驻 serve 不保留上次保存的软链目标。
      if (isBuild) {
        paths.begin()
      }
    },

    resolveId: {
      order: 'pre',
      handler(id, importer, resolveOptions) {
        if (id === WE_VU_JSX_VUE_NAMESPACE) {
          return `\0${id}`
        }
        if (id.startsWith(WEVU_APP_SHELL_VIRTUAL_PREFIX)) {
          return id
        }
        if (SCOPED_SLOT_VIRTUAL_ID_RE.test(id)) {
          const startedAt = performance.now()
          try {
            return resolveScopedSlotVirtualId(id)
          }
          finally {
            const profile = ctx.runtimeState?.build?.hmr?.profile
            recordHmrProfileDuration(profile, 'pluginResolveMs', performance.now() - startedAt)
            recordHmrProfileOperation(profile, 'resolveCount')
          }
        }
        const config = ctx.configService
        if (!config || !importer || options.react || id.startsWith('\0') || id.startsWith('virtual:')
          || id === 'vue' || id === 'wevu' || id.startsWith('wevu/') || JSX_DEPENDENCY_RE.test(id)) {
          return null
        }
        const jsx = JSX_DEPENDENCY_RE.test(importer) || /\.[jt]sx(?:[?#]|$)/.test(importer)
          || (/\.vue(?:[?#]|$)/.test(importer) && compilationCache.get(normalizeFsResolvedId(importer))?.result.meta?.jsxDependencies)
        if (!jsx || !isProjectScript(importer, config)) {
          return null
        }
        // 让 Vite 决定别名、扩展名和原始 query。只隔离 JSX 的本地脚本分支，
        // 同一模块从普通 Vue 入口导入时不能因解析顺序不同而共享错误的响应式实现。
        return this.resolve(id, importer, { ...resolveOptions, skipSelf: true }).then(async (resolved) => {
          if (!resolved || resolved.external || !canScopeJsxDependency(resolved.id, config)) {
            return resolved
          }
          jsxDependencies ??= createJsxDependencyGraph()
          if (!await jsxDependencies.needsAdapter(resolved.id, config, this)) {
            return resolved
          }
          const hash = resolved.id.indexOf('#')
          const file = hash < 0 ? resolved.id : resolved.id.slice(0, hash)
          const suffix = hash < 0 ? '' : resolved.id.slice(hash)
          return { ...resolved, id: `${file}${file.includes('?') ? '&' : '?'}${JSX_DEPENDENCY_QUERY}${suffix}` }
        })
      },
    },

    async load(id) {
      if (id === `\0${WE_VU_JSX_VUE_NAMESPACE}`) {
        // 星号转发保留 Vue 的其余出口，外层模块的显式同名导出仍按 ESM 规则优先。
        return `export * from 'vue'
          export { ${WE_VU_JSX_VUE_APIS.reactivity.join(', ')} } from '${WE_VU_COMPILER_REACTIVITY_MODULE_ID}'
          export { ${WE_VU_JSX_VUE_APIS.template.join(', ')} } from '${WE_VU_COMPILER_TEMPLATE_MODULE_ID}'
          export { ${[...WE_VU_JSX_VUE_APIS.instance, ...WE_VU_JSX_VUE_APIS.render].join(', ')} } from '${WE_VU_COMPILER_RUNTIME_MODULE_ID}'`
      }
      if (id === appShellRuntimeModule?.id) {
        for (const dependency of appShellRuntimeModule.dependencies) {
          this.addWatchFile(dependency)
        }
        return { code: appShellRuntimeModule.code, map: null }
      }
      if (!VUE_LOAD_FILTER_RE.test(id)) {
        return null
      }
      return await loadTransformStyleBlock({
        id,
        pluginCtx: this,
        ctx,
        configService: ctx.configService,
        styleBlocksCache,
        loadScopedSlotModule: (id) => {
          const loaded = loadScopedSlotModule(id, scopedSlotModules)
          return loaded?.code ?? null
        },
        scopedSlotModules,
        parseWeappVueStyleRequest: id => parseWeappVueStyleRequest(id) ?? null,
        readAndParseSfc,
        createReadAndParseSfcOptions,
      })
    },

    async transform(code, id) {
      if (JSX_DEPENDENCY_RE.test(id) && !options.react && ctx.configService && isProjectScript(id, ctx.configService)) {
        jsxDependencies ??= createJsxDependencyGraph()
        return jsxDependencies.transform(code, id, ctx.configService)
      }
      if (options.react && /\.(?:jsx|tsx)(?:\?.*)?$/.test(id)) {
        return null
      }
      if (parseSidecarSourceMetadata(id) || !VUE_TRANSFORM_FILTER_RE.test(id) || !isVueLikeId(id)) {
        return null
      }
      const startedAt = performance.now()

      try {
        return await transformFile({
          ctx,
          pluginCtx: this,
          code,
          id,
          compilationCache,
          validatedCompilations,
          setAppShell: updateAppShell,
          appShell,
          pageMatcher,
          setPageMatcher: matcher => (pageMatcher = matcher),
          scanDirtySynced,
          setScanDirtySynced: synced => (scanDirtySynced = synced),
          reExportResolutionCache,
          compileOptionsCache,
          componentMetaCache,
          nativeSlotContextCache,
          styleBlocksCache,
          styleRefreshTokens,
          scopedSlotModules,
          emittedScopedSlotChunks,
          classStyleRuntimeWarned,
          readAndParseSfc,
          createReadAndParseSfcOptions,
        })
      }
      finally {
        const durationMs = performance.now() - startedAt
        recordHmrProfileDuration(ctx.runtimeState?.build?.hmr?.profile, 'transformMs', durationMs)
        recordHmrProfileDuration(ctx.runtimeState?.build?.hmr?.profile, 'vueTransformMs', durationMs)
      }
    },

    async generateBundle(_options, bundle) {
      if (isBuild) {
        paths.begin()
      }
      try {
        await emitAssets(bundle as Record<string, any>, {
          ctx,
          isBundledDev,
          pluginCtx: this,
          compilationCache,
          nativeEntrySources: readNativeEntryAssetOwners(ctx, this.environment, _options),
          validatedCompilations,
          appShell,
          reExportResolutionCache,
          compileOptionsCache,
          componentMetaCache,
          nativeSlotContextCache,
          classStyleRuntimeWarned,
        })
      }
      finally {
        paths.close()
      }
      const appId = ctx.scanService?.appEntry?.path
      const appScript = (bundle as Record<string, any>)['app.js']
      if (ctx.configService?.isDev && appId && isAppVueFile(appId) && appScript?.type === 'chunk') {
        const presence = appShell ? 'present' : 'absent'
        appScript.code = `${appScript.code}\n/* weapp-vite app-shell-template:${presence} */\n`
      }
    },

    watchChange(id, change) {
      paths.close()
      const startedAt = performance.now()
      const normalizedId = normalizeFsResolvedId(id)
      // 新建或删除文件可能改变无扩展名请求的解析优先级。
      if (change?.event !== 'update' && /\.[cm]?[jt]sx?$/.test(normalizedId)) {
        jsxDependencies = undefined
      }
      invalidateSourceFile(normalizedId)
      invalidateDirtyVueEntryCaches(ctx.runtimeState?.build?.hmr?.dirtyVueEntryIds, compilationCache)
      const profile = ctx.runtimeState?.build?.hmr?.profile
      if (profile && !profile.file) {
        profile.eventId = createHmrProfileEventId()
        profile.event = change?.event ?? 'update'
        profile.file = normalizedId
        profile.watchToDirtyMs = performance.now() - startedAt
      }
    },

    async handleHotUpdate({ file }) {
      if (invalidateSourceFile(file)) {
        return []
      }
    },
  }
}
