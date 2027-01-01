import type { SFCStyleBlock } from 'vue/compiler-sfc'
import type { CompilerContext } from '../../../../context'
import type { ReExportResolutionCache } from '../../../../utils/reExport'
import type { ResolvedAppShell } from '../appShell'
import type { CompileVueFileResolvedOptions } from '../compileOptions'
import type { VueCompilationCache, VueStyleBlocksCache } from './transformFile/types'
import { performance } from 'node:perf_hooks'
import { compileJsxFile, compileVueFile } from 'wevu/compiler'
import { resolveVueEntryTopologySignature } from '../../../../runtime/buildPlugin/vueEntryTopology'
import { recordHmrProfileDuration } from '../../../../utils/hmrProfile'
import { readFile as readFileCached } from '../../../utils/cache'
import { createPageEntryMatcher } from '../../../wevu'
import { getSourceFromVirtualId } from '../../resolver'
import { createCompilerAppShellSignature } from '../appShell'
import { setVueBundlePageLayoutPlan } from '../bundle/shared/types'
import { createCompileVueFileOptions, isVueTransformSourceMapEnabled } from '../compileOptions'
import { createCompilerPageLayoutPlanSignature } from '../pageLayout'
import { emitScopedSlotChunks } from '../scopedSlot'
import { resolveVueOutputBase } from '../shared'
import { compileTransformEntryResult, createTransformStageMeasurer, handleTransformEntryPageLayoutFlow, isVueCssImporterDirtyReasonSummary, isVueStyleOnlyDirtyReasonSummary, loadTransformSource, logTransformFileError, normalizeVueTransformResult, resolveDirtyVueEntryId, resolveTransformAutoRoutesSource, resolveTransformEntryFlags, resolveTransformFilename } from './shared'
import { createSfcStyleBlocksSignature } from './styleOnlyRefresh'
import { finalizeVueTransform } from './transformFile/finalize'
import { tryRefreshJsonOnlyVueCompilation } from './transformFile/jsonOnly'
import { tryReuseVueCompilation } from './transformFile/reuse'

export async function transformVueLikeFile(options: {
  ctx: CompilerContext
  pluginCtx: any
  code: string
  id: string
  compilationCache: VueCompilationCache
  validatedCompilations?: WeakSet<import('wevu/compiler').VueTransformResult>
  appShell?: ResolvedAppShell
  setAppShell: (shell: ResolvedAppShell | undefined) => void
  pageMatcher: ReturnType<typeof createPageEntryMatcher> | null
  setPageMatcher: (matcher: ReturnType<typeof createPageEntryMatcher>) => void
  scanDirtySynced: boolean
  setScanDirtySynced: (synced: boolean) => void
  reExportResolutionCache: ReExportResolutionCache
  compileOptionsCache: Map<string, CompileVueFileResolvedOptions>
  componentMetaCache: NonNullable<CompileVueFileResolvedOptions['componentMetaCache']>
  nativeSlotContextCache: NonNullable<CompileVueFileResolvedOptions['nativeSlotContextCache']>
  styleBlocksCache: VueStyleBlocksCache
  styleRefreshTokens: Map<string, number | string>
  scopedSlotModules: Map<string, string>
  emittedScopedSlotChunks: Set<string>
  classStyleRuntimeWarned: { value: boolean }
  readAndParseSfc: typeof import('../../../utils/vueSfc').readAndParseSfc
  createReadAndParseSfcOptions: typeof import('../../../utils/vueSfc').createReadAndParseSfcOptions
}) {
  const {
    ctx,
    pluginCtx,
    code,
    id,
    compilationCache,
    appShell,
    setAppShell,
    pageMatcher,
    setPageMatcher,
    scanDirtySynced,
    setScanDirtySynced,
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
  } = options
  const vueTransformTiming = ctx.configService?.weappViteConfig?.debug?.vueTransformTiming
  const { measureStage, reportTiming } = createTransformStageMeasurer(vueTransformTiming)

  const configService = ctx.configService
  if (!configService) {
    return null
  }

  const filename = resolveTransformFilename({
    id,
    configService,
    pluginCtx,
    getSourceFromVirtualId,
  })
  if (!filename) {
    return null
  }
  const sourceMap = isVueTransformSourceMapEnabled(configService)
  const measureVueHmrStage = async <T>(
    stage: string,
    profileKey: Parameters<typeof recordHmrProfileDuration>[1],
    action: () => Promise<T>,
  ) => {
    const startedAt = performance.now()
    try {
      return await measureStage(stage, action)
    }
    finally {
      recordHmrProfileDuration(
        ctx.runtimeState.build?.hmr?.profile,
        profileKey,
        performance.now() - startedAt,
      )
    }
  }

  try {
    const cachedCompilation = compilationCache.get(filename)
    const previousStyleSignature = createSfcStyleBlocksSignature(
      (cachedCompilation?.result.meta?.styleBlocks as SFCStyleBlock[] | undefined)
      ?? styleBlocksCache.get(filename),
    )
    const source = await measureVueHmrStage('readSource', 'vueReadSourceMs', async () => await loadTransformSource({
      code,
      filename,
      isDev: configService.isDev,
      readFileCached,
    }))
    const { isPage, isApp } = await measureStage('matchPageEntry', async () => await resolveTransformEntryFlags({
      pageMatcher,
      setPageMatcher,
      createPageMatcher: createPageEntryMatcher,
      configService,
      scanService: ctx.scanService,
      scanDirty: ctx.runtimeState.scan.isDirty,
      scanDirtySynced,
      setScanDirtySynced,
      filename,
    }))

    let transformedSource = source
    let autoRoutesSignature: string | undefined
    if (isApp) {
      const transformed = await measureStage('ensureAutoRoutes', async () => await resolveTransformAutoRoutesSource({
        source: transformedSource,
        autoRoutesService: ctx.autoRoutesService,
      }))
      transformedSource = transformed.source
      autoRoutesSignature = transformed.signature
    }
    const resolvedPageLayoutPlan = isPage
      ? await measureStage('resolvePageLayout', async () => await handleTransformEntryPageLayoutFlow({
          pluginCtx,
          ctx,
          filename,
          source: transformedSource,
        }))
      : undefined
    const resolveOptions = () => createCompileVueFileOptions(
      ctx,
      pluginCtx,
      filename,
      isPage,
      isApp,
      configService,
      {
        reExportResolutionCache,
        classStyleRuntimeWarned,
        compileOptionsCache,
        componentMetaCache,
        nativeSlotContextCache,
      },
      resolvedPageLayoutPlan,
      appShell,
    )
    const jsxOptions = /\.[jt]sx$/.test(filename) ? resolveOptions() : undefined
    const pageLayoutSignature = createCompilerPageLayoutPlanSignature(resolvedPageLayoutPlan)
    const appShellSignature = createCompilerAppShellSignature(isPage && !isApp ? appShell : undefined)
    if (
      cachedCompilation
      && (
        cachedCompilation.jsxComponentEntry !== jsxOptions?.jsx?.componentEntry
        || cachedCompilation.pageLayoutSignature !== pageLayoutSignature
        || cachedCompilation.appShellSignature !== appShellSignature
      )
    ) {
      cachedCompilation.source = undefined
      cachedCompilation.styleIndependentSignature = undefined
    }
    const dirtyVueEntryIds = ctx.runtimeState?.build?.hmr?.dirtyVueEntryIds
    const dirtyEntryId = resolveDirtyVueEntryId(dirtyVueEntryIds, filename)
    // 脏入口已由依赖图按整个批次计算；profile.file 只描述其中一个文件，不能判定缓存可用。
    const isJsxTemplateDependencyDirty = Boolean(dirtyEntryId && cachedCompilation?.result.meta?.jsxDependencies?.length)
    const isCssImporterDirty = isVueCssImporterDirtyReasonSummary(
      ctx.runtimeState?.build?.hmr?.profile?.dirtyReasonSummary,
    )
    const canAttemptStyleOnlyReuse = isVueStyleOnlyDirtyReasonSummary(
      ctx.runtimeState?.build?.hmr?.profile?.dirtyReasonSummary,
    )
    const reuseResult = await tryReuseVueCompilation({
      ctx,
      pluginCtx,
      filename,
      source: transformedSource,
      cachedCompilation,
      previousStyleSignature,
      autoRoutesSignature,
      dirtyEntryId,
      dirtyVueEntryIds,
      isCssImporterDirty,
      canAttemptStyleOnlyReuse,
      isJsxTemplateDependencyDirty,
      sourceMap,
      isApp,
      styleBlocksCache,
      styleRefreshTokens,
      readAndParseSfc,
      createReadAndParseSfcOptions,
      measureStage,
      measureVueHmrStage,
      reportTiming,
    })
    if (reuseResult.returnedCode) {
      // 编译结果可跨轮复用，emitFile 的入口声明仍属于当前原生构建代次。
      const relativeBase = resolveVueOutputBase(configService, filename)
      if (relativeBase && cachedCompilation) {
        emitScopedSlotChunks(pluginCtx, relativeBase, cachedCompilation.result, scopedSlotModules, emittedScopedSlotChunks, configService.outputExtensions)
      }
      if (cachedCompilation) {
        options.validatedCompilations?.add(cachedCompilation.result)
      }
      return {
        code: reuseResult.returnedCode.code,
        map: reuseResult.returnedCode.map,
      }
    }
    const { currentStyleIndependentSignature } = reuseResult
    const compileOptions = jsxOptions ?? resolveOptions()

    if (configService.isDev && compileOptions.jsx?.componentEntry !== false) {
      // 只登记真实入口，工具模块的默认导出不能改变组件注册拓扑。
      resolveVueEntryTopologySignature(configService, filename, source)
    }

    const jsonOnlyResult = await measureVueHmrStage('refreshJsonConfig', 'vueCompileMs', async () => {
      return await tryRefreshJsonOnlyVueCompilation({
        cachedResult: cachedCompilation?.source === undefined ? undefined : cachedCompilation.result,
        compileOptions,
        dirtyEntryId,
        dirtyReasonSummary: ctx.runtimeState?.build?.hmr?.profile?.dirtyReasonSummary,
        filename,
        isDev: configService.isDev,
        scanDirty: ctx.runtimeState.scan.isDirty,
        source: transformedSource,
        autoRoutesSignature,
        cachedAutoRoutesSignature: cachedCompilation?.autoRoutesSignature,
      })
    })
    if (jsonOnlyResult) {
      if (isPage) {
        setVueBundlePageLayoutPlan(jsonOnlyResult, resolvedPageLayoutPlan)
      }
      const returnedCode = await finalizeVueTransform({
        ctx,
        pluginCtx,
        filename,
        source: transformedSource,
        appShellSignature,
        autoRoutesSignature,
        result: jsonOnlyResult,
        pageLayoutSignature,
        compilationCache,
        currentStyleIndependentSignature: cachedCompilation?.styleIndependentSignature,
        previousStyleSignature,
        dirtyEntryId,
        dirtyVueEntryIds,
        isCssImporterDirty,
        isPage,
        isApp,
        sourceMap,
        styleBlocksCache,
        styleRefreshTokens,
        scopedSlotModules,
        emittedScopedSlotChunks,
        setAppShell,
        readAndParseSfc,
        createReadAndParseSfcOptions,
        measureStage,
        measureVueHmrStage,
        reportTiming,
      })
      const finalized = compilationCache.get(filename)
      if (finalized) {
        options.validatedCompilations?.add(finalized.result)
      }
      return {
        code: returnedCode.code,
        map: returnedCode.map,
      }
    }

    const result = normalizeVueTransformResult(await measureVueHmrStage('compile', 'vueCompileMs', async () => await compileTransformEntryResult({
      transformedSource,
      filename,
      compileOptions,
      compileVueFile,
      compileJsxFile,
    })))
    if (isPage) {
      setVueBundlePageLayoutPlan(result, resolvedPageLayoutPlan)
    }
    const returnedCode = await finalizeVueTransform({
      ctx,
      pluginCtx,
      filename,
      source: transformedSource,
      appShellSignature,
      autoRoutesSignature,
      result,
      pageLayoutSignature,
      compilationCache,
      currentStyleIndependentSignature,
      previousStyleSignature,
      dirtyEntryId,
      dirtyVueEntryIds,
      isCssImporterDirty,
      isPage,
      isApp,
      sourceMap,
      styleBlocksCache,
      styleRefreshTokens,
      scopedSlotModules,
      emittedScopedSlotChunks,
      setAppShell,
      readAndParseSfc,
      createReadAndParseSfcOptions,
      measureStage,
      measureVueHmrStage,
      reportTiming,
    })
    const finalized = compilationCache.get(filename)
    if (finalized) {
      finalized.jsxComponentEntry = jsxOptions?.jsx?.componentEntry
      options.validatedCompilations?.add(finalized.result)
    }

    return {
      code: returnedCode.code,
      map: returnedCode.map,
    }
  }
  catch (error) {
    logTransformFileError(filename, error)
    throw error
  }
}
