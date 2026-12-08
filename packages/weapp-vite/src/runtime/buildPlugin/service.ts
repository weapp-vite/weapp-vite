import type { Stats } from 'node:fs'
import type PQueue from 'p-queue'
import type {
  RolldownOutput,
  RolldownWatcher,
  RolldownWatcherEvent,
} from 'rolldown'
import type { InlineConfig } from 'vite'
import type { BuildTarget, CompilerContext, MutableCompilerContext } from '../../context'
import type { DevModuleGraphChange, DevModuleGraphProvider } from '../../moduleGraph/devProvider'
import type { PublicAssetOptions } from '../../plugins/asset/publicSources'
import type { ChangeEvent, SubPackageMetaValue } from '../../types'
import type { HmrProfileRecordMetadata, HmrProfileSourceEvent } from '../../utils/hmrProfile/provenance'
import type { HmrRuntimeDecision } from '../hmrRuntime'
import type { HmrOutputGeneration } from '../hmrRuntimeSession'
import type { StatefulHmrProfileHandoff } from '../statefulHmr/profile'
import type { SidecarWatcher } from '../watcher/types'
import type { AppShellSnapshot } from './appShellSnapshot'
import type { ClassicConfigWatcher } from './classicConfigWatcher'
import type { DevBuildWatcherController } from './devBuildWatcher'
import type { DevWatcherSession } from './devWatcherSession'
import type { InitialBuildRouteEvidence } from './initialBuildChanges'
import { randomUUID } from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import process from 'node:process'
import { removeExtensionDeep } from '@weapp-core/shared'
import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { build } from 'vite'
import { debug, logger } from '../../context/shared'
import { createDevModuleGraphProvider } from '../../moduleGraph/devProvider'
import { hasDevModuleGraphHost, reportDevModuleGraphBuild } from '../../moduleGraph/host'
import { ownsCompilerContentSource } from '../../plugins/compilerPlugin/contentSources'
import { compilerSourceId } from '../../plugins/compilerPlugin/hmr'
import { hasManagedCompilerEntries } from '../../plugins/compilerPluginRegistry'
import { isCompilerContentSource, resolveCompilerContentOwner, resolveCompilerContentUpdate } from '../../plugins/core/lifecycle/compilerContent'
import { createVueEntryUpdateInspector } from '../../plugins/core/lifecycle/vueEntryUpdate'
import { collectVueStyleScriptChanges } from '../../plugins/core/lifecycle/vueStyleDependency'
import { invalidateSharedStyleCache } from '../../plugins/css/shared/preprocessor'
import { mayUseSubpackageAssetNames } from '../../plugins/subpackageOutput/template'
import { invalidateFileCache } from '../../plugins/utils/cache'
import {
  configSuffixes,
  defaultIgnoredDirNames,
  isSidecarFile,
  watchedCssExts,
  watchedCssSuffixes,
  watchedTemplateExts,
} from '../../plugins/utils/invalidateEntry/shared'
import { isLayoutSourcePath } from '../../plugins/utils/layoutSourcePath'
import { readCompilerInput } from '../../plugins/utils/sourceSnapshot'
import { isAppVueFile } from '../../plugins/vue/transform/appShell'
import { changeFileExtension } from '../../utils/file'
import { createHmrProfileEventId, recordHmrProfileDuration, resolveActiveHmrProfileJsonPath } from '../../utils/hmrProfile'
import { resolveCompilerOutputExtensions } from '../../utils/outputExtensions'
import { isPathInside } from '../../utils/path'
import { syncProjectConfigToOutput } from '../../utils/projectConfig'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { isWxmlDependency } from '../../wxml/processing/dependencies'
import { ownsAutoRoutesTopologyChange, subscribeAutoRoutesTopology } from '../autoRoutesPlugin/topology'
import { resolveIdePrivateConfigPath } from '../classicIdeConfig/leases'
import { prepareClassicIdeConfig } from '../classicIdeConfig/prepare'
import { restartCompilerContextInputObservation } from '../compilerSession/context'
import { waitForBuildTasks } from '../compilerSession/tasks'
import { findSkylineRendererFiles, formatHmrRuntimeStartupMessages, resolveHmrRuntimeDecision } from '../hmrRuntime'
import { getHmrRuntimeCapabilityFallback, HmrRuntimeCapabilityError } from '../hmrRuntimeCapabilities'
import { getHmrRuntimeSession } from '../hmrRuntimeSession'
import { createHmrStyleUpdatePlan, getHmrStyleUpdatePlan, mergeHmrStyleUpdatePlan, settleHmrStyleUpdatePlan, withHmrStyleUpdatePlan } from '../hmrStyleUpdate'
import { resetRuntimeStateForFreshBuild } from '../resetRuntimeState'
import { createSharedBuildConfig } from '../sharedBuildConfig'
import { isStatefulHmrRuntimeCompatibilityError } from '../statefulHmr/commonRuntime'
import { getStatefulHmrHost } from '../statefulHmr/hostPlugins'
import { disposePreparedStatefulHmrHost, prepareStatefulClassicHandoff, prepareStatefulHmrHost, runStatefulHmrDev } from '../statefulHmr/session'
import { buildStatefulHmrSnapshot, prepareStatefulHmrSnapshot } from '../statefulHmr/snapshotBuild'
import { clearStatefulHmrSnapshot, takeStatefulHmrSnapshot } from '../statefulHmr/snapshotHandoff'
import { syncProjectSupportFiles } from '../supportFiles'
import { watchAssetSources } from '../watch/assets'
import { createAssetSourceSession } from '../watch/assetSession'
import { createBuildWatchFilter } from '../watch/buildWatch'
import { createFileWatcher } from '../watch/fileWatcher'
import { createNativeWatchBridge } from '../watch/nativeWatch'
import {
  assertDevOutputDirectory,
  createDevConfigDependencyFiles,
  createDevConfigWatchFiles,
  createDevEnvWatchFiles,
  createDevOutputMatcher,
  isDevConfigWatchFile,
} from '../watch/options'
import { claimSidecarDelivery } from '../watch/sidecarDelivery'
import { deduplicateCleanupErrors } from '../watcher/cleanupErrors'
import { bindWatcherServiceController, closeWatcherControllerResources, registerWatcherServiceController } from '../watcher/controllerClose'
import { retainWatcherService } from '../watcherPlugin'
import { captureAppShellSnapshot, resolveAppShellSnapshotChange, withInitialAppShellSnapshot } from './appShellSnapshot'
import { createClassicConfigWatcher } from './classicConfigWatcher'
import { createDevBuildWatcher } from './devBuildWatcher'
import { createDevWatcherSession } from './devWatcherSession'
import { captureEntryTopology } from './entryTopology'
import { createHmrProfileMetricsPlugin } from './hmrProfileMetricsPlugin'
import { createIndependentBuilder } from './independent'
import { getInitialBuildInputObservation } from './initialBuildChanges'
import { configureNpmPublication, usesBundlerNpmPublication } from './npmPublication'
import { cleanOutputs, isOutputRootInsideOutDir, resetEmittedOutputCaches, shouldCleanOutputs } from './outputs'
import { assertPluginProjectOutput, createPluginProjectSession, isPluginProjectClosing, runPluginProjectRestart, setPluginProjectBuildOptions } from './pluginProject'
import { bindClassicSettlement } from './settlement'
import { createSnapshotBuildConfig } from './snapshotConfig'
import { refreshSnapshotSources } from './snapshotSources'
import { observeClassicSourceChange } from './sourceObservation'
import { beginClassicSourcePublication } from './sourcePublication'
import { republishExistingAppAsset, republishExistingOutputScripts, resolveTouchAppWxssEnabled, touchExistingAppStyle, touchExistingOutputStyles } from './touchAppWxss'
import { buildWithManagedViteWatch, closeViteWatchResult } from './viteWatch'
import { withVueStyleDependencySnapshot } from './vueStyleSnapshot'
import { observeWorkerSources, ownsWorkerSource } from './workerPlan'
import { checkWorkersOptions } from './workers'

export interface BuildOptions {
  skipNpm?: boolean
}

export interface BuildService {
  queue: PQueue
  build: (options?: BuildOptions) => Promise<RolldownOutput | RolldownOutput[] | RolldownWatcher>
  requestConfigRestart: (target?: BuildTarget) => void
  buildIndependentBundle: (root: string, meta: SubPackageMetaValue) => Promise<RolldownOutput>
  getIndependentOutput: (root: string) => RolldownOutput | undefined
  invalidateIndependentOutput: (root: string) => void
}

/** 同一资源可能经局部释放和整体 drain 重复返回原错，聚合时只保留一次。 */
function containsFailure(error: unknown, failure: unknown): boolean {
  if (error === failure) {
    return true
  }
  if (failure instanceof AggregateError) {
    return failure.errors.every((item: unknown) => containsFailure(error, item))
  }
  return error instanceof AggregateError && error.errors.some((item: unknown) => containsFailure(item, failure))
}

function isStyleOnlyHmrUpdate(dirtyReasonSummary?: readonly string[]) {
  if (!dirtyReasonSummary?.length) {
    return false
  }
  return dirtyReasonSummary.every(reason => /^(?:style-sidecar|entry-style-only|css-importer|css-importer-fallback):/.test(reason))
}

interface HmrProfileJsonSample extends HmrProfileRecordMetadata {
  pipeline: 'standard'
  timestamp: string
  totalMs: number
  eventId?: string
  event?: string
  file?: string
  relativeFile?: string
  sourceRootFile?: string
  buildCoreMs?: number
  buildStartMs?: number
  pluginResolveMs?: number
  transformMs?: number
  coreTransformMs?: number
  wevuTransformMs?: number
  vueTransformMs?: number
  vueReadSourceMs?: number
  vueCompileMs?: number
  vueFinalizeCompiledMs?: number
  vueFinalizeCodeMs?: number
  vueGenerateBundleMs?: number
  vueBundleRefreshMs?: number
  vueBundleAssetsMs?: number
  coreLoadMs?: number
  entryLoadMs?: number
  entryCodeReadMs?: number
  entrySidecarResolveMs?: number
  entryJsonReadMs?: number
  entryVueConfigMs?: number
  entryTemplateScanMs?: number
  entryScriptSetupMs?: number
  entryVueSignatureMs?: number
  entryAutoImportMs?: number
  entryPrepareMs?: number
  entryEmitOutputMs?: number
  entryStyleScanMs?: number
  entryStyleReadMs?: number
  entryResolveMs?: number
  entryChunkEmitMs?: number
  entryChunkLoadMs?: number
  entryChunkEmitFileMs?: number
  entryLayoutMs?: number
  requestGlobalsMs?: number
  weapiResolveMs?: number
  bundlerMs?: number
  renderStartMs?: number
  generateBundleMs?: number
  generateSharedMs?: number
  generateRewriteMs?: number
  generateRewritePrepareMs?: number
  generateRewriteAnalysisMs?: number
  generateRewriteNpmMs?: number
  generateRewritePlatformMs?: number
  generateRewriteRequestGlobalsMs?: number
  generateRewritePreludeMs?: number
  generateRewriteRuntimeMs?: number
  generateModuleGraphMs?: number
  snapshotResolveMs?: number
  snapshotBuildMs?: number
  writeMs?: number
  /** Tailwind 六个连续输出阶段均包含在 writeMs 中，不能与 writeMs 再次相加。 */
  tailwindPrepareMs?: number
  tailwindGenerateMs?: number
  tailwindCssMs?: number
  tailwindTemplateMs?: number
  tailwindJavaScriptMs?: number
  tailwindFinalizeMs?: number
  /** 来源解析与磁盘生成是 tailwindGenerateMs 的累计子项，多 root 可重叠，不能当作连续阶段相加。 */
  tailwindSourceResolveMs?: number
  tailwindDiskGenerateMs?: number
  finalizePrepareMs?: number
  finalizeTemplateMs?: number
  finalizePublishMs?: number
  publicationValidateMs?: number
  publicationIndependentMs?: number
  publicationPruneMs?: number
  watchToDirtyMs?: number
  emitMs?: number
  sharedChunkResolveMs?: number
  chunkEmitCount?: number
  loadCount?: number
  resolveCount?: number
  skippedLoadedCount?: number
  dirtyCount?: number
  pendingCount?: number
  emittedCount?: number
  vueBundleEligibleCount?: number
  vueBundleEmittedCount?: number
  vueBundleCacheHitCount?: number
  vueBundleRecompileCount?: number
  vueBundleStyleOnlyCount?: number
  vueBundleFallbackCount?: number
  rewriteAnalysisCacheHitCount?: number
  rewriteAnalysisCacheMissCount?: number
  dirtyReasonSummary?: string[]
  pendingReasonSummary?: string[]
}

interface HmrPhaseRegressionCandidate {
  label: 'build-core'
    | 'build-start'
    | 'plugin-resolve'
    | 'transform'
    | 'core-transform'
    | 'wevu-transform'
    | 'vue-transform'
    | 'vue-read'
    | 'vue-compile'
    | 'vue-finalize-compiled'
    | 'vue-finalize-code'
    | 'core-load'
    | 'entry-load'
    | 'entry-code-read'
    | 'entry-sidecar-resolve'
    | 'entry-json-read'
    | 'entry-vue-config'
    | 'entry-template-scan'
    | 'entry-script-setup'
    | 'entry-vue-signature'
    | 'entry-auto-import'
    | 'entry-prepare'
    | 'entry-emit-output'
    | 'entry-style-scan'
    | 'entry-style-read'
    | 'entry-resolve'
    | 'entry-chunk-emit'
    | 'entry-chunk-load'
    | 'entry-chunk-emit-file'
    | 'entry-layout'
    | 'request-globals'
    | 'weapi-resolve'
    | 'render-start'
    | 'generate'
    | 'generate-shared'
    | 'generate-rewrite'
    | 'module-graph'
    | 'snapshot-resolve'
    | 'snapshot-build'
    | 'watch->dirty'
    | 'emit'
    | 'shared'
    | 'write'
  currentMs: number
  averageMs: number
  ratio: number
}

interface SnapshotBuildReason {
  bypassBuildWatchFilter?: boolean
  verifyInitialInput?: boolean
  verifyInitialSidecarCreation?: () => boolean
  initialSidecarSource?: string
  verifyInitialModuleOwner?: boolean
  initialRoute?: InitialBuildRouteEvidence
  routeDirectory?: boolean
  sourceEvent?: HmrProfileSourceEvent
  event?: ChangeEvent
  file?: string
  forceFullRescan?: boolean
  independentOutput?: boolean
  independentRoots?: string[]
  independentMetadata?: boolean
}

interface SnapshotBuildBatch {
  reasons: SnapshotBuildReason[]
  startedAt: number
}

interface DevWatcherCleanup {
  releaseSession: () => void
}

function collectStatefulHmrEntryIds(
  initialEntryIds: Iterable<string>,
): Set<string> {
  // Only resolved logical entries are safe stateful-HMR patch boundaries.
  // Modules discovered inside emitted chunks are dependencies and must not be
  // promoted to entries, otherwise dependency changes bypass full rebuilds.
  return new Set(Array.from(initialEntryIds, id => normalizeFsResolvedId(id)))
}

function resolveSnapshotSidecarDirtySummary(
  filePath: string,
  affectedEntries?: Iterable<string>,
) {
  const normalizedFile = normalizeFsResolvedId(filePath)
  const configSuffix = configSuffixes.find(suffix => normalizedFile.endsWith(suffix))
  if (configSuffix) {
    return 'json-sidecar:1'
  }
  const ext = path.extname(normalizedFile)
  if (ext && watchedCssExts.has(ext)) {
    const styleBase = removeExtensionDeep(normalizedFile)
    const isDirectStyleSidecar = affectedEntries
      ? Array.from(affectedEntries).some((entryId) => {
          return removeExtensionDeep(normalizeFsResolvedId(entryId)) === styleBase
        })
      : true
    return isDirectStyleSidecar ? 'style-sidecar:1' : 'css-importer:1'
  }
  if (ext && watchedTemplateExts.has(ext)) {
    return 'sidecar-direct:1'
  }
  return 'importer-graph:1'
}

type ActiveConfigService = NonNullable<MutableCompilerContext['configService']>
const SNAPSHOT_BUILD_BATCH_DELAY_MS = 8

function shouldHandleSnapshotSidecarFile(filePath: string, ctx: MutableCompilerContext) {
  const configService = ctx.configService!
  if (isSidecarFile(filePath, configService.platform)) {
    return true
  }
  const normalizedFile = normalizeFsResolvedId(filePath)
  const normalizedSrcRoot = normalizeFsResolvedId(configService.absoluteSrcRoot)
  if (normalizedFile === normalizedSrcRoot || normalizedFile.startsWith(`${normalizedSrcRoot}/`)) {
    return ctx.runtimeState.build.hmr.sharedChunkSourceModuleIds.has(normalizedFile)
  }
  return path.extname(filePath) !== ''
}

function createSnapshotSidecarWatchPatterns(
  configService: ActiveConfigService,
  buildWatchFilter: ReturnType<typeof createBuildWatchFilter>,
  includeConfigDependencies = true,
) {
  return [...new Set([
    // 监听器不展开 glob；目录监听才能覆盖尚未进入主依赖图的独立包 sidecar。
    configService.absoluteSrcRoot,
    ...(includeConfigDependencies ? createDevConfigDependencyFiles(configService) : []),
    ...createDevEnvWatchFiles(configService).filter(file => !isPathInside(configService.absoluteSrcRoot, file)),
    ...buildWatchFilter.targets,
  ].map(pattern => path.normalize(pattern)))]
}

function createSnapshotSidecarIgnoredMatcher(
  ctx: MutableCompilerContext,
  buildWatchFilter: ReturnType<typeof createBuildWatchFilter>,
) {
  const configService = ctx.configService
  if (!configService) {
    return undefined
  }
  const ignoredRoots = new Set<string>()
  const watchRoot = normalizeFsResolvedId(configService.absoluteSrcRoot)
  for (const dirName of defaultIgnoredDirNames) {
    ignoredRoots.add(normalizeFsResolvedId(path.join(configService.absoluteSrcRoot, dirName)))
  }
  ignoredRoots.add(normalizeFsResolvedId(configService.outDir))
  if (configService.mpDistRoot) {
    ignoredRoots.add(normalizeFsResolvedId(path.resolve(configService.cwd, configService.mpDistRoot)))
  }
  return (candidate: string, stats?: Stats) => {
    const normalized = normalizeFsResolvedId(candidate)
    if (buildWatchFilter.ignored(normalized, stats)) {
      return true
    }
    if (normalized === watchRoot) {
      return false
    }
    for (const ignored of ignoredRoots) {
      if (normalized === ignored || normalized.startsWith(`${ignored}/`)) {
        return true
      }
    }
    return false
  }
}

async function closeWatcherEventResult(event: Extract<RolldownWatcherEvent, { code: 'BUNDLE_END' | 'ERROR' }>) {
  try {
    if (typeof event.result?.close === 'function') {
      await closeViteWatchResult(event.result)
    }
  }
  catch (error) {
    logger.warn('[weapp-vite] 关闭构建结果失败：', error)
  }
}

export function createBuildService(ctx: MutableCompilerContext): BuildService {
  const profileSessionId = randomUUID()
  let profileBuildSequence = 0
  let profileWriteChain = Promise.resolve()
  let lastHmrSlowTipProfileCount = 0
  let devHmrDecision: HmrRuntimeDecision | undefined
  let devHmrRuntimeNoticeLogged = false
  let skylineHmrFallbackApplied = false
  let activeDevSession: object | undefined
  const devWatcherCleanups = new WeakMap<RolldownWatcher, DevWatcherCleanup>()

  const SKYLINE_HMR_COMPATIBILITY_URL = 'https://developers.weixin.qq.com/miniprogram/dev/framework/runtime/skyline/migration/compatibility.html#%E5%B8%B8%E8%A7%81%E7%9A%84%E5%85%BC%E5%AE%B9%E9%97%AE%E9%A2%98'

  function logHmrRuntimeDecision(decision: HmrRuntimeDecision) {
    if (devHmrRuntimeNoticeLogged) {
      return
    }
    devHmrRuntimeNoticeLogged = true
    for (const message of formatHmrRuntimeStartupMessages(decision)) {
      logger.info(message)
    }
  }

  async function applySkylineHmrFallback(options: {
    compileHotReLoad?: unknown
    configured?: HmrRuntimeDecision['configured']
    files: string[]
  }) {
    const configService = ctx.configService
    if (!configService) {
      return false
    }
    const currentDecision = devHmrDecision ?? resolveHmrRuntimeDecision({
      platform: configService.platform,
      configured: options.configured,
      compileHotReLoad: options.compileHotReLoad,
    })
    if (
      skylineHmrFallbackApplied
      || (currentDecision.runtime === 'classic' && options.compileHotReLoad !== true)
    ) {
      return false
    }

    skylineHmrFallbackApplied = true
    devHmrDecision = resolveHmrRuntimeDecision({
      platform: configService.platform,
      configured: currentDecision.configured,
      compileHotReLoad: options.compileHotReLoad,
      skyline: true,
    })

    const detectedFiles = options.files.slice(0, 3).join('、')
    const detectedSuffix = detectedFiles ? `（${detectedFiles}）` : ''
    logger.warn(`检测到 Skyline 渲染配置${detectedSuffix}。微信开发者工具暂不支持 Skyline 状态保持热重载，本次 dev 会话已降级为 classic。详情：${SKYLINE_HMR_COMPATIBILITY_URL}`)
    return true
  }

  function createHmrProfileJsonSample(totalMs: number): HmrProfileJsonSample {
    const profile = ctx.runtimeState.build.hmr.profile
    const relativeFile = profile.file && ctx.configService
      ? ctx.configService.relativeCwd(profile.file)
      : undefined
    const sourceRootFile = profile.file && ctx.configService
      ? ctx.configService.relativeAbsoluteSrcRoot(profile.file)
      : undefined
    return {
      schemaVersion: 1,
      pipeline: 'standard',
      sessionId: profileSessionId,
      buildId: profile.buildId,
      batchId: profile.batchId,
      sourceEvents: profile.sourceEvents?.map(event => ({ ...event })),
      batchWaitMs: profile.batchWaitMs,
      queueWaitMs: profile.queueWaitMs,
      clock: { durations: 'performance.now', timestamp: 'UTC', timeOrigin: performance.timeOrigin },
      correlation: profile.sourceEvents?.length ? 'known' : 'unknown',
      estimates: { buildCoreMs: 'residual-overlapping-phases' },
      status: 'complete',
      timestamp: new Date().toISOString(),
      totalMs,
      eventId: profile.eventId,
      event: profile.event,
      file: profile.file,
      relativeFile,
      sourceRootFile,
      buildCoreMs: profile.buildCoreMs,
      buildStartMs: profile.buildStartMs,
      pluginResolveMs: profile.pluginResolveMs,
      transformMs: profile.transformMs,
      coreTransformMs: profile.coreTransformMs,
      wevuTransformMs: profile.wevuTransformMs,
      vueTransformMs: profile.vueTransformMs,
      vueReadSourceMs: profile.vueReadSourceMs,
      vueCompileMs: profile.vueCompileMs,
      vueFinalizeCompiledMs: profile.vueFinalizeCompiledMs,
      vueFinalizeCodeMs: profile.vueFinalizeCodeMs,
      vueGenerateBundleMs: profile.vueGenerateBundleMs,
      vueBundleRefreshMs: profile.vueBundleRefreshMs,
      vueBundleAssetsMs: profile.vueBundleAssetsMs,
      coreLoadMs: profile.coreLoadMs,
      entryLoadMs: profile.entryLoadMs,
      entryCodeReadMs: profile.entryCodeReadMs,
      entrySidecarResolveMs: profile.entrySidecarResolveMs,
      entryJsonReadMs: profile.entryJsonReadMs,
      entryVueConfigMs: profile.entryVueConfigMs,
      entryTemplateScanMs: profile.entryTemplateScanMs,
      entryScriptSetupMs: profile.entryScriptSetupMs,
      entryVueSignatureMs: profile.entryVueSignatureMs,
      entryAutoImportMs: profile.entryAutoImportMs,
      entryPrepareMs: profile.entryPrepareMs,
      entryEmitOutputMs: profile.entryEmitOutputMs,
      entryStyleScanMs: profile.entryStyleScanMs,
      entryStyleReadMs: profile.entryStyleReadMs,
      entryResolveMs: profile.entryResolveMs,
      entryChunkEmitMs: profile.entryChunkEmitMs,
      entryChunkLoadMs: profile.entryChunkLoadMs,
      entryChunkEmitFileMs: profile.entryChunkEmitFileMs,
      entryLayoutMs: profile.entryLayoutMs,
      requestGlobalsMs: profile.requestGlobalsMs,
      weapiResolveMs: profile.weapiResolveMs,
      bundlerMs: profile.bundlerMs,
      renderStartMs: profile.renderStartMs,
      generateBundleMs: profile.generateBundleMs,
      generateSharedMs: profile.generateSharedMs,
      generateRewriteMs: profile.generateRewriteMs,
      generateRewritePrepareMs: profile.generateRewritePrepareMs,
      generateRewriteAnalysisMs: profile.generateRewriteAnalysisMs,
      generateRewriteNpmMs: profile.generateRewriteNpmMs,
      generateRewritePlatformMs: profile.generateRewritePlatformMs,
      generateRewriteRequestGlobalsMs: profile.generateRewriteRequestGlobalsMs,
      generateRewritePreludeMs: profile.generateRewritePreludeMs,
      generateRewriteRuntimeMs: profile.generateRewriteRuntimeMs,
      generateModuleGraphMs: profile.generateModuleGraphMs,
      snapshotResolveMs: profile.snapshotResolveMs,
      snapshotBuildMs: profile.snapshotBuildMs,
      writeMs: profile.writeMs,
      tailwindPrepareMs: profile.tailwindPrepareMs,
      tailwindGenerateMs: profile.tailwindGenerateMs,
      tailwindCssMs: profile.tailwindCssMs,
      tailwindTemplateMs: profile.tailwindTemplateMs,
      tailwindJavaScriptMs: profile.tailwindJavaScriptMs,
      tailwindFinalizeMs: profile.tailwindFinalizeMs,
      tailwindSourceResolveMs: profile.tailwindSourceResolveMs,
      tailwindDiskGenerateMs: profile.tailwindDiskGenerateMs,
      finalizePrepareMs: profile.finalizePrepareMs,
      finalizeTemplateMs: profile.finalizeTemplateMs,
      finalizePublishMs: profile.finalizePublishMs,
      publicationValidateMs: profile.publicationValidateMs,
      publicationIndependentMs: profile.publicationIndependentMs,
      publicationPruneMs: profile.publicationPruneMs,
      watchToDirtyMs: profile.watchToDirtyMs,
      emitMs: profile.emitMs,
      sharedChunkResolveMs: profile.sharedChunkResolveMs,
      chunkEmitCount: profile.chunkEmitCount,
      loadCount: profile.loadCount,
      resolveCount: profile.resolveCount,
      skippedLoadedCount: profile.skippedLoadedCount,
      dirtyCount: profile.dirtyCount,
      pendingCount: profile.pendingCount,
      emittedCount: profile.emittedCount,
      vueBundleEligibleCount: profile.vueBundleEligibleCount,
      vueBundleEmittedCount: profile.vueBundleEmittedCount,
      vueBundleCacheHitCount: profile.vueBundleCacheHitCount,
      vueBundleRecompileCount: profile.vueBundleRecompileCount,
      vueBundleStyleOnlyCount: profile.vueBundleStyleOnlyCount,
      vueBundleFallbackCount: profile.vueBundleFallbackCount,
      rewriteAnalysisCacheHitCount: profile.rewriteAnalysisCacheHitCount,
      rewriteAnalysisCacheMissCount: profile.rewriteAnalysisCacheMissCount,
      dirtyReasonSummary: profile.dirtyReasonSummary?.slice(),
      pendingReasonSummary: profile.pendingReasonSummary?.slice(),
    }
  }

  function recordHmrProfile(totalMs: number) {
    const hmrState = ctx.runtimeState.build.hmr
    hmrState.recentProfiles.push(createHmrProfileJsonSample(totalMs))
    if (hmrState.recentProfiles.length > 5) {
      hmrState.recentProfiles.splice(0, hmrState.recentProfiles.length - 5)
    }
  }

  function resetHmrProfile() {
    ctx.runtimeState.build.hmr.profile = {}
  }

  function resolveHmrProfileJsonPath() {
    return resolveActiveHmrProfileJsonPath({
      cwd: ctx.configService?.cwd ?? process.cwd(),
      option: ctx.configService?.weappViteConfig.hmr?.profileJson,
    })
  }

  function finalizeHmrProfile(totalMs: number) {
    const profile = ctx.runtimeState.build.hmr.profile
    const measuredMs = [
      profile.transformMs,
      profile.buildStartMs,
      profile.pluginResolveMs,
      profile.coreLoadMs,
      profile.renderStartMs,
      profile.generateBundleMs,
      profile.watchToDirtyMs,
      profile.emitMs,
      profile.writeMs,
    ].reduce<number>((sum, value) => sum + (typeof value === 'number' ? value : 0), 0)
    profile.buildCoreMs = Math.max(0, totalMs - measuredMs)
  }

  function appendHmrMetricsPlugin(config: InlineConfig) {
    if (!ctx.configService?.isDev) {
      return config
    }
    const plugins = config.plugins
    return {
      ...config,
      plugins: [
        ...(plugins ? (Array.isArray(plugins) ? plugins : [plugins]) : []),
        createHmrProfileMetricsPlugin(ctx),
      ],
    } satisfies InlineConfig
  }

  function formatReasonLabel(reason: string) {
    if (reason.startsWith('entry-direct:')) {
      return 'entry'
    }
    if (reason.startsWith('sidecar-direct:')) {
      return 'sidecar'
    }
    if (reason.startsWith('importer-graph:')) {
      return 'importer'
    }
    if (reason.startsWith('layout-self:')) {
      return 'layout-self'
    }
    if (reason.startsWith('layout-dependent:')) {
      return 'layout-dependent'
    }
    if (reason.startsWith('layout-propagation:')) {
      return 'layout'
    }
    if (reason.startsWith('layout-fallback-full:')) {
      return 'layout-full'
    }
    if (reason.startsWith('auto-routes-topology:')) {
      return 'routes-topology'
    }
    if (reason.startsWith('shared-chunk(')) {
      const countMatch = reason.match(/\+(\d+):/)
      return countMatch ? `shared+${countMatch[1]}` : 'shared'
    }
    return reason
  }

  function formatReasonSummary(reasons?: string[]) {
    if (!reasons?.length) {
      return undefined
    }
    const labels = reasons.map(formatReasonLabel)
    const [first, ...rest] = labels
    return rest.length ? `${first}+${rest.length}` : first
  }

  function formatHmrRecentSummary() {
    const recentProfiles = ctx.runtimeState.build.hmr.recentProfiles
    if (recentProfiles.length < 2) {
      return ''
    }

    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
    const totalValues = recentProfiles.map(item => item.totalMs)
    const segments = [
      `近${recentProfiles.length}次 avg ${average(totalValues).toFixed(0)} ms`,
      `max ${Math.max(...totalValues).toFixed(2)} ms`,
    ]

    return `；${segments.join('，')}`
  }

  function resolveHmrLogLevel() {
    return ctx.configService?.weappViteConfig.hmr?.logLevel ?? 'default'
  }

  function formatHmrLogLine(durationMs: number) {
    const duration = durationMs.toFixed(2)
    const profile = ctx.runtimeState.build.hmr.profile
    const logLevel = resolveHmrLogLevel()

    if (logLevel === 'default') {
      return `小程序已重新构建（${duration} ms）`
    }

    if (logLevel === 'concise') {
      const conciseSegments = [
        typeof profile.buildCoreMs === 'number' ? `build-core ${profile.buildCoreMs.toFixed(2)} ms` : undefined,
        typeof profile.buildStartMs === 'number' ? `build-start ${profile.buildStartMs.toFixed(2)} ms` : undefined,
        typeof profile.pluginResolveMs === 'number' ? `plugin-resolve ${profile.pluginResolveMs.toFixed(2)} ms` : undefined,
        typeof profile.bundlerMs === 'number' ? `bundler ${profile.bundlerMs.toFixed(2)} ms` : undefined,
        typeof profile.renderStartMs === 'number' ? `render-start ${profile.renderStartMs.toFixed(2)} ms` : undefined,
        typeof profile.generateBundleMs === 'number' ? `generate ${profile.generateBundleMs.toFixed(2)} ms` : undefined,
        typeof profile.generateSharedMs === 'number' ? `generate-shared ${profile.generateSharedMs.toFixed(2)} ms` : undefined,
        typeof profile.generateRewriteMs === 'number' ? `generate-rewrite ${profile.generateRewriteMs.toFixed(2)} ms` : undefined,
        typeof profile.generateModuleGraphMs === 'number' ? `module-graph ${profile.generateModuleGraphMs.toFixed(2)} ms` : undefined,
        typeof profile.snapshotResolveMs === 'number' ? `snapshot-resolve ${profile.snapshotResolveMs.toFixed(2)} ms` : undefined,
        typeof profile.snapshotBuildMs === 'number' ? `snapshot-build ${profile.snapshotBuildMs.toFixed(2)} ms` : undefined,
        typeof profile.coreLoadMs === 'number' ? `core-load ${profile.coreLoadMs.toFixed(2)} ms` : undefined,
        typeof profile.entryLoadMs === 'number' ? `entry-load ${profile.entryLoadMs.toFixed(2)} ms` : undefined,
        typeof profile.entryEmitOutputMs === 'number' ? `entry-emit-output ${profile.entryEmitOutputMs.toFixed(2)} ms` : undefined,
        typeof profile.entryTemplateScanMs === 'number' ? `entry-template-scan ${profile.entryTemplateScanMs.toFixed(2)} ms` : undefined,
        typeof profile.entryAutoImportMs === 'number' ? `entry-auto-import ${profile.entryAutoImportMs.toFixed(2)} ms` : undefined,
        typeof profile.entryScriptSetupMs === 'number' ? `entry-script-setup ${profile.entryScriptSetupMs.toFixed(2)} ms` : undefined,
        typeof profile.entryVueSignatureMs === 'number' ? `entry-vue-signature ${profile.entryVueSignatureMs.toFixed(2)} ms` : undefined,
        typeof profile.entrySidecarResolveMs === 'number' ? `entry-sidecar-resolve ${profile.entrySidecarResolveMs.toFixed(2)} ms` : undefined,
        typeof profile.entryJsonReadMs === 'number' ? `entry-json-read ${profile.entryJsonReadMs.toFixed(2)} ms` : undefined,
        typeof profile.entryVueConfigMs === 'number' ? `entry-vue-config ${profile.entryVueConfigMs.toFixed(2)} ms` : undefined,
        typeof profile.entryPrepareMs === 'number' ? `entry-prepare ${profile.entryPrepareMs.toFixed(2)} ms` : undefined,
        typeof profile.entryResolveMs === 'number' ? `entry-resolve ${profile.entryResolveMs.toFixed(2)} ms` : undefined,
        typeof profile.entryStyleScanMs === 'number' ? `entry-style-scan ${profile.entryStyleScanMs.toFixed(2)} ms` : undefined,
        typeof profile.entryStyleReadMs === 'number' ? `entry-style-read ${profile.entryStyleReadMs.toFixed(2)} ms` : undefined,
        typeof profile.entryCodeReadMs === 'number' ? `entry-code-read ${profile.entryCodeReadMs.toFixed(2)} ms` : undefined,
        typeof profile.entryChunkEmitMs === 'number' ? `entry-chunk-emit ${profile.entryChunkEmitMs.toFixed(2)} ms` : undefined,
        typeof profile.entryChunkLoadMs === 'number' ? `entry-chunk-load ${profile.entryChunkLoadMs.toFixed(2)} ms` : undefined,
        typeof profile.entryChunkEmitFileMs === 'number' ? `entry-chunk-emit-file ${profile.entryChunkEmitFileMs.toFixed(2)} ms` : undefined,
        typeof profile.entryLayoutMs === 'number' ? `entry-layout ${profile.entryLayoutMs.toFixed(2)} ms` : undefined,
        typeof profile.requestGlobalsMs === 'number' ? `request-globals ${profile.requestGlobalsMs.toFixed(2)} ms` : undefined,
        typeof profile.weapiResolveMs === 'number' ? `weapi-resolve ${profile.weapiResolveMs.toFixed(2)} ms` : undefined,
        typeof profile.transformMs === 'number' ? `transform ${profile.transformMs.toFixed(2)} ms` : undefined,
        typeof profile.vueReadSourceMs === 'number' ? `vue-read ${profile.vueReadSourceMs.toFixed(2)} ms` : undefined,
        typeof profile.vueCompileMs === 'number' ? `vue-compile ${profile.vueCompileMs.toFixed(2)} ms` : undefined,
        typeof profile.vueFinalizeCompiledMs === 'number' ? `vue-finalize-compiled ${profile.vueFinalizeCompiledMs.toFixed(2)} ms` : undefined,
        typeof profile.vueFinalizeCodeMs === 'number' ? `vue-finalize-code ${profile.vueFinalizeCodeMs.toFixed(2)} ms` : undefined,
        typeof profile.writeMs === 'number' ? `write ${profile.writeMs.toFixed(2)} ms` : undefined,
      ].filter((segment): segment is string => Boolean(segment))

      return conciseSegments.length
        ? `小程序已重新构建（${duration} ms，${conciseSegments.join('，')}）`
        : `小程序已重新构建（${duration} ms）`
    }

    const verboseSegments: string[] = []
    if (profile.buildCoreMs !== undefined) {
      verboseSegments.push(`build-core ${profile.buildCoreMs.toFixed(2)} ms`)
    }
    if (profile.transformMs !== undefined) {
      verboseSegments.push(`transform ${profile.transformMs.toFixed(2)} ms`)
    }
    if (profile.vueReadSourceMs !== undefined) {
      verboseSegments.push(`vue-read ${profile.vueReadSourceMs.toFixed(2)} ms`)
    }
    if (profile.vueCompileMs !== undefined) {
      verboseSegments.push(`vue-compile ${profile.vueCompileMs.toFixed(2)} ms`)
    }
    if (profile.vueFinalizeCompiledMs !== undefined) {
      verboseSegments.push(`vue-finalize-compiled ${profile.vueFinalizeCompiledMs.toFixed(2)} ms`)
    }
    if (profile.vueFinalizeCodeMs !== undefined) {
      verboseSegments.push(`vue-finalize-code ${profile.vueFinalizeCodeMs.toFixed(2)} ms`)
    }
    if (profile.buildStartMs !== undefined) {
      verboseSegments.push(`build-start ${profile.buildStartMs.toFixed(2)} ms`)
    }
    if (profile.pluginResolveMs !== undefined) {
      verboseSegments.push(`plugin-resolve ${profile.pluginResolveMs.toFixed(2)} ms`)
    }
    if (profile.bundlerMs !== undefined) {
      verboseSegments.push(`bundler ${profile.bundlerMs.toFixed(2)} ms`)
    }
    if (profile.coreLoadMs !== undefined) {
      verboseSegments.push(`core-load ${profile.coreLoadMs.toFixed(2)} ms`)
    }
    if (profile.entryLoadMs !== undefined) {
      verboseSegments.push(`entry-load ${profile.entryLoadMs.toFixed(2)} ms`)
    }
    if (profile.entryEmitOutputMs !== undefined) {
      verboseSegments.push(`entry-emit-output ${profile.entryEmitOutputMs.toFixed(2)} ms`)
    }
    if (profile.entryTemplateScanMs !== undefined) {
      verboseSegments.push(`entry-template-scan ${profile.entryTemplateScanMs.toFixed(2)} ms`)
    }
    if (profile.entryAutoImportMs !== undefined) {
      verboseSegments.push(`entry-auto-import ${profile.entryAutoImportMs.toFixed(2)} ms`)
    }
    if (profile.entryScriptSetupMs !== undefined) {
      verboseSegments.push(`entry-script-setup ${profile.entryScriptSetupMs.toFixed(2)} ms`)
    }
    if (profile.entryVueSignatureMs !== undefined) {
      verboseSegments.push(`entry-vue-signature ${profile.entryVueSignatureMs.toFixed(2)} ms`)
    }
    if (profile.entrySidecarResolveMs !== undefined) {
      verboseSegments.push(`entry-sidecar-resolve ${profile.entrySidecarResolveMs.toFixed(2)} ms`)
    }
    if (profile.entryJsonReadMs !== undefined) {
      verboseSegments.push(`entry-json-read ${profile.entryJsonReadMs.toFixed(2)} ms`)
    }
    if (profile.entryVueConfigMs !== undefined) {
      verboseSegments.push(`entry-vue-config ${profile.entryVueConfigMs.toFixed(2)} ms`)
    }
    if (profile.entryPrepareMs !== undefined) {
      verboseSegments.push(`entry-prepare ${profile.entryPrepareMs.toFixed(2)} ms`)
    }
    if (profile.entryResolveMs !== undefined) {
      verboseSegments.push(`entry-resolve ${profile.entryResolveMs.toFixed(2)} ms`)
    }
    if (profile.entryStyleScanMs !== undefined) {
      verboseSegments.push(`entry-style-scan ${profile.entryStyleScanMs.toFixed(2)} ms`)
    }
    if (profile.entryStyleReadMs !== undefined) {
      verboseSegments.push(`entry-style-read ${profile.entryStyleReadMs.toFixed(2)} ms`)
    }
    if (profile.entryCodeReadMs !== undefined) {
      verboseSegments.push(`entry-code-read ${profile.entryCodeReadMs.toFixed(2)} ms`)
    }
    if (profile.entryChunkEmitMs !== undefined) {
      verboseSegments.push(`entry-chunk-emit ${profile.entryChunkEmitMs.toFixed(2)} ms`)
    }
    if (profile.entryChunkLoadMs !== undefined) {
      verboseSegments.push(`entry-chunk-load ${profile.entryChunkLoadMs.toFixed(2)} ms`)
    }
    if (profile.entryChunkEmitFileMs !== undefined) {
      verboseSegments.push(`entry-chunk-emit-file ${profile.entryChunkEmitFileMs.toFixed(2)} ms`)
    }
    if (profile.entryLayoutMs !== undefined) {
      verboseSegments.push(`entry-layout ${profile.entryLayoutMs.toFixed(2)} ms`)
    }
    if (profile.requestGlobalsMs !== undefined) {
      verboseSegments.push(`request-globals ${profile.requestGlobalsMs.toFixed(2)} ms`)
    }
    if (profile.weapiResolveMs !== undefined) {
      verboseSegments.push(`weapi-resolve ${profile.weapiResolveMs.toFixed(2)} ms`)
    }
    if (profile.renderStartMs !== undefined) {
      verboseSegments.push(`render-start ${profile.renderStartMs.toFixed(2)} ms`)
    }
    if (profile.generateBundleMs !== undefined) {
      verboseSegments.push(`generate ${profile.generateBundleMs.toFixed(2)} ms`)
    }
    if (profile.generateSharedMs !== undefined) {
      verboseSegments.push(`generate-shared ${profile.generateSharedMs.toFixed(2)} ms`)
    }
    if (profile.generateRewriteMs !== undefined) {
      verboseSegments.push(`generate-rewrite ${profile.generateRewriteMs.toFixed(2)} ms`)
    }
    if (profile.generateModuleGraphMs !== undefined) {
      verboseSegments.push(`module-graph ${profile.generateModuleGraphMs.toFixed(2)} ms`)
    }
    if (profile.snapshotResolveMs !== undefined) {
      verboseSegments.push(`snapshot-resolve ${profile.snapshotResolveMs.toFixed(2)} ms`)
    }
    if (profile.snapshotBuildMs !== undefined) {
      verboseSegments.push(`snapshot-build ${profile.snapshotBuildMs.toFixed(2)} ms`)
    }
    if (profile.writeMs !== undefined) {
      verboseSegments.push(`write ${profile.writeMs.toFixed(2)} ms`)
    }
    if (profile.watchToDirtyMs !== undefined) {
      verboseSegments.push(`watch->dirty ${profile.watchToDirtyMs.toFixed(2)} ms`)
    }
    if (profile.emitMs !== undefined) {
      verboseSegments.push(`emit ${profile.emitMs.toFixed(2)} ms`)
    }
    if (profile.sharedChunkResolveMs !== undefined) {
      verboseSegments.push(`shared ${profile.sharedChunkResolveMs.toFixed(2)} ms`)
    }
    if (
      profile.loadCount !== undefined
      || profile.resolveCount !== undefined
      || profile.chunkEmitCount !== undefined
      || profile.skippedLoadedCount !== undefined
    ) {
      verboseSegments.push(`load/resolve/chunk/skip ${profile.loadCount ?? 0}/${profile.resolveCount ?? 0}/${profile.chunkEmitCount ?? 0}/${profile.skippedLoadedCount ?? 0}`)
    }
    if (
      profile.dirtyCount !== undefined
      || profile.pendingCount !== undefined
      || profile.emittedCount !== undefined
    ) {
      verboseSegments.push(`d/p/e ${profile.dirtyCount ?? 0}/${profile.pendingCount ?? 0}/${profile.emittedCount ?? 0}`)
    }
    const dirtyReason = formatReasonSummary(profile.dirtyReasonSummary)
    const pendingReason = formatReasonSummary(profile.pendingReasonSummary)
    if (dirtyReason || pendingReason) {
      verboseSegments.push(`cause ${dirtyReason ?? '-'} -> ${pendingReason ?? '-'}`)
    }

    return verboseSegments.length
      ? `小程序已重新构建（${duration} ms，${verboseSegments.join('，')}${formatHmrRecentSummary()}）`
      : `小程序已重新构建（${duration} ms）`
  }

  function formatHmrPhaseRegressionHint(
    currentProfile: NonNullable<MutableCompilerContext['runtimeState']>['build']['hmr']['recentProfiles'][number],
    previousProfiles: NonNullable<MutableCompilerContext['runtimeState']>['build']['hmr']['recentProfiles'],
  ) {
    const candidates: HmrPhaseRegressionCandidate[] = []
    const phasePriority: Record<HmrPhaseRegressionCandidate['label'], number> = {
      'emit': 0,
      'shared': 1,
      'write': 2,
      'build-start': 3,
      'plugin-resolve': 4,
      'transform': 5,
      'core-transform': 6,
      'wevu-transform': 7,
      'vue-transform': 8,
      'vue-read': 9,
      'vue-compile': 10,
      'vue-finalize-compiled': 11,
      'vue-finalize-code': 12,
      'core-load': 13,
      'entry-load': 14,
      'entry-emit-output': 15,
      'entry-template-scan': 16,
      'entry-auto-import': 17,
      'entry-script-setup': 18,
      'entry-vue-signature': 19,
      'entry-sidecar-resolve': 20,
      'entry-json-read': 21,
      'entry-vue-config': 22,
      'entry-prepare': 23,
      'entry-resolve': 24,
      'entry-style-scan': 25,
      'entry-style-read': 26,
      'entry-code-read': 27,
      'entry-chunk-emit': 28,
      'entry-chunk-load': 29,
      'entry-chunk-emit-file': 30,
      'entry-layout': 31,
      'request-globals': 32,
      'weapi-resolve': 33,
      'render-start': 34,
      'generate': 35,
      'generate-shared': 36,
      'generate-rewrite': 37,
      'module-graph': 38,
      'snapshot-resolve': 39,
      'snapshot-build': 40,
      'watch->dirty': 41,
      'build-core': 42,
    }
    const phases = [
      {
        key: 'buildCoreMs',
        label: 'build-core',
      },
      {
        key: 'transformMs',
        label: 'transform',
      },
      {
        key: 'buildStartMs',
        label: 'build-start',
      },
      {
        key: 'pluginResolveMs',
        label: 'plugin-resolve',
      },
      {
        key: 'coreTransformMs',
        label: 'core-transform',
      },
      {
        key: 'wevuTransformMs',
        label: 'wevu-transform',
      },
      {
        key: 'vueTransformMs',
        label: 'vue-transform',
      },
      {
        key: 'vueReadSourceMs',
        label: 'vue-read',
      },
      {
        key: 'vueCompileMs',
        label: 'vue-compile',
      },
      {
        key: 'vueFinalizeCompiledMs',
        label: 'vue-finalize-compiled',
      },
      {
        key: 'vueFinalizeCodeMs',
        label: 'vue-finalize-code',
      },
      {
        key: 'coreLoadMs',
        label: 'core-load',
      },
      {
        key: 'entryLoadMs',
        label: 'entry-load',
      },
      {
        key: 'entryEmitOutputMs',
        label: 'entry-emit-output',
      },
      {
        key: 'entryTemplateScanMs',
        label: 'entry-template-scan',
      },
      {
        key: 'entryAutoImportMs',
        label: 'entry-auto-import',
      },
      {
        key: 'entryScriptSetupMs',
        label: 'entry-script-setup',
      },
      {
        key: 'entryVueSignatureMs',
        label: 'entry-vue-signature',
      },
      {
        key: 'entrySidecarResolveMs',
        label: 'entry-sidecar-resolve',
      },
      {
        key: 'entryJsonReadMs',
        label: 'entry-json-read',
      },
      {
        key: 'entryVueConfigMs',
        label: 'entry-vue-config',
      },
      {
        key: 'entryPrepareMs',
        label: 'entry-prepare',
      },
      {
        key: 'entryResolveMs',
        label: 'entry-resolve',
      },
      {
        key: 'entryStyleScanMs',
        label: 'entry-style-scan',
      },
      {
        key: 'entryStyleReadMs',
        label: 'entry-style-read',
      },
      {
        key: 'entryCodeReadMs',
        label: 'entry-code-read',
      },
      {
        key: 'entryChunkEmitMs',
        label: 'entry-chunk-emit',
      },
      {
        key: 'entryChunkLoadMs',
        label: 'entry-chunk-load',
      },
      {
        key: 'entryChunkEmitFileMs',
        label: 'entry-chunk-emit-file',
      },
      {
        key: 'entryLayoutMs',
        label: 'entry-layout',
      },
      {
        key: 'requestGlobalsMs',
        label: 'request-globals',
      },
      {
        key: 'weapiResolveMs',
        label: 'weapi-resolve',
      },
      {
        key: 'renderStartMs',
        label: 'render-start',
      },
      {
        key: 'generateBundleMs',
        label: 'generate',
      },
      {
        key: 'generateSharedMs',
        label: 'generate-shared',
      },
      {
        key: 'generateRewriteMs',
        label: 'generate-rewrite',
      },
      {
        key: 'generateModuleGraphMs',
        label: 'module-graph',
      },
      {
        key: 'snapshotResolveMs',
        label: 'snapshot-resolve',
      },
      {
        key: 'snapshotBuildMs',
        label: 'snapshot-build',
      },
      {
        key: 'watchToDirtyMs',
        label: 'watch->dirty',
      },
      {
        key: 'emitMs',
        label: 'emit',
      },
      {
        key: 'sharedChunkResolveMs',
        label: 'shared',
      },
      {
        key: 'writeMs',
        label: 'write',
      },
    ] as const

    for (const phase of phases) {
      const currentValue = currentProfile[phase.key]
      if (currentValue === undefined || currentValue < 5) {
        continue
      }
      const previousValues = previousProfiles.flatMap<number>((item) => {
        const value = item[phase.key]
        return value === undefined ? [] : [value]
      })
      if (!previousValues.length) {
        continue
      }
      const averageMs = previousValues.reduce<number>((sum, value) => sum + value, 0) / previousValues.length
      if (averageMs <= 0) {
        continue
      }
      candidates.push({
        label: phase.label,
        currentMs: currentValue,
        averageMs,
        ratio: currentValue / averageMs,
      })
    }

    const bestCandidate = candidates
      .filter(candidate => candidate.currentMs >= 10 && candidate.ratio >= 1.3)
      .sort((left, right) => {
        return right.ratio - left.ratio
          || right.currentMs - left.currentMs
          || phasePriority[left.label] - phasePriority[right.label]
      })[0]

    if (!bestCandidate) {
      return ''
    }

    return `；疑似慢段 ${bestCandidate.label} ${bestCandidate.currentMs.toFixed(2)} ms（近${previousProfiles.length}次均值 ${bestCandidate.averageMs.toFixed(2)} ms）`
  }

  function shouldLogSlowHmrTip() {
    const outputPath = resolveHmrProfileJsonPath()
    if (!outputPath) {
      return false
    }

    const recentProfiles = ctx.runtimeState.build.hmr.recentProfiles
    if (recentProfiles.length < 4) {
      return false
    }
    if (recentProfiles.length - lastHmrSlowTipProfileCount < 3) {
      return false
    }

    const currentProfile = recentProfiles[recentProfiles.length - 1]
    if (!currentProfile) {
      return false
    }

    const previousProfiles = recentProfiles.slice(0, -1)
    const previousAverage = previousProfiles.reduce((sum, item) => sum + item.totalMs, 0) / previousProfiles.length

    if (currentProfile.totalMs < 120) {
      return false
    }
    if (currentProfile.totalMs < previousAverage * 1.5) {
      return false
    }

    lastHmrSlowTipProfileCount = recentProfiles.length
    logger.info(
      `检测到 HMR 重建明显变慢：当前 ${currentProfile.totalMs.toFixed(2)} ms，近${previousProfiles.length}次均值 ${previousAverage.toFixed(2)} ms${formatHmrPhaseRegressionHint(currentProfile, previousProfiles)}；建议运行 weapp-vite analyze --hmr-profile 查看阶段统计。`,
    )
    return true
  }

  async function writeHmrProfileJsonSample(totalMs: number, status: HmrProfileRecordMetadata['status'] = 'complete', reason?: string) {
    const outputPath = resolveHmrProfileJsonPath()
    if (!outputPath) {
      return
    }

    // 发布边界即刻序列化，目录创建和写盘不能重新读取下一轮的可变 profile。
    const sample = createHmrProfileJsonSample(totalMs)
    const payload = JSON.stringify(status === 'complete'
      ? sample
      : {
          ...sample,
          status,
          reason,
          totalMs: undefined,
          buildCoreMs: undefined,
          elapsedMs: Number.isFinite(totalMs) && totalMs >= 0 ? totalMs : undefined,
        })
    const write = profileWriteChain.then(async () => {
      await mkdir(path.dirname(outputPath), { recursive: true })
      await appendFile(outputPath, `${payload}\n`, 'utf8')
    })
    profileWriteChain = write.catch(() => {})
    await write
  }

  function assertRuntimeServices(target: MutableCompilerContext): asserts target is MutableCompilerContext & {
    configService: NonNullable<MutableCompilerContext['configService']>
    watcherService: NonNullable<MutableCompilerContext['watcherService']>
    npmService: NonNullable<MutableCompilerContext['npmService']>
    scanService: NonNullable<MutableCompilerContext['scanService']>
  } {
    if (!target.configService || !target.watcherService || !target.npmService || !target.scanService) {
      throw new Error('构建服务需要先初始化 config、watcher、npm 和 scan 服务。')
    }
  }

  assertRuntimeServices(ctx)

  const { configService, watcherService, npmService, scanService } = ctx

  function attachSidecarWatcherToWatcherClose(options: {
    watcher: RolldownWatcher
    registeredWatcher: RolldownWatcher
    watcherRoot: string
    sidecarRoot: string
    ownedSidecarWatcher: SidecarWatcher
    waitForPendingSnapshotBuilds: () => Promise<unknown>
    markClosed: () => void
    releaseResources?: () => Promise<void>
  }) {
    const { watcher, watcherRoot, sidecarRoot, ownedSidecarWatcher, waitForPendingSnapshotBuilds, markClosed } = options
    const originalClose = watcher.close.bind(watcher)
    let closePromise: Promise<void> | undefined

    watcher.close = () => {
      if (!closePromise) {
        closePromise = (async () => {
          const errors: unknown[] = []
          const release = async (close: () => void | Promise<unknown>) => {
            try {
              await close()
            }
            catch (error) {
              errors.push(error)
            }
          }
          await release(markClosed)
          await release(waitForPendingSnapshotBuilds)
          if (watcherService.sidecarWatcherMap.get(sidecarRoot) === ownedSidecarWatcher) {
            watcherService.sidecarWatcherMap.delete(sidecarRoot)
          }
          await release(async () => await ownedSidecarWatcher.close())
          if (watcherService.rollupWatcherMap.get(watcherRoot) === options.registeredWatcher) {
            watcherService.rollupWatcherMap.delete(watcherRoot)
          }
          await release(originalClose)
          await release(async () => await options.releaseResources?.())
          if (errors.length) {
            throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Development watcher cleanup failed')
          }
        })()
      }
      return closePromise
    }
  }
  const buildState = ctx.runtimeState.build
  const { queue } = buildState
  const requestedConfigRestartBuilds = new Set<BuildTarget>()
  const classicConfigWatchers = new WeakMap<DevWatcherSession, ClassicConfigWatcher>()
  const {
    buildIndependentBundle,
    getIndependentOutput,
    invalidateIndependentOutput,
  } = createIndependentBuilder(configService, buildState, ctx)

  function shouldTouchAppWxss(appShellTopologyChanged = false) {
    if (appShellTopologyChanged) {
      const dirtyReasonSummary = ctx.runtimeState.build.hmr.profile.dirtyReasonSummary ?? []
      if (!dirtyReasonSummary.some(reason => reason.startsWith('app-shell-dependent:'))) {
        const pageCount = [...ctx.runtimeState.build.hmr.entriesMap.values()]
          .filter(entry => entry?.type === 'page')
          .length
        ctx.runtimeState.build.hmr.profile.dirtyReasonSummary = [
          ...dirtyReasonSummary,
          `app-shell-dependent:${pageCount}`,
        ]
      }
    }
    return resolveTouchAppWxssEnabled({
      option: configService.weappViteConfig.hmr?.touchAppWxss,
      platform: configService.platform,
      dirtyReasonSummary: ctx.runtimeState.build.hmr.profile.dirtyReasonSummary,
      managedCompiler: hasManagedCompilerEntries(ctx as any),
    })
  }

  function shouldRestartDevBuild(target: BuildTarget) {
    if (!configService.isDev) {
      return false
    }
    const requested = requestedConfigRestartBuilds.delete(target)
    if (requested) {
      debug?.(`[${target}] config restart requested deps=${JSON.stringify(configService.configFileDependencies)}`)
    }
    return requested
  }

  // 外部消费者只订阅首次返回的 watcher；重启只替换其背后的原生会话与服务器。
  let activeStatefulWatcher: RolldownWatcher | undefined
  let statefulBuildEvents: DevBuildWatcherController | undefined
  let statefulWatcherClosed = false
  const statefulRestartTasks = new Set<Promise<void>>()
  let statefulRestartQueue = Promise.resolve()
  let statefulRestartFailure: { error: unknown } | undefined
  let stopStatefulWatcher: (() => Promise<void>) | undefined
  let releaseClassicRequest: (() => void) | undefined

  async function trackStatefulRestart(restart: () => Promise<void>) {
    // 旧会话关闭期间，DevEngine 可能重复报告同一批不兼容更新。串行执行
    // 这些回调，避免 Rolldown 收到重叠的停止/启动请求；排队回调仍会读取
    // 最新配置，能够恢复上一次重启期间到达的源码更新。
    const task = statefulRestartQueue
      .catch(() => {})
      .then(() => {
        if (statefulRestartFailure) {
          throw statefulRestartFailure.error
        }
        return restart()
      })
    statefulRestartQueue = task
    statefulRestartTasks.add(task)
    try {
      await task
    }
    catch (error) {
      // 任务退出集合后也保留失败；原生 owner 关闭失败不能被稍后的公共 close 假报成功。
      statefulRestartFailure ??= { error }
      throw error
    }
    finally {
      statefulRestartTasks.delete(task)
      if (statefulRestartQueue === task) {
        statefulRestartQueue = Promise.resolve()
      }
    }
  }

  function getStatefulBuildEvents() {
    if (statefulBuildEvents) {
      return statefulBuildEvents
    }
    const buildEvents = createDevBuildWatcher()
    // stateful 编译使用 write:false，由 core.closeBundle 释放样式计划；此处不提前消费公共首轮事件。
    const closeEvents = buildEvents.watcher.close.bind(buildEvents.watcher)
    let stopPromise: Promise<void> | undefined
    stopStatefulWatcher = () => {
      statefulWatcherClosed = true
      releaseClassicRequest?.()
      releaseClassicRequest = undefined
      stopPromise ??= (async () => {
        const activeWatcher = activeStatefulWatcher
        activeStatefulWatcher = undefined
        const failures: unknown[] = []
        try {
          if (activeWatcher) {
            await closeWatcherControllerResources(watcherService, activeWatcher)
          }
        }
        catch (error) {
          failures.push(error)
        }
        try {
          await closeEvents()
        }
        catch (error) {
          failures.push(error)
        }
        if (failures.length) {
          throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Stateful watcher shutdown failed', { cause: failures[0] })
        }
      })()
      return stopPromise
    }
    let closePromise: Promise<void> | undefined
    let unregisterController: (() => void) | undefined
    buildEvents.watcher.close = () => closePromise ??= (async () => {
      const failures: unknown[] = []
      try {
        await clearStatefulHmrSnapshot(ctx)
      }
      catch (error) {
        failures.push(error)
      }
      try {
        await stopStatefulWatcher!()
      }
      catch (error) {
        failures.push(error)
      }
      // 重启期间 active watcher 暂为空，仍须等待快照和新服务器退出，才能允许删除输出目录。
      const restarts = await Promise.allSettled([...statefulRestartTasks])
      for (const result of restarts) {
        if (result.status === 'rejected' && !failures.includes(result.reason)) {
          failures.push(result.reason)
        }
      }
      if (statefulRestartFailure && !failures.includes(statefulRestartFailure.error)) {
        failures.push(statefulRestartFailure.error)
      }
      unregisterController?.()
      if (failures.length) {
        throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Stateful watcher cleanup failed', { cause: failures[0] })
      }
    })()
    bindWatcherServiceController(watcherService, buildEvents.watcher)
    unregisterController = registerWatcherServiceController(watcherService, buildEvents.watcher)
    statefulBuildEvents = buildEvents
    return buildEvents
  }

  async function startDev(target: BuildTarget, restartDev: (target: BuildTarget) => Promise<RolldownWatcher>, classicOwner: DevWatcherSession): Promise<RolldownWatcher> {
    debug?.(`[${target}] dev build watcher start`)
    checkWorkersOptions(target, configService, scanService)
    const configuredHmrRuntime = configService.weappViteConfig.hmr?.runtime
    const compileHotReLoad = configService.projectPrivateConfig.setting?.compileHotReLoad
    const hmrRuntimeSession = getHmrRuntimeSession(ctx)
    devHmrDecision = hmrRuntimeSession.resolve(devHmrDecision ?? resolveHmrRuntimeDecision({
      platform: configService.platform,
      configured: configuredHmrRuntime,
      compileHotReLoad,
    }))
    let publicAssets: PublicAssetOptions | undefined
    const createDevBuildOptions = () => {
      // eslint-disable-next-line ts/no-use-before-define
      const options = applyTargetBuildOverride(configService.merge(
        undefined,
        createSharedBuildConfig(configService, scanService),
        // eslint-disable-next-line ts/no-use-before-define
        resolveTargetBuildOverride(target),
      ), target)
      if (target === 'app' && devHmrDecision?.runtime === 'classic') {
        let skylineFiles: string[] = []
        options.plugins = [
          ...(options.plugins ?? []),
          {
            name: 'weapp-vite:skyline-hmr-compatibility',
            enforce: 'post',
            generateBundle(_options, bundle) {
              skylineFiles = findSkylineRendererFiles(Object.values(bundle))
            },
            writeBundle() {
              if (skylineFiles.length === 0) {
                return
              }
              const detectedFiles = skylineFiles
              skylineFiles = []
              setTimeout(() => {
                void applySkylineHmrFallback({
                  compileHotReLoad,
                  configured: devHmrDecision?.configured,
                  files: detectedFiles,
                })
              }, 0)
            },
          },
        ]
      }
      options.plugins = [...(options.plugins ?? []), {
        name: 'weapp-vite:public-asset-watch-config',
        configResolved(config) {
          publicAssets = { publicDir: config.publicDir, copyPublicDir: config.build.copyPublicDir }
        },
      }]
      return appendHmrMetricsPlugin(options)
    }
    let buildOptions = createDevBuildOptions()
    buildOptions.build = {
      ...(buildOptions.build ?? {}),
      write: true,
    }
    const hmrDecision = devHmrDecision
    if (target === 'app' && hmrDecision.runtime === 'classic') {
      await prepareClassicIdeConfig(ctx)
    }
    if (target === 'app' && hmrDecision.runtime !== 'stateful-experimental') {
      logHmrRuntimeDecision(hmrDecision)
    }
    if (target === 'app' && hmrDecision.runtime === 'stateful-experimental') {
      const nativeBuildEvents = getStatefulBuildEvents()
      const restartStateful = () => trackStatefulRestart(async () => {
        const activeWatcher = activeStatefulWatcher
        activeStatefulWatcher = undefined
        if (hmrRuntimeSession.fallback) {
          prepareStatefulClassicHandoff(ctx)
        }
        if (activeWatcher) {
          await closeWatcherControllerResources(watcherService, activeWatcher)
        }
        if (statefulWatcherClosed) {
          return
        }
        logger.info(hmrRuntimeSession.fallback ? '正在切换到 classic HMR 构建...' : '检测到配置更新，正在重启微信状态保持 HMR 构建...')
        ctx.moduleGraphService.resetSession()
        resetRuntimeStateForFreshBuild(ctx.runtimeState)
        restartCompilerContextInputObservation(ctx as CompilerContext)
        await configService.load(configService.loadOptions)
        await scanService.loadAppEntry()
        scanService.loadSubPackages()
        if (statefulWatcherClosed) {
          return
        }
        await restartDev(target)
        if (!statefulWatcherClosed) {
          if (hmrRuntimeSession.fallback) {
            hmrRuntimeSession.markClassic()
          }
          logger.success('小程序 HMR 构建已完成发布，等待 runtime 确认。')
        }
      })
      nativeBuildEvents.emitEvent({ code: 'START' })
      let profile: StatefulHmrProfileHandoff | undefined
      try {
        // 初始快照会创建插件侧车 watcher；宿主 watcher 与 nativeWatch 桥必须先就绪。
        await prepareStatefulHmrHost(ctx, buildOptions)
        await syncProjectConfigToOutput({
          outDir: configService.outDir,
          projectConfigPath: configService.projectConfigPath,
          enabled: configService.multiPlatform.enabled,
          publication: hmrRuntimeSession.projectConfigOutput,
        })
        const handoff = await takeStatefulHmrSnapshot(ctx)
        profile = handoff?.profile
        const snapshot = handoff?.snapshot
          ?? prepareStatefulHmrSnapshot(await buildStatefulHmrSnapshot(configService.loadOptions, appendHmrMetricsPlugin, ctx))
        let inputFiles = snapshot.inputFiles ?? []
        const initialSnapshot = snapshot.output
        const initialEntryIds = collectStatefulHmrEntryIds(
          snapshot.entryIds ?? [],
        )
        const skylineFiles = findSkylineRendererFiles(initialSnapshot)
        if (skylineFiles.length > 0) {
          throw new HmrRuntimeCapabilityError({ code: 'skyline', message: '微信 Skyline 暂不支持状态保持 HMR。', files: skylineFiles })
        }
        if (devHmrDecision?.runtime === 'classic') {
          ctx.moduleGraphService.resetSession()
          resetRuntimeStateForFreshBuild(ctx.runtimeState)
          await configService.load(configService.loadOptions)
          await scanService.loadAppEntry()
          scanService.loadSubPackages()
          return await restartDev(target)
        }
        logHmrRuntimeDecision(hmrDecision)
        // 快照已使用独立上下文，不再重读当前会话的用户配置。
        ctx.moduleGraphService.resetSession()
        resetRuntimeStateForFreshBuild(ctx.runtimeState)
        await scanService.loadAppEntry()
        scanService.loadSubPackages()
        buildOptions = createDevBuildOptions()
        buildOptions.build = {
          ...(buildOptions.build ?? {}),
          write: true,
        }
        if (statefulWatcherClosed) {
          return nativeBuildEvents.watcher
        }
        const watcher = await runStatefulHmrDev(ctx, buildOptions, restartStateful, {
          entryIds: initialEntryIds,
          delegatedComponentEntryIds: snapshot.delegatedComponentEntryIds,
          initial: snapshot,
          profile,
          rebuild: async (files, sources) => {
            for (const file of files) {
              invalidateFileCache(file)
            }
            const snapshot = prepareStatefulHmrSnapshot(await buildStatefulHmrSnapshot(configService.loadOptions, (options) => {
              const snapshotOptions = appendHmrMetricsPlugin(options)
              snapshotOptions.build = { ...(snapshotOptions.build ?? {}), emptyOutDir: false }
              return snapshotOptions
            }, ctx, sources, files.length && files.every(file => watchedCssExts.has(path.extname(file))) ? undefined : inputFiles))
            inputFiles = snapshot.inputFiles ?? inputFiles
            return snapshot
          },
        }, nativeBuildEvents)
        if (statefulWatcherClosed) {
          await closeWatcherControllerResources(watcherService, watcher)
          return nativeBuildEvents.watcher
        }
        activeStatefulWatcher = watcher
        if (!getStatefulHmrHost(ctx)) {
          releaseClassicRequest?.()
          releaseClassicRequest = hmrRuntimeSession.bindRequest(restartStateful)
        }
        const facade = nativeBuildEvents.watcher
        if (watcherService.rollupWatcherMap.get('/') !== facade) {
          watcherService.setRollupWatcher(facade, '/')
        }
        return facade
      }
      catch (error) {
        await profile?.cancel('failed')
        if (statefulWatcherClosed) {
          throw error
        }
        const fallback = getHmrRuntimeCapabilityFallback(error) ?? (isStatefulHmrRuntimeCompatibilityError(error)
          ? { code: 'runtime-contract' as const, message: error instanceof Error ? error.message : String(error) }
          : undefined)
        if (!fallback) {
          nativeBuildEvents.emitEvent({
            code: 'ERROR',
            error: error instanceof Error ? error : new Error(String(error)),
            result: undefined as never,
          })
          // 失败可能发生在被 close 等待的重启任务内部，停止资源时不能反向等待自身。
          await stopStatefulWatcher!()
          throw error
        }
        if (fallback.code === 'skyline') {
          await applySkylineHmrFallback({ compileHotReLoad, configured: hmrDecision.configured, files: [...fallback.files ?? []] })
        }
        hmrRuntimeSession.requestClassic(fallback)
        devHmrDecision = hmrRuntimeSession.resolve(hmrDecision)
        if (!getStatefulHmrHost(ctx)) {
          await restartStateful()
        }
        // 宿主只能在本次 startDev 退出后关闭旧编译会话，不能从这里等待自身重启。
        return nativeBuildEvents.watcher
      }
      finally {
        await profile?.cancel()
        await disposePreparedStatefulHmrHost(ctx)
      }
    }
    const snapshotBuildOptions: InlineConfig = {
      ...buildOptions,
      build: {
        ...(buildOptions.build ?? {}),
        emptyOutDir: false,
      },
    }
    delete snapshotBuildOptions.build?.watch
    const isOutput = createDevOutputMatcher(configService.cwd, configService.outDir, [], configService, hmrRuntimeSession.projectConfigOutput)
    const privateConfig = resolveIdePrivateConfigPath(configService)
    const privatePath = privateConfig && normalizeFsResolvedId(privateConfig)
    const isDevOutputFile = (id: string) => isOutput(id) || (privatePath === normalizeFsResolvedId(id)
      && !ctx.moduleGraphService.hasModule(id) && !isDevConfigWatchFile(configService, id))
    const buildWatchFilter = createBuildWatchFilter({
      ...configService.inlineConfig.build?.watch,
      preserveSymlinks: configService.inlineConfig.resolve?.preserveSymlinks,
    }, configService.cwd, () => createDevConfigWatchFiles(configService))
    let configWatcher: ClassicConfigWatcher | undefined
    if (target === 'app' && !hasDevModuleGraphHost(ctx)
      && (classicConfigWatchers.has(classicOwner) || configService.configFileDependencies?.length)) {
      configWatcher = classicConfigWatchers.get(classicOwner)
      if (!configWatcher) {
        configWatcher = createClassicConfigWatcher(configService, () => {
          void classicOwner.close().catch(error => logger.error(error))
        }, () => ctx.runtimeState.watcher.nativeWatch)
        classicConfigWatchers.set(classicOwner, configWatcher)
        const configWatcherRoot = `${configService.absoluteSrcRoot}::classic-config-session`
        const ownedConfigWatcher = configWatcher
        const resource = {
          async close() {
            try {
              await ownedConfigWatcher.close()
            }
            finally {
              if (watcherService.sidecarWatcherMap.get(configWatcherRoot) === resource) {
                watcherService.sidecarWatcherMap.delete(configWatcherRoot)
              }
            }
          },
        }
        watcherService.sidecarWatcherMap.set(configWatcherRoot, resource)
        await classicOwner.ownResource(() => resource.close())
      }
    }
    const snapshotWatcherRoot = `${configService.absoluteSrcRoot}::dev-snapshot`
    // 首构写出及其事件回放均须结束，后续批次才能取得共享 profile 和输出的所有权。
    const initialSnapshot = Promise.withResolvers<undefined>()
    let snapshotBuildChain: Promise<'snapshot' | 'closed' | undefined> = target === 'app' ? initialSnapshot.promise : Promise.resolve(undefined)
    let latestSnapshotBuild: Promise<unknown> = snapshotBuildChain
    let watcherEventCompletion = Promise.resolve()
    let settlementEventCompletion = watcherEventCompletion
    let startTime: DOMHighResTimeStamp
    let sourcePublication: ReturnType<typeof beginClassicSourcePublication<HmrOutputGeneration>> | undefined

    const canRecoverStartupFailure = hasDevModuleGraphHost(ctx) && getHmrRuntimeSession(ctx).phase !== 'switching'
    let startupSnapshotsSettled = false
    let startupSnapshotFailure: { error: unknown } | undefined
    let devWatcherClosed = false
    let snapshotConfigRestartRequested = false
    let generationReadyForRestart = false
    let configRestartTask: Promise<void> | undefined
    let releaseConfigNotifications: (() => void) | undefined
    let pendingSnapshotBatch: SnapshotBuildBatch | undefined
    const queuedSnapshotReasons = new Set<SnapshotBuildReason>()
    let failedSnapshotReasons: SnapshotBuildReason[] = []
    let failedEntryTopologyChange = false
    let initialBuildFailed = false
    let skippedInitialConfigPublication = false
    let snapshotBatchTimer: ReturnType<typeof setTimeout> | undefined
    // Web 可能先刷新共享服务，native 快照必须比较自身已成功写出的路由版本。
    let emittedAutoRoutesSignature: string | undefined
    let emittedEntryTopology: ReadonlyMap<string, string> | undefined
    let emittedAppShellSnapshot: AppShellSnapshot | undefined
    let appShellTopologyChanged = false
    const classicBuildEvents = target === 'app' ? createDevBuildWatcher() : undefined
    const publicBuildEvents = target === 'app' ? statefulBuildEvents : undefined
    // 公共 facade 跨降级和配置重载保留；每代 classic controller 独立停止。
    const devBuildWatcher = classicBuildEvents && publicBuildEvents
      ? {
          watcher: classicBuildEvents.watcher,
          emitEvent(event: RolldownWatcherEvent) {
            classicBuildEvents.emitEvent(event)
            publicBuildEvents.emitEvent(event)
          },
        }
      : classicBuildEvents
    function beginClassicBuild() {
      sourcePublication?.finish(false)
      const publication = beginClassicSourcePublication({
        inputOwner: configService,
        sourceOwner: hmrRuntimeSession.sourcePublication,
        outputRoot: path.resolve(configService.outDir),
        outputGenerations: hmrRuntimeSession.outputGenerations,
        profile: () => ctx.runtimeState.build.hmr.profile,
        buildId: `${profileSessionId}:${++profileBuildSequence}`,
        batchId: createHmrProfileEventId,
      })
      sourcePublication = publication
      startTime = publication.startedAt
      devBuildWatcher?.emitEvent({ code: 'START' })
      return publication
    }
    const classicSession = target === 'app' ? classicOwner : undefined
    const initialBuildInputs = target === 'app' ? getInitialBuildInputObservation(configService) : undefined
    const initialModuleGraphOwner = ctx.moduleGraphService
    initialBuildInputs?.begin()

    function markSnapshotEntriesFullDirty(additionalDirtyReasons: readonly string[] = []) {
      const dirtyReasonSummary = [`snapshot-full:${ctx.runtimeState.build.hmr.resolvedEntryMap.size}`]
      dirtyReasonSummary.push(...additionalDirtyReasons)
      for (const entryId of ctx.runtimeState.build.hmr.resolvedEntryMap.keys()) {
        ctx.runtimeState.build.hmr.dirtyEntrySet.add(entryId)
        ctx.runtimeState.build.hmr.dirtyEntryReasons.set(entryId, 'direct')
        ctx.runtimeState.build.hmr.loadedEntrySet.delete(entryId)
        if (entryId.endsWith('.vue')) {
          ctx.runtimeState.build.hmr.dirtyVueEntryIds.add(entryId)
        }
      }
      ctx.runtimeState.build.hmr.profile = {
        ...ctx.runtimeState.build.hmr.profile,
        dirtyCount: ctx.runtimeState.build.hmr.dirtyEntrySet.size,
        dirtyReasonSummary,
      }
    }

    function markSnapshotEntryDirty(
      entryId: string,
      reason?: SnapshotBuildReason,
      dirtyReason: 'direct' | 'dependency' | 'metadata' = 'metadata',
    ) {
      ctx.runtimeState.build.hmr.dirtyEntrySet.add(entryId)
      ctx.runtimeState.build.hmr.dirtyEntryReasons.set(entryId, dirtyReason)
      ctx.runtimeState.build.hmr.loadedEntrySet.delete(entryId)
      if (entryId.endsWith('.vue') && dirtyReason !== 'dependency') {
        ctx.runtimeState.build.hmr.dirtyVueEntryIds.add(entryId)
      }
      ctx.runtimeState.build.hmr.profile = {
        ...ctx.runtimeState.build.hmr.profile,
        dirtyCount: ctx.runtimeState.build.hmr.dirtyEntrySet.size,
        dirtyReasonSummary: reason?.file
          ? [resolveSnapshotSidecarDirtySummary(reason.file)]
          : ['sidecar-direct:1'],
      }
    }

    function resolveSnapshotDirtyReason(reason?: SnapshotBuildReason) {
      if (!reason?.file) {
        return 'direct' as const
      }
      if (isLayoutSourcePath(configService.relativeAbsoluteSrcRoot(reason.file))) {
        return 'dependency' as const
      }
      return isSidecarFile(reason.file, configService.platform) ? 'metadata' as const : 'direct' as const
    }

    function resolveSnapshotBatchReason(batch: SnapshotBuildBatch) {
      const [firstReason] = batch.reasons
      if (!firstReason) {
        return undefined
      }
      if (batch.reasons.length === 1) {
        return firstReason
      }
      const isSameReason = batch.reasons.every((reason) => {
        return reason.event === firstReason.event && reason.file === firstReason.file
      })
      return isSameReason ? firstReason : undefined
    }

    const runSnapshotBuild = (
      reason?: SnapshotBuildReason,
      batchReasons: SnapshotBuildReason[] = reason ? [reason] : [],
      eventStartedAt = reason ? performance.now() : 0,
    ) => {
      if (devWatcherClosed || snapshotConfigRestartRequested) {
        return snapshotBuildChain
      }
      const queuedAt = performance.now()
      const currentSnapshotBuild = snapshotBuildChain.then(async () => {
        for (const queued of batchReasons) {
          queuedSnapshotReasons.delete(queued)
        }
        if (devWatcherClosed || snapshotConfigRestartRequested) {
          return
        }
        if (emittedEntryTopology && !failedSnapshotReasons.length && batchReasons.some(item => item.routeDirectory)
          && ctx.autoRoutesService?.getSignature() === emittedAutoRoutesSignature) {
          // 排队期间，同目录的文件批次可能已发布了这次拓扑。目录通知不代表额外的源文件变更。
          batchReasons = batchReasons.filter(batchReason => !batchReason.routeDirectory)
          if (!batchReasons.length) {
            return
          }
          reason = resolveSnapshotBatchReason({ reasons: batchReasons, startedAt: eventStartedAt })
        }
        if (failedSnapshotReasons.length) {
          batchReasons = [...failedSnapshotReasons, ...batchReasons]
          failedSnapshotReasons = []
          // 上次写入可能未完成，重放时不能依赖已生成阶段的输出去重缓存。
          resetEmittedOutputCaches(ctx.runtimeState)
        }
        const receivedReasons = batchReasons
        batchReasons = batchReasons.filter((batchReason) => {
          if (!batchReason.verifyInitialModuleOwner || !batchReason.file) {
            return true
          }
          // 首构结束后依赖归属才完整；只重新认领提前到达的模块通知，保留其他 watcher 的明确所有权。
          batchReason.verifyInitialModuleOwner = false
          if (isWxmlDependency(ctx, batchReason.file)) {
            batchReason.independentRoots = [...scanService.independentSubPackageMap.keys()]
            return true
          }
          return ctx.moduleGraphService.hasModule(batchReason.file)
            || ownsCompilerContentSource(configService, batchReason.file)
            || initialBuildFailed
        })
        if (batchReasons.some(item => item.verifyInitialSidecarCreation)) {
          const deletedSources = new Set(batchReasons.filter(item => item.event === 'delete' && item.file)
            .flatMap(item => [normalizeFsResolvedId(item.file!), compilerSourceId(item.file!)]))
          for (const batchReason of batchReasons) {
            if (batchReason.verifyInitialSidecarCreation && batchReason.file) {
              const file = batchReason.file
              if ([normalizeFsResolvedId(file), compilerSourceId(file), batchReason.initialSidecarSource].some(source => source !== undefined && deletedSources.has(source))) {
                batchReason.verifyInitialSidecarCreation = undefined
              }
            }
          }
        }
        batchReasons = await initialBuildInputs?.filter(batchReasons) ?? batchReasons
        if (devWatcherClosed || snapshotConfigRestartRequested || (receivedReasons.length && !batchReasons.length)) {
          return
        }
        if (batchReasons.length !== receivedReasons.length) {
          reason = resolveSnapshotBatchReason({ reasons: batchReasons, startedAt: eventStartedAt })
        }
        // 后续文件事件只能入队；当前串行批次才可撤销缓存及扫描结果，避免夺走上一代待发布的子产物。
        if (batchReasons.some(batchReason => batchReason.independentMetadata)) {
          scanService.markDirty()
        }
        const independentRoots = new Set(batchReasons.flatMap(batchReason => batchReason.independentRoots ?? []))
        for (const root of independentRoots) {
          invalidateIndependentOutput(root)
          scanService.markIndependentDirty(root)
        }
        // 当前串行构建独占 graph pending；后续事件继续留在本地批次队列。
        for (const batchReason of batchReasons) {
          if (batchReason.file) {
            ctx.moduleGraphService.recordChangedFile(batchReason.file, batchReason.event ?? 'update')
            if (batchReason.event === 'delete' && !await fs.pathExists(batchReason.file)) {
              ctx.moduleGraphService.removeEntryDependencies(batchReason.file)
            }
          }
        }
        const sourceEvents = batchReasons.flatMap(item => item.sourceEvent ? [item.sourceEvent] : [])
        ctx.runtimeState.build.hmr.profile = {
          ...ctx.runtimeState.build.hmr.profile,
          batchId: createHmrProfileEventId(),
          sourceEvents,
          eventId: sourceEvents.length === 1 ? sourceEvents[0]?.eventId : undefined,
          event: reason?.event,
          file: reason?.file,
          batchWaitMs: sourceEvents.length ? queuedAt - eventStartedAt : undefined,
          queueWaitMs: performance.now() - queuedAt,
          watchToDirtyMs: sourceEvents.length ? performance.now() - eventStartedAt : undefined,
        }
        const snapshotResolveStartedAt = performance.now()
        const graphAffectedEntries = new Set<string>()
        const graphAffectedEntriesByFile = new Map<string, Set<string>>()
        const scriptAffectedVueEntries = new Set<string>()
        for (const batchReason of batchReasons) {
          if (!batchReason.file) {
            continue
          }
          const affectedForFile = ctx.moduleGraphService.collectAffectedEntries(batchReason.file)
          graphAffectedEntriesByFile.set(normalizeFsResolvedId(batchReason.file), affectedForFile)
          for (const entryId of affectedForFile) {
            graphAffectedEntries.add(entryId)
          }
          if (resolveSnapshotDirtyReason(batchReason) === 'metadata') {
            // 外部模板也会生成事件脚本，必须按编译依赖边同时失效 Vue 入口。
            for (const entryId of ctx.moduleGraphService.collectAffectedEntries(batchReason.file, 'script')) {
              if (entryId.endsWith('.vue')) {
                scriptAffectedVueEntries.add(entryId)
                graphAffectedEntries.add(entryId)
              }
            }
          }
        }
        debug?.(`[module-graph-provider] affected=${graphAffectedEntries.size} files=${batchReasons.length}`)
        recordHmrProfileDuration(ctx.runtimeState.build.hmr.profile, 'snapshotResolveMs', performance.now() - snapshotResolveStartedAt)
        const snapshotBuildStartedAt = performance.now()
        // 占位符按所有入口消费者命名；局部快照无法判断资源是否应该迁回分包。
        let requiresFullRescan = (target === 'app' && configService.platform === 'weapp'
          && mayUseSubpackageAssetNames(snapshotBuildOptions.build)) || batchReasons.some(batchReason =>
          batchReason.forceFullRescan
          || batchReason.event === 'create'
          || batchReason.event === 'delete',
        )
        const { routeSignature, routeTopologyChanged, routeDependentEntries, entryTopologyChanged } = await refreshSnapshotSources(
          ctx,
          batchReasons.filter((batchReason): batchReason is SnapshotBuildReason & { file: string } => Boolean(batchReason.file)),
          emittedAutoRoutesSignature,
          emittedEntryTopology,
        )
        // 路由增删必须重建入口元数据所有权，否则旧页面 JSON 会在完整输出中再次发射。
        let fullEntryScan = routeTopologyChanged || entryTopologyChanged || failedEntryTopologyChange
        requiresFullRescan ||= fullEntryScan
        if (fullEntryScan) {
          scanService.markDirty()
        }
        for (const entryId of graphAffectedEntries) {
          routeDependentEntries.delete(entryId)
        }
        for (const entryId of routeDependentEntries) {
          graphAffectedEntries.add(entryId)
        }
        const appShellInput = emittedAppShellSnapshot?.appId ?? scanService.appEntry?.path
        const snapshotAppShell = appShellInput && isAppVueFile(appShellInput) && !configService.weappLibConfig?.enabled
          ? appShellInput
          : undefined
        let appShellDependentEntries = new Set<string>()
        const appShellChange = snapshotAppShell
          ? await resolveAppShellSnapshotChange(ctx, emittedAppShellSnapshot, true)
          : undefined
        if (appShellChange) {
          // 在固定输入 wrapper 之前确认壳拓扑，避免本轮直接构建先更新
          // emittedAppShellSnapshot 后把结构变化错误地降级成增量发布。
          requiresFullRescan = true
          fullEntryScan = true
          appShellTopologyChanged = true
          scanService.markDirty()
          appShellDependentEntries = appShellChange.pageIds
          for (const entryId of [appShellChange.appId, ...appShellChange.pageIds]) {
            graphAffectedEntries.add(entryId)
          }
        }
        const compilerContentChanges = requiresFullRescan
          ? []
          : batchReasons.flatMap(item => item.file && isCompilerContentSource(item.file, configService) ? [{ file: item.file, event: item.event ?? 'update' as const }] : [])
        const compilerContentOwner = compilerContentChanges.length ? await resolveCompilerContentOwner(ctx as CompilerContext) : undefined
        const compilerContentInputs = compilerContentOwner?.styles.length
          ? [...compilerContentChanges.map(item => item.file), ...compilerContentOwner.styles.map(style => style.path)]
          : []
        const styleUpdatePlan = createHmrStyleUpdatePlan(batchReasons.flatMap(item => item.file ? [item.file] : []), { full: requiresFullRescan })
        return await withVueStyleDependencySnapshot(
          { runtimeState: ctx.runtimeState, moduleGraphService: ctx.moduleGraphService, configService },
          graphAffectedEntries,
          batchReasons.flatMap(item => item.file ? [item.file] : []),
          async snapshot => withHmrStyleUpdatePlan(configService, styleUpdatePlan, async () => {
            if (snapshot?.forceFullRescan) {
              requiresFullRescan = true
              fullEntryScan = true
              scanService.markDirty()
            }
            mergeHmrStyleUpdatePlan(configService, { full: requiresFullRescan })
            const scriptChanges = new Set(scriptAffectedVueEntries)
            for (const batchReason of requiresFullRescan ? [] : batchReasons) {
              if (!batchReason.file) {
                continue
              }
              for (const entryId of await collectVueStyleScriptChanges(ctx, batchReason.file, configService)) {
                scriptChanges.add(entryId)
                graphAffectedEntries.add(entryId)
              }
            }
            const compilerOnlyEntries = new Set<string>()
            const compilerContentReasons = new Map<string, Set<string>>()
            const inspectors = new Map<string, ReturnType<typeof createVueEntryUpdateInspector>>()
            for (const batchReason of requiresFullRescan ? [] : batchReasons) {
              if (!batchReason.file) {
                continue
              }
              const file = normalizeFsResolvedId(batchReason.file)
              if (watchedCssExts.has(path.extname(file))) {
                mergeHmrStyleUpdatePlan(configService, { cssImporterOwners: graphAffectedEntriesByFile.get(file) })
              }
              if (file.endsWith('.vue')) {
                const inspector = createVueEntryUpdateInspector({ ctx: ctx as CompilerContext }, file, { readFile: file => readCompilerInput(configService, file) })
                inspectors.set(file, inspector)
                if ((await inspector.getChangedBlocks())?.includes('style')) {
                  mergeHmrStyleUpdatePlan(configService, { styleFiles: [file] })
                }
              }
            }
            for (const change of requiresFullRescan || !compilerContentInputs.length ? [] : compilerContentChanges) {
              const update = await resolveCompilerContentUpdate(ctx as CompilerContext, normalizeFsResolvedId(change.file), change.event, {
                owner: compilerContentOwner ?? null,
                inspector: inspectors.get(normalizeFsResolvedId(change.file)),
                readFile: file => readCompilerInput(configService, file),
              })
              if (!update) {
                continue
              }
              mergeHmrStyleUpdatePlan(configService, { compilerContentOwners: [[update.appEntryId, update.reason]] })
            }
            if (devWatcherClosed || snapshotConfigRestartRequested) {
              return
            }
            // 失败的上一代可能已推进源码签名，重放仍须保留尚未交付的编译器 owner。
            for (const [appEntryId, contentReason] of getHmrStyleUpdatePlan(configService)?.compilerContentOwners ?? []) {
              if (!graphAffectedEntries.has(appEntryId)) {
                compilerOnlyEntries.add(appEntryId)
                graphAffectedEntries.add(appEntryId)
              }
              const owners = compilerContentReasons.get(contentReason) ?? new Set<string>()
              owners.add(appEntryId)
              compilerContentReasons.set(contentReason, owners)
            }
            if (compilerContentReasons.size) {
              invalidateSharedStyleCache()
            }
            // 独立包失效也需要主 bundler 发布，但不因此重新编译未受影响的主包入口。
            const hasIndependentOutput = batchReasons.some(batchReason => batchReason.independentOutput)
            if (!requiresFullRescan && (graphAffectedEntries.size || hasIndependentOutput)) {
              const dirtyReasons = batchReasons.map(resolveSnapshotDirtyReason)
              const dirtyReason = dirtyReasons.includes('direct')
                ? 'direct'
                : dirtyReasons.includes('dependency') ? 'dependency' : 'metadata'
              for (const entryId of graphAffectedEntries) {
                if (ctx.runtimeState.build.hmr.resolvedEntryMap.has(entryId) || compilerOnlyEntries.has(entryId)) {
                  const isStructuralDependency = routeDependentEntries.has(entryId) || appShellDependentEntries.has(entryId)
                  markSnapshotEntryDirty(entryId, reason, scriptChanges.has(entryId) ? 'direct' : isStructuralDependency ? 'dependency' : compilerOnlyEntries.has(entryId) ? 'metadata' : dirtyReason)
                }
              }
              const summaryCounts = new Map<string, number>()
              for (const batchReason of batchReasons) {
                if (!batchReason.file) {
                  continue
                }
                const summary = resolveSnapshotSidecarDirtySummary(
                  batchReason.file,
                  graphAffectedEntriesByFile.get(normalizeFsResolvedId(batchReason.file)),
                ).replace(/:\d+$/, '')
                summaryCounts.set(summary, (summaryCounts.get(summary) ?? 0) + 1)
              }
              if (scriptChanges.size) {
                summaryCounts.set('entry-mixed-asset', scriptChanges.size)
              }
              if (appShellDependentEntries.size) {
                summaryCounts.set('app-shell-dependent', appShellDependentEntries.size)
              }
              for (const [contentReason, owners] of compilerContentReasons) {
                summaryCounts.set(contentReason, owners.size)
              }
              ctx.runtimeState.build.hmr.profile.dirtyReasonSummary = Array.from(
                summaryCounts,
                ([summary, count]) => `${summary}:${count}`,
              )
              let endEventEmitted = false
              try {
                const publication = beginClassicBuild()
                await publication.run(async () => await build(createSnapshotBuildConfig(snapshotBuildOptions)))
                emittedAutoRoutesSignature = routeSignature
                if (appShellInput && graphAffectedEntries.has(normalizeFsResolvedId(appShellInput))) {
                  appShellTopologyChanged ||= fullEntryScan
                  const currentAppShellTemplate = ctx.runtimeState.build.hmr.vueEntryHasTemplate.get(normalizeFsResolvedId(appShellInput))
                  appShellTopologyChanged ||= emittedAppShellSnapshot !== undefined
                    && currentAppShellTemplate !== undefined
                    && currentAppShellTemplate !== emittedAppShellSnapshot.hasTemplate
                  emittedAppShellSnapshot = await captureAppShellSnapshot(ctx, emittedAppShellSnapshot?.appId)
                }
                recordHmrProfileDuration(ctx.runtimeState.build.hmr.profile, 'snapshotBuildMs', performance.now() - snapshotBuildStartedAt)
                devBuildWatcher?.emitEvent({ code: 'END' })
                endEventEmitted = true
                await watcherEventCompletion
              }
              catch (error) {
                // END 的收尾失败已保留本批来源并写入 failed，不能再发出无来源的重复样本。
                if (!endEventEmitted) {
                  devBuildWatcher?.emitEvent({
                    code: 'ERROR',
                    error: error instanceof Error ? error : new Error(String(error)),
                    result: undefined as never,
                  })
                }
                throw error
              }
              return 'snapshot'
            }
            if (!requiresFullRescan && batchReasons.length && batchReasons.every(batchReason => batchReason.event === 'update')) {
              // 未触发构建的批次也要结束观测所有权；不能污染下一轮或混入成功耗时。
              const recorded = writeHmrProfileJsonSample(performance.now() - queuedAt, 'incomplete', 'no-affected-entries')
              resetHmrProfile()
              await recorded
              return
            }
            markSnapshotEntriesFullDirty(
              appShellDependentEntries.size ? [`app-shell-dependent:${appShellDependentEntries.size}`] : [],
            )
            // 完整 snapshot 重发全部资源；旧产物由成功 write 后的发布清单裁剪。
            resetEmittedOutputCaches(ctx.runtimeState)
            const hmr = ctx.runtimeState.build.hmr
            const previousFullSnapshotOutput = hmr.fullSnapshotOutput
            hmr.fullSnapshotOutput = true
            hmr.forceFullSharedChunkRefresh = true
            hmr.fullEntryScan = fullEntryScan
            let endEventEmitted = false
            try {
              const publication = beginClassicBuild()
              await publication.run(async () => await build(createSnapshotBuildConfig({
                ...snapshotBuildOptions,
                build: {
                  ...(snapshotBuildOptions.build ?? {}),
                  emptyOutDir: shouldCleanOutputs(configService, 'rebuild'),
                },
              })))
              emittedAutoRoutesSignature = routeSignature
              appShellTopologyChanged ||= Boolean(appShellInput && fullEntryScan)
              const currentAppShellTemplate = emittedAppShellSnapshot?.appId
                ? ctx.runtimeState.build.hmr.vueEntryHasTemplate.get(normalizeFsResolvedId(emittedAppShellSnapshot.appId))
                : undefined
              appShellTopologyChanged ||= emittedAppShellSnapshot !== undefined
                && currentAppShellTemplate !== undefined
                && currentAppShellTemplate !== emittedAppShellSnapshot.hasTemplate
              emittedAppShellSnapshot = await captureAppShellSnapshot(ctx, emittedAppShellSnapshot?.appId)
              recordHmrProfileDuration(ctx.runtimeState.build.hmr.profile, 'snapshotBuildMs', performance.now() - snapshotBuildStartedAt)
              failedEntryTopologyChange = false
              if (fullEntryScan) {
                emittedEntryTopology = captureEntryTopology(ctx)
              }
              devBuildWatcher?.emitEvent({ code: 'END' })
              endEventEmitted = true
              await watcherEventCompletion
              return 'snapshot'
            }
            catch (error) {
              failedEntryTopologyChange ||= fullEntryScan
              if (!endEventEmitted) {
                devBuildWatcher?.emitEvent({
                  code: 'ERROR',
                  error: error instanceof Error ? error : new Error(String(error)),
                  result: undefined as never,
                })
              }
              throw error
            }
            finally {
              hmr.fullSnapshotOutput = previousFullSnapshotOutput
              hmr.forceFullSharedChunkRefresh = false
              hmr.fullEntryScan = false
            }
          }),
          (changes) => {
            for (const change of changes) {
              const queued = [...queuedSnapshotReasons].filter(reason => reason.file
                && compilerSourceId(reason.file) === compilerSourceId(change.file))
              if (queued.length) {
                for (const reason of queued) {
                  reason.event = change.event
                }
                continue
              }
              // 漂移交回下一代重新分析；保留既有结构性全量原因，不能把纯脚本保存升级为全量发布。
              // eslint-disable-next-line ts/no-use-before-define -- 漂移回调执行时批次调度函数已完成初始化。
              scheduleSnapshotBuild({ ...change, bypassBuildWatchFilter: true }, performance.now())
            }
          },
          snapshotAppShell || compilerContentInputs.length
            ? {
                entries: [
                  ...(snapshotAppShell ? [snapshotAppShell] : []),
                  ...compilerContentInputs.filter(file => file.endsWith('.vue')),
                ],
                inputs: compilerContentInputs,
                async resolveAffectedEntries() {
                  if (!snapshotAppShell) {
                    return []
                  }
                  const change = await resolveAppShellSnapshotChange(ctx, emittedAppShellSnapshot)
                  if (!change) {
                    return []
                  }
                  // 应用壳有无会改变合成组件与页面注册拓扑，必须完整发布后统一退休旧产物。
                  requiresFullRescan = true
                  fullEntryScan = true
                  appShellTopologyChanged = true
                  scanService.markDirty()
                  appShellDependentEntries = change.pageIds
                  const affected = [change.appId, ...change.pageIds]
                  for (const entryId of affected) {
                    graphAffectedEntries.add(entryId)
                  }
                  return affected
                },
              }
            : undefined,
        )
      })
      snapshotBuildChain = currentSnapshotBuild.catch((error) => {
        failedSnapshotReasons.push(...batchReasons)
        // 恢复链必须继续可用，但首构 readiness 不能丢失排队发布的原始失败。
        if (!startupSnapshotsSettled) {
          startupSnapshotFailure ??= { error }
        }
        return undefined
      })
      // 恢复链只服务下一次调度；观察方仍须取得本次发布的原始成功或失败。
      latestSnapshotBuild = currentSnapshotBuild
      // 只有实际成功发布才能恢复旧失败；无产物变化的批次仍继承上一代结果。
      const previousCompletion = settlementEventCompletion
      settlementEventCompletion = currentSnapshotBuild.then(result => result === 'snapshot' ? undefined : previousCompletion)
      void settlementEventCompletion.catch(() => {})
      return currentSnapshotBuild
    }

    function flushPendingSnapshotBuild() {
      if (snapshotBatchTimer) {
        clearTimeout(snapshotBatchTimer)
        snapshotBatchTimer = undefined
      }
      const batch = pendingSnapshotBatch
      pendingSnapshotBatch = undefined
      if (!batch || devWatcherClosed || snapshotConfigRestartRequested) {
        return
      }
      const batchReason = resolveSnapshotBatchReason(batch)
      void runSnapshotBuild(batchReason, batch.reasons, batch.startedAt).catch((error) => {
        resetHmrProfile()
        logger.error(error)
      })
    }

    function scheduleSnapshotBuild(reason: SnapshotBuildReason, startedAt: number) {
      if (devWatcherClosed || snapshotConfigRestartRequested || (reason.file && !reason.bypassBuildWatchFilter && !buildWatchFilter.accepts(reason.file))) {
        return
      }
      reason.sourceEvent ??= { eventId: createHmrProfileEventId(), event: reason.event, file: reason.file, receivedAtMs: startedAt }
      queuedSnapshotReasons.add(reason)
      if (pendingSnapshotBatch) {
        pendingSnapshotBatch.reasons.push(reason)
        pendingSnapshotBatch.startedAt = Math.min(pendingSnapshotBatch.startedAt, startedAt)
      }
      else {
        pendingSnapshotBatch = {
          reasons: [reason],
          startedAt,
        }
      }
      if (snapshotBatchTimer) {
        return
      }
      snapshotBatchTimer = setTimeout(flushPendingSnapshotBuild, SNAPSHOT_BUILD_BATCH_DELAY_MS)
    }

    function onModuleGraphChange({ event, file: id, sourceEvent }: DevModuleGraphChange, receivedAtMs = sourceEvent?.receivedAtMs ?? performance.now(), initialRoute?: InitialBuildRouteEvidence) {
      if (isDevOutputFile(id)) {
        return
      }
      const hasModule = ctx.moduleGraphService.hasModule(id)
      debug?.(`[module-graph-provider] event=${event} change=${configService.relativeAbsoluteSrcRoot(id)} module=${hasModule}`)
      if (!emittedEntryTopology) {
        // 首构尚未登记依赖图；已接收的保存仍须在首次写出后进入同一串行快照队列。
        scheduleSnapshotBuild({
          event,
          file: id,
          bypassBuildWatchFilter: true,
          sourceEvent,
          forceFullRescan: true,
          verifyInitialInput: true,
          verifyInitialModuleOwner: !initialRoute,
          initialRoute,
          independentRoots: isWxmlDependency(ctx, id) ? [...scanService.independentSubPackageMap.keys()] : undefined,
        }, receivedAtMs)
        return
      }
      if (isWxmlDependency(ctx, id)) {
        scheduleSnapshotBuild({
          event,
          file: id,
          bypassBuildWatchFilter: true,
          sourceEvent,
          forceFullRescan: true,
          independentRoots: [...scanService.independentSubPackageMap.keys()],
        }, receivedAtMs)
        return
      }
      if (!hasModule && !ownsCompilerContentSource(configService, id) && !initialBuildFailed) {
        return
      }
      scheduleSnapshotBuild({ event, file: id, sourceEvent, bypassBuildWatchFilter: true, verifyInitialInput: true, initialRoute }, receivedAtMs)
    }

    const settlement = target === 'app'
      ? bindClassicSettlement(ctx, {
          flush: flushPendingSnapshotBuild,
          read: () => ({ build: latestSnapshotBuild, completion: settlementEventCompletion, profile: profileWriteChain, pending: Boolean(pendingSnapshotBatch) }),
          isActive: () => !devWatcherClosed && !snapshotConfigRestartRequested,
        })
      : undefined
    const releaseWatcherResources = devBuildWatcher ? retainWatcherService(watcherService) : undefined
    let moduleGraphProvider: DevModuleGraphProvider | undefined
    let releaseAutoRoutesTopology: (() => void) | undefined
    let assetWatcher: ReturnType<typeof watchAssetSources> | undefined
    let assetChangeSink: ((change: DevModuleGraphChange) => boolean) | undefined
    let nativeWatchBridge: ReturnType<typeof createNativeWatchBridge>['bridge'] | undefined
    let nativeWatchDispatch: ReturnType<typeof createNativeWatchBridge>['dispatch'] | undefined
    const snapshotWatchPatterns = createSnapshotSidecarWatchPatterns(configService, buildWatchFilter, !configWatcher)
    const snapshotSidecarIgnored = createSnapshotSidecarIgnoredMatcher(ctx, buildWatchFilter)
    let snapshotSidecarReady = false

    function clearPendingSnapshotBuilds() {
      if (snapshotBatchTimer) {
        clearTimeout(snapshotBatchTimer)
        snapshotBatchTimer = undefined
      }
      pendingSnapshotBatch = undefined
      queuedSnapshotReasons.clear()
    }

    function markSnapshotClosed() {
      devWatcherClosed = true
      settlement?.retire()
      sourcePublication?.finish(false)
      initialSnapshot.resolve(undefined)
      releaseAutoRoutesTopology?.()
      releaseConfigNotifications?.()
      clearPendingSnapshotBuilds()
      // 新代重建 watcher 时会重新登记；旧 bridge 只属于本代。
      if (nativeWatchBridge && ctx.runtimeState.watcher.nativeWatch === nativeWatchBridge) {
        ctx.runtimeState.watcher.nativeWatch = undefined
      }
      nativeWatchBridge = undefined
      nativeWatchDispatch = undefined
    }

    function requestSnapshotConfigRestart() {
      if (devWatcherClosed) {
        return
      }
      snapshotConfigRestartRequested = true
      settlement?.retire()
      // 待执行的旧配置批次没有发布所有权；新代完整扫描会读取其中所有最新源码。
      clearPendingSnapshotBuilds()
      if (generationReadyForRestart && !configRestartTask) {
        // eslint-disable-next-line ts/no-use-before-define -- 订阅前已完成本代控制器及错误处理初始化。
        const completion = restartConfigGeneration(true).catch(error => failConfigRestart(error))
        void completion.catch(() => {})
      }
    }
    releaseConfigNotifications = configWatcher?.subscribe(requestSnapshotConfigRestart)

    function ownsSnapshotPhysicalSidecar(file: string) {
      const id = normalizeFsResolvedId(file)
      if (!snapshotSidecarReady || !isSidecarFile(id, configService.platform) || isDevOutputFile(id) || snapshotSidecarIgnored?.(id)
        || isWxmlDependency(ctx, id) || ownsWorkerSource(ctx, id)
        || (configService.configFileDependencies ?? []).some(dependency => normalizeFsResolvedId(dependency) === id)) {
        return false
      }
      const relative = configService.relativeAbsoluteSrcRoot(id)
      if ([...ctx.runtimeState.build.independent.watchFiles].some(([, files]) => files.has(id))
        || [...scanService.independentSubPackageMap?.keys?.() ?? []].some(root => relative === root || relative.startsWith(`${root}/`))) {
        return false
      }
      return snapshotWatchPatterns.some(root => isPathInside(root, id))
    }

    function ownsSnapshotSidecarUpdate(file: string) {
      return ctx.moduleGraphService.hasModule(file) || ownsCompilerContentSource(configService, file)
        // 首构写盘早于依赖图预热；物理 owner 先接收保存，发布后再核验实际归属。
        || (!emittedEntryTopology && ownsSnapshotPhysicalSidecar(file))
    }

    function createSnapshotSidecarScope() {
      // 宿主 provider 具备原生 watch 能力时由 Vite watcher 接管；缺少能力的兼容宿主保留私有 watcher。
      const native = Boolean(moduleGraphProvider?.createInputRegistration && moduleGraphProvider.addWatchTargets)
      const snapshotWatcher = native
        ? undefined
        : createFileWatcher(configService, snapshotWatchPatterns, {
            persistent: true,
            ignoreInitial: true,
            ignored: snapshotSidecarIgnored,
          })
      const reportWatchError = (error: unknown) => {
        if (!devWatcherClosed) {
          logger.error(error)
          devBuildWatcher?.emitEvent({ code: 'ERROR', error: error instanceof Error ? error : new Error(String(error)), result: undefined as never })
        }
      }
      let watcherPhase: 'pending' | 'ready' | 'closed' | 'failed' = 'pending'
      const pendingWatchErrors = new Set<unknown>()
      if (snapshotWatcher) {
        void snapshotWatcher.ready.then((state) => {
          if (watcherPhase !== 'closed') {
            watcherPhase = state
            if (state === 'ready') {
              for (const error of pendingWatchErrors) {
                reportWatchError(error)
              }
            }
          }
          pendingWatchErrors.clear()
        }, () => {
          if (watcherPhase !== 'closed') {
            watcherPhase = 'failed'
          }
          pendingWatchErrors.clear()
        })
        snapshotWatcher.onError((error) => {
          // ready 已发生而 Promise reaction 尚未执行时先保留通知；失败初扫仍只归启动 owner。
          if (watcherPhase === 'pending') {
            pendingWatchErrors.add(error)
          }
          else if (watcherPhase === 'ready') {
            reportWatchError(error)
          }
        })
      }
      const addTargets = (files: string[]) => {
        if (snapshotWatcher) {
          void snapshotWatcher.add(files).catch(reportWatchError)
          return
        }
        moduleGraphProvider?.addWatchTargets?.(files)
      }
      const unobserveWorkers = observeWorkerSources(ctx, addTargets)
      const independentWatch = ctx.runtimeState.build.independent
      const observeIndependent = (files: string[]) => {
        addTargets(files)
      }
      independentWatch.watchListeners.add(observeIndependent)
      for (const files of independentWatch.watchFiles.values()) {
        addTargets([...files])
      }
      const onSnapshotChange = (
        { event, file: id }: { event: 'create' | 'update' | 'delete', file: string },
        context?: { moduleGraphOwned?: boolean },
      ) => {
        if (!id) {
          return
        }
        if (isDevOutputFile(id)) {
          return
        }
        const normalizedId = normalizeFsResolvedId(id)
        // 配置监听跨 generation 保持连续，普通 sidecar watcher 不再交付同一配置保存。
        if (configWatcher && (configService.configFileDependencies ?? []).some(dependency => normalizeFsResolvedId(dependency) === normalizedId)) {
          return
        }
        if (isWxmlDependency(ctx, normalizedId)) {
          return
        }
        const workerSource = ownsWorkerSource(ctx, normalizedId)
        if (workerSource) {
          scheduleSnapshotBuild({ event: event === 'delete' ? 'delete' : 'update', file: id, forceFullRescan: true }, performance.now())
          return
        }
        const independentRoots = new Set<string>()
        for (const [root, files] of independentWatch.watchFiles) {
          if (files.has(normalizedId)) {
            independentRoots.add(root)
          }
        }
        // Independent child builds own their sidecars even when the main graph
        // has also registered the same physical file. The independent watch
        // registry is the source of truth for routing these updates; requiring
        // a missing main graph node would skip update events for JSON sidecars
        // and leave stale child output published.
        // Native sidecars such as a subpackage's index.json are not always
        // returned by the child bundle module graph. Resolve their package
        // root from the source path as well, otherwise topology changes can
        // be ignored before the child output is rebuilt.
        const relativeSource = configService.relativeAbsoluteSrcRoot(normalizedId)
        for (const root of scanService.independentSubPackageMap?.keys?.() ?? []) {
          if (relativeSource === root || relativeSource.startsWith(`${root}/`)) {
            independentRoots.add(root)
          }
        }
        const independentSource = independentRoots.size > 0
        if (!independentSource && !shouldHandleSnapshotSidecarFile(id, ctx)) {
          return
        }
        const isConfigDependency = isDevConfigWatchFile(configService, normalizedId)
        if (event === 'update' && !isConfigDependency && !independentSource) {
          if (isSidecarFile(id, configService.platform) && ownsSnapshotSidecarUpdate(id) && !context?.moduleGraphOwned) {
            onModuleGraphChange({ event: 'update', file: id })
          }
          return
        }
        if (isConfigDependency) {
          // 标准宿主负责配置重载；旧控制器只处理自己加载的配置。
          if (hasDevModuleGraphHost(ctx)) {
            return
          }
          requestSnapshotConfigRestart()
          return
        }
        const independentConfigDependency = independentSource && configSuffixes.some(suffix => normalizedId.endsWith(suffix))
        const sidecarStartedAt = performance.now()
        const normalizedEvent = event
        const initialSidecarSource = normalizedEvent === 'create' && !emittedEntryTopology && ownsSnapshotPhysicalSidecar(id)
          ? compilerSourceId(id)
          : undefined
        scheduleSnapshotBuild({
          event: normalizedEvent,
          file: id,
          ...(initialSidecarSource
            ? {
                verifyInitialInput: true,
                initialSidecarSource,
                // 字节读取前后均核验本代来源与主图归属，排队或读取期间换 owner 不能借用旧摘要。
                verifyInitialSidecarCreation: () => !devWatcherClosed && !snapshotConfigRestartRequested
                  && initialBuildInputs === getInitialBuildInputObservation(configService)
                  && ctx.moduleGraphService === initialModuleGraphOwner
                  && initialSidecarSource === compilerSourceId(id)
                  && ownsSnapshotPhysicalSidecar(id)
                  && (ctx.moduleGraphService.hasModule(id) || ownsCompilerContentSource(configService, id)),
              }
            : {}),
          independentOutput: independentRoots.size > 0,
          independentRoots: [...independentRoots],
          independentMetadata: independentConfigDependency,
          forceFullRescan: !independentSource || isConfigDependency,
        }, sidecarStartedAt)
      }
      snapshotWatcher?.onChange(changes => changes.forEach(change => onSnapshotChange(change)))
      // 原生接管时就绪由宿主 watcher 的登记屏障确认；兼容宿主继续等待私有 watcher 的 ready。
      const registration = snapshotWatcher ? undefined : moduleGraphProvider?.createInputRegistration?.(snapshotWatchPatterns)
      const ready: Promise<'ready' | 'closed'> = snapshotWatcher
        ? snapshotWatcher.ready
        : registration
          ? registration.ready.then(state => state === 'closed' ? 'closed' : 'ready')
          : Promise.resolve('ready')
      let closingSidecar: Promise<void> | undefined
      const resource = {
        close: () => closingSidecar ??= (async () => {
          // 先取消本代就绪等待，再排空实际订阅与业务资源。
          watcherPhase = 'closed'
          pendingWatchErrors.clear()
          markSnapshotClosed()
          // 完整 drain 与本代关闭可同时持有此记录，重复调用必须等待同一份资源结果。
          const results = await Promise.allSettled([
            async () => releaseAutoRoutesTopology?.(),
            async () => unobserveWorkers(),
            async () => independentWatch.watchListeners.delete(observeIndependent),
            async () => snapshotWatcher ? await snapshotWatcher.close() : await registration?.close(),
            async () => await assetWatcher?.close(),
          ].map(async close => await close()))
          const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
          try {
            await moduleGraphProvider?.close()
          }
          catch (error) {
            errors.push(error)
          }
          if (errors.length) {
            throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Development sidecar cleanup failed', { cause: errors[0] })
          }
        })(),
      }
      watcherService.sidecarWatcherMap.set(snapshotWatcherRoot, resource)
      return {
        resource,
        ready,
        native,
        onChange: onSnapshotChange,
        cancelReadiness() {
          // 真实关闭终结扫描/登记；启动等待仍接收原始注册错误，关闭结果由 resource 的唯一 owner 收集。
          if (snapshotWatcher) {
            void snapshotWatcher.close().catch(() => {})
          }
          else {
            void registration?.close().catch(() => {})
          }
        },
      }
    }

    let snapshotSidecar: ReturnType<typeof createSnapshotSidecarScope> | undefined
    try {
      // provider 是监听器本身；先在创建前记录配置指纹，登记后核对启动窗口内的保存。
      await configWatcher?.prepareDependencies()
      // 附着宿主与独立 Vite provider 共用同一事件入口；原生接管时物理输入直接进入快照路由。
      const ownsModuleGraphChange = (change: DevModuleGraphChange) => !isDevOutputFile(change.file)
        && !ownsAutoRoutesTopologyChange(ctx, change) && !ownsSnapshotPhysicalSidecar(change.file)
        && !(configService.configFileDependencies ?? []).some(dependency => normalizeFsResolvedId(dependency) === normalizeFsResolvedId(change.file))
      // provider 必须先建立 watcher；等待快照登记期间的事件按原有“扫描先于首构”的语义暂存。
      const pendingProviderChanges: DevModuleGraphChange[] = []
      let snapshotRouteReady = false
      const ownsIndependentOrWorkerSource = (file: string) => {
        const normalized = normalizeFsResolvedId(file)
        if (ownsWorkerSource(ctx, normalized)) {
          return true
        }
        for (const files of ctx.runtimeState.build.independent.watchFiles.values()) {
          if (files.has(normalized)) {
            return true
          }
        }
        const relative = configService.relativeAbsoluteSrcRoot(normalized)
        return [...scanService.independentSubPackageMap?.keys?.() ?? []].some(root => relative === root || relative.startsWith(`${root}/`))
      }
      const deliverProviderChange = (change: DevModuleGraphChange) => {
        // 发现型插件先观察原始事件；既有 owner 的投递与消费语义保持不变。
        nativeWatchDispatch?.(change)
        const assetOwned = assetChangeSink?.(change)
        if (assetOwned) {
          // 独立分包/worker 资产还需以其源码根触发子构建；普通资产不承担额外扫描。
          if (snapshotSidecar?.native && ownsIndependentOrWorkerSource(change.file)) {
            snapshotSidecar.onChange(change, { moduleGraphOwned: false })
          }
          return
        }
        const moduleGraphOwned = ownsModuleGraphChange(change)
        if (moduleGraphOwned) {
          onModuleGraphChange(change)
        }
        // 与私有 sidecar 相同：所有原生变化都交给快照路由，由其决定侧车、独立子构建或忽略。
        if (snapshotSidecar?.native) {
          snapshotSidecar.onChange(change, { moduleGraphOwned })
        }
      }
      moduleGraphProvider = target === 'app'
        ? await createDevModuleGraphProvider(ctx, buildOptions, (change) => {
            if (!snapshotRouteReady) {
              pendingProviderChanges.push(change)
              return
            }
            deliverProviderChange(change)
          }, change => configService.platform === 'weapp' && devHmrDecision?.runtime === 'classic'
            && ownsModuleGraphChange(change)
            && (!emittedEntryTopology || change.event === 'delete'
              // 旧宿主可能先清图再送达 hotUpdate；纯来源资格沿用命令内实际输入身份。
              || hmrRuntimeSession.sourcePublication.knowsSource(path.resolve(configService.outDir), compilerSourceId(change.file))
              || ctx.moduleGraphService.hasModule(change.file) || ownsCompilerContentSource(configService, change.file) || initialBuildFailed)
            ? observeClassicSourceChange(hmrRuntimeSession.sourcePublication, path.resolve(configService.outDir), change)
            : change)
        : undefined
      if (devWatcherClosed) {
        await moduleGraphProvider?.close()
        await releaseWatcherResources?.releaseResources()
        await devBuildWatcher?.watcher.close()
        return publicBuildEvents?.watcher ?? devBuildWatcher!.watcher
      }
      if (target === 'app' && moduleGraphProvider?.addWatchTargets && moduleGraphProvider.createInputRegistration) {
        // 宿主 watcher 可用时向发现型插件提供同一事件源；不具备能力的宿主保持原有侧车。
        const nativeWatch = createNativeWatchBridge(moduleGraphProvider)
        nativeWatchBridge = nativeWatch.bridge
        nativeWatchDispatch = nativeWatch.dispatch
        ctx.runtimeState.watcher.nativeWatch = nativeWatch.bridge
      }
      await configWatcher?.updateDependencies()
      if (target === 'app' && (configWatcher?.isClosed || classicOwner.isClosing)) {
        markSnapshotClosed()
        await moduleGraphProvider?.close()
        await devBuildWatcher?.watcher.close()
        await releaseWatcherResources?.releaseResources()
        return publicBuildEvents?.watcher ?? devBuildWatcher!.watcher
      }
      if (target === 'app' && !watcherService.sidecarWatcherMap.has(snapshotWatcherRoot)) {
        snapshotSidecar = createSnapshotSidecarScope()
        const pendingSidecar = snapshotSidecar
        // 新代尚未就绪，完整 controller 还不能接管；会话关闭先取消扫描，再由原路径释放本代。
        const releaseReadiness = await classicOwner.ownResource(async () => pendingSidecar.cancelReadiness())
        let readiness: Awaited<typeof pendingSidecar.ready>
        try {
          readiness = await pendingSidecar.ready
        }
        finally {
          releaseReadiness()
        }
        if (readiness === 'closed' || classicOwner.isClosing) {
          await snapshotSidecar.resource.close()
          await releaseWatcherResources?.releaseResources()
          await devBuildWatcher?.watcher.close()
          return publicBuildEvents?.watcher ?? devBuildWatcher!.watcher
        }
        snapshotSidecarReady = true
      }
      snapshotRouteReady = true
      for (const change of pendingProviderChanges.splice(0)) {
        deliverProviderChange(change)
      }
      releaseAutoRoutesTopology = target === 'app'
        ? subscribeAutoRoutesTopology(ctx, (change) => {
            const { topologyChanged, sourceChanges = [change] } = change
            const routeSignature = ctx.autoRoutesService?.getSignature()
            // 其他事件的扫描可能已发现该页面；构建图尚未登记时，仍须由 native 发布基线接收本轮真实通知。
            const forceFullRescan = topologyChanged || routeSignature !== emittedAutoRoutesSignature
            for (const { file, event, kind, receivedAtMs = performance.now() } of sourceChanges) {
              if (forceFullRescan) {
                scheduleSnapshotBuild({ event, file, bypassBuildWatchFilter: true, forceFullRescan: true, verifyInitialInput: true, initialRoute: { signature: routeSignature }, routeDirectory: kind === 'directory' }, receivedAtMs)
              }
              else {
              // 非页面脚本或原子恢复可能不改变路由，但已有依赖仍须处理原始源事件。
                onModuleGraphChange({ file, event }, receivedAtMs, { signature: routeSignature })
              }
            }
          })
        : undefined

      if (snapshotSidecarReady && !devWatcherClosed) {
        claimSidecarDelivery(ctx as CompilerContext, (file, event) => {
          if (!isSidecarFile(file, configService.platform) || isDevOutputFile(file) || !buildWatchFilter.accepts(file)) {
            return false
          }
          return ownsSnapshotSidecarUpdate(file)
            || isWxmlDependency(ctx, file) || ownsWorkerSource(ctx, file)
            || (ownsSnapshotPhysicalSidecar(file) && event !== 'update')
            || [...ctx.runtimeState.build.independent.watchFiles.values()].some(files => files.has(file))
            || (configService.configFileDependencies ?? []).some(dependency => normalizeFsResolvedId(dependency) === file)
            || [...scanService.independentSubPackageMap?.keys?.() ?? []].some((root) => {
              const relative = configService.relativeAbsoluteSrcRoot(file)
              return relative === root || relative.startsWith(`${root}/`)
            })
        }, watcherService)
      }
    }
    catch (error) {
      markSnapshotClosed()
      const cleanup = await Promise.allSettled([
        async () => await snapshotSidecar?.resource.close(),
        async () => !snapshotSidecar && await moduleGraphProvider?.close(),
        async () => await releaseWatcherResources?.releaseResources(),
      ].map(async close => await close()))
      const errors = deduplicateCleanupErrors([
        error,
        ...cleanup.flatMap(result => result.status === 'rejected' ? [result.reason] : []),
      ])
      if (errors.length > 1) {
        throw new AggregateError(errors, 'Sidecar watcher startup and cleanup failed', { cause: error })
      }
      throw error
    }
    const watcherPromise = target === 'app'
      ? (async () => {
          if (configWatcher?.hasPendingChanges) {
            // 尚未写出的旧配置代可直接退休；首个发布由重新加载配置的新代完成。
            skippedInitialConfigPublication = true
            return devBuildWatcher!.watcher
          }
          const publication = beginClassicBuild()
          try {
            await ctx.autoRoutesService?.ensureFresh()
            const routeSignature = ctx.autoRoutesService?.getSignature()
            await withHmrStyleUpdatePlan(configService, createHmrStyleUpdatePlan([], { full: true }), async () => withInitialAppShellSnapshot(ctx, async () => {
              if (configWatcher?.hasPendingChanges) {
                skippedInitialConfigPublication = true
                return
              }
              await publication.run(async () => await build(createSnapshotBuildConfig(snapshotBuildOptions)))
              emittedAutoRoutesSignature = routeSignature
              emittedEntryTopology = captureEntryTopology(ctx)
              emittedAppShellSnapshot = await captureAppShellSnapshot(ctx)
            }, (changes) => {
              for (const change of changes) {
                scheduleSnapshotBuild({ ...change, bypassBuildWatchFilter: true, forceFullRescan: true }, performance.now())
              }
            }))
            if (skippedInitialConfigPublication) {
              return devBuildWatcher!.watcher
            }
            initialBuildInputs?.commit(routeSignature)
            devBuildWatcher!.emitEvent({ code: 'END' })
            return devBuildWatcher!.watcher
          }
          catch (error) {
            initialBuildInputs?.close()
            devBuildWatcher!.emitEvent({
              code: 'ERROR',
              error: error instanceof Error ? error : new Error(String(error)),
              result: undefined as never,
            })
            // 转换的首个 classic 发布必须成功；失败由宿主停止交接，不能保留纠错 watcher。
            if (!canRecoverStartupFailure) {
              devWatcherClosed = true
              settlement?.retire()
              throw error
            }
            // 借用宿主时保留恢复调度，首构建失败后下次输入变更执行完整快照。
            initialBuildFailed = true
            failedSnapshotReasons = [{ forceFullRescan: true }]
            logger.error(error)
            return devBuildWatcher!.watcher
          }
        })()
      : buildWithManagedViteWatch(buildOptions) as Promise<RolldownWatcher>
    const startup = await Promise.allSettled([watcherPromise])
    const startupErrors = startup.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
    if (startupErrors.length > 0) {
      devWatcherClosed = true
      settlement?.retire()
      initialSnapshot.resolve(undefined)
      // worker 属于初次发布事务；一个关闭失败不能遗留控制器租约。
      const cleanup = await Promise.allSettled([
        async () => releaseAutoRoutesTopology?.(),
        async () => await snapshotSidecar?.resource.close(),
        async () => !snapshotSidecar && await moduleGraphProvider?.close(),
        async () => await devBuildWatcher?.watcher.close(),
        async () => await releaseWatcherResources?.releaseResources(),
      ].map(async close => await close()))
      const errors = [...startupErrors, ...cleanup.flatMap(result => result.status === 'rejected' ? [result.reason] : [])]
      throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Development watcher startup failed', { cause: startupErrors[0] })
    }
    const watcher = (startup[0] as PromiseFulfilledResult<RolldownWatcher>).value

    debug?.('dev build watcher end')
    debug?.('dev watcher listen start')

    let firstBuildCompleted = false
    let resolveWatcher: (value: unknown) => void
    let rejectWatcher: (reason?: any) => void
    const promise = new Promise((res, rej) => {
      resolveWatcher = res
      rejectWatcher = rej
    })
    if (target === 'app') {
      // app 发布由 watcherEventCompletion / snapshotBuildChain 传播失败，不消费原生 watcher 的首个事件桥。
      void promise.catch(() => {})
    }
    const { styleExtension } = resolveCompilerOutputExtensions(configService.outputExtensions)
    const appWxssPath = target === 'app'
      ? path.join(configService.outDir, `app.${styleExtension}`)
      : undefined
    const appJsPath = target === 'app' ? path.join(configService.outDir, 'app.js') : undefined

    function restartConfigGeneration(waitForSnapshotBuilds: boolean) {
      if (configRestartTask) {
        return configRestartTask
      }
      snapshotConfigRestartRequested = true
      settlement?.retire()
      clearPendingSnapshotBuilds()
      const restart = () => runPluginProjectRestart(ctx as CompilerContext, async () => {
        // 直接配置通知先等待已开始的发布和收尾；END 路径必须让当前批次先退出，避免自等待。
        if (waitForSnapshotBuilds) {
          await snapshotBuildChain
        }
        if (classicSession) {
          await classicSession.stopGeneration(watcher)
        }
        else {
          await closeWatcherControllerResources(watcherService, watcher)
        }
        if (classicSession?.isClosing || isPluginProjectClosing(ctx as CompilerContext)) {
          return
        }
        logger.info('检测到 Vite 配置变更，正在重启小程序开发构建...')
        const isClosing = () => Boolean(classicSession?.isClosing || isPluginProjectClosing(ctx as CompilerContext))
        const reload = async () => {
          ctx.moduleGraphService.resetSession()
          resetRuntimeStateForFreshBuild(ctx.runtimeState)
          restartCompilerContextInputObservation(ctx as CompilerContext)
          await configService.load(configService.loadOptions)
          if (classicSession?.isClosing || isPluginProjectClosing(ctx as CompilerContext)) {
            return
          }
          try {
            if (!configService.pluginOnly) {
              const supportFiles = await syncProjectSupportFiles(ctx)
              for (const warning of supportFiles.managedTsconfigWarnings) {
                logger.warn(warning)
              }
            }
          }
          catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            logger.warn(`[prepare] 自动同步 .weapp-vite 支持文件失败：${message}`)
          }
          if (classicSession?.isClosing || isPluginProjectClosing(ctx as CompilerContext)) {
            return
          }
          await scanService.loadAppEntry()
          scanService.loadSubPackages()
        }
        if (configWatcher) {
          await configWatcher.reload(reload, isClosing)
        }
        else {
          await reload()
        }
        if (isClosing()) {
          return
        }
        assertDevOutputDirectory(configService.cwd, configService.outDir)
        // 插件配置重启会重新扫描完整插件拓扑。插件子会话拥有独立输出根，
        // 先清理上一代产物，避免已删除页面继续被保留在新一代输出中。
        if (target === 'plugin' && shouldCleanOutputs(configService, 'startup')) {
          await cleanOutputs(configService)
          resetEmittedOutputCaches(ctx.runtimeState)
        }
        await restartDev(target)
        if (!isClosing()) {
          logger.success('Vite 配置已重新加载，小程序开发构建已重启。')
        }
      })
      configRestartTask = classicSession ? classicSession.restart(restart) : restart()
      return configRestartTask
    }

    async function failConfigRestart(error: unknown, completedStylePlan = getHmrStyleUpdatePlan(configService)): Promise<never> {
      let failure = error
      // restart 已从 owner 的在途集合退出，完整 close 才不会反向等待自己。
      try {
        await watcher.close()
      }
      catch (cleanupError) {
        if (!containsFailure(error, cleanupError)) {
          failure = new AggregateError([error, cleanupError], 'Development restart and cleanup failed', { cause: error })
        }
      }
      settleHmrStyleUpdatePlan(configService, completedStylePlan, false)
      resetHmrProfile()
      logger.error(failure)
      rejectWatcher(failure)
      throw failure
    }

    const onWatcherEvent = (e: RolldownWatcherEvent) => {
      const closingResult = e.code === 'BUNDLE_END' || e.code === 'ERROR' ? closeWatcherEventResult(e) : undefined
      if (e.code === 'BUNDLE_END') {
        return closingResult
      }
      const completedStylePlan = e.code === 'END' || e.code === 'ERROR'
        ? getHmrStyleUpdatePlan(configService)
        : undefined
      if (e.code === 'ERROR' || devWatcherClosed) {
        // 仅结算本事件开始时的计划；scoped 代仍由外层 build 持有。
        settleHmrStyleUpdatePlan(configService, completedStylePlan, false)
      }
      if (devWatcherClosed) {
        sourcePublication?.finish(false)
        return closingResult
      }
      if (e.code === 'START') {
        if (target !== 'app') {
          startTime = performance.now()
          ctx.runtimeState.build.hmr.profile.buildId = `${profileSessionId}:${++profileBuildSequence}`
        }
      }
      else if (e.code === 'END') {
        const completedSourcePublication = sourcePublication
        const isRebuild = firstBuildCompleted
        const hasInheritedSources = !isRebuild && Boolean(completedSourcePublication?.canComplete)
        initialBuildFailed = false
        const bundlerDurationMs = performance.now() - startTime
        const durationMs = bundlerDurationMs
          + (target === 'app' ? ctx.runtimeState.build.hmr.profile.watchToDirtyMs ?? 0 : 0)
        recordHmrProfileDuration(ctx.runtimeState.build.hmr.profile, 'bundlerMs', bundlerDurationMs)
        const shouldRestart = shouldRestartDevBuild(target)
        const completion = (async () => {
          if (shouldRestart) {
            completedSourcePublication?.finish(false)
            reportDevModuleGraphBuild(ctx, true)
            settleHmrStyleUpdatePlan(configService, completedStylePlan, true)
            await restartConfigGeneration(false)
            resolveWatcher(e)
            return
          }

          if (isRebuild) {
            const { styleExtension } = resolveCompilerOutputExtensions(configService.outputExtensions)
            const emittedStyleSuffix = `.${styleExtension.replace(/^\./, '')}`
            const emittedStyleFileNames = new Set(ctx.runtimeState.build.hmr.lastEmittedChunkFileNames)
            const profileFile = ctx.runtimeState.build.hmr.profile.file
            const normalizedProfileFile = typeof profileFile === 'string' ? profileFile.replaceAll('\\', '/') : undefined
            if (normalizedProfileFile && watchedCssSuffixes.some(suffix => normalizedProfileFile.endsWith(suffix))) {
              emittedStyleFileNames.add(configService.relativeOutputPath(
                changeFileExtension(normalizedProfileFile, styleExtension),
              ))
            }
            const emittedStyleFiles = Array.from(emittedStyleFileNames)
              .filter((fileName) => {
                const normalized = fileName.replaceAll('\\', '/')
                return normalized.endsWith(emittedStyleSuffix) && normalized !== `app${emittedStyleSuffix}`
              })
            if (emittedStyleFiles.length > 0) {
              await touchExistingOutputStyles(configService.outDir, emittedStyleFiles, styleExtension)
            }
            const appShellInput = emittedAppShellSnapshot?.appId ?? ctx.scanService?.appEntry?.path
            const currentAppShellTemplate = appShellInput
              ? ctx.runtimeState.build.hmr.vueEntryHasTemplate.get(normalizeFsResolvedId(appShellInput))
              : undefined
            const shouldRefreshAppShell = appShellTopologyChanged
              || (emittedAppShellSnapshot !== undefined
                && currentAppShellTemplate !== undefined
                && currentAppShellTemplate !== emittedAppShellSnapshot.hasTemplate)
            if (appWxssPath && shouldTouchAppWxss(shouldRefreshAppShell)) {
              await touchExistingAppStyle(appWxssPath)
            }
            // 完整注册图包含未写出的脚本。只刷新本轮成功发布的文件，避免重新触发未变产物。
            const emittedScriptFiles = new Set(isStyleOnlyHmrUpdate(ctx.runtimeState.build.hmr.profile.dirtyReasonSummary)
              ? []
              : completedSourcePublication?.committedGeneration?.writtenScripts)
            if (shouldRefreshAppShell && appJsPath) {
              emittedScriptFiles.add(appJsPath)
            }
            const republishesClassicScripts = target === 'app'
              && configService.platform === 'weapp'
              && devHmrDecision?.runtime === 'classic'
            if (republishesClassicScripts && emittedScriptFiles.size > 0) {
              await republishExistingOutputScripts(configService.outDir, emittedScriptFiles)
            }
            if (shouldRefreshAppShell) {
              if (appJsPath && !republishesClassicScripts) {
                await republishExistingAppAsset(appJsPath)
              }
              emittedAppShellSnapshot = await captureAppShellSnapshot(ctx, emittedAppShellSnapshot?.appId)
              appShellTopologyChanged = false
            }
            // 样式收尾属于本次发布；完成证据不能早于任何仍可能失败的宿主刷新。
            finalizeHmrProfile(bundlerDurationMs)
            recordHmrProfile(durationMs)
          }
          else {
            firstBuildCompleted = true
          }
          reportDevModuleGraphBuild(ctx, true)
          settleHmrStyleUpdatePlan(configService, completedStylePlan, true)
          if (target === 'app' && devHmrDecision?.runtime === 'classic') {
            hmrRuntimeSession.markClassic()
          }
          if (isRebuild) {
            logger.success(formatHmrLogLine(durationMs))
            shouldLogSlowHmrTip()
          }
          completedSourcePublication?.finish(true)
          if (isRebuild || hasInheritedSources) {
            // 重启冷构只补来源完成证据，不进入普通 HMR 性能样本和慢构建基线。
            if (hasInheritedSources) {
              finalizeHmrProfile(bundlerDurationMs)
            }
            void writeHmrProfileJsonSample(durationMs).catch((error) => {
              debug?.(`write hmr profile json failed: ${String(error)}`)
            })
          }
          resetHmrProfile()
          resolveWatcher(e)
        })().catch(async (error) => {
          completedSourcePublication?.finish(false)
          if (shouldRestart) {
            return await failConfigRestart(error, completedStylePlan)
          }
          // 样式刷新失败也属于本代失败，先归还重试事实，再等待失败报告写出。
          settleHmrStyleUpdatePlan(configService, completedStylePlan, false)
          if (!shouldRestart) {
            reportDevModuleGraphBuild(ctx, false)
            // 先冻结并写出失败归属，再释放 profile；原始收尾异常仍由当前发布向外传播。
            await writeHmrProfileJsonSample(Math.max(0, performance.now() - startTime), 'failed').catch((profileError) => {
              debug?.(`write failed hmr profile json failed: ${String(profileError)}`)
            })
          }
          resetHmrProfile()
          logger.error(error)
          rejectWatcher(error)
          throw error
        })
        // 配置重启会关闭并等待当前批次，不能让该批次反向等待自己的重启任务。
        watcherEventCompletion = shouldRestart ? Promise.resolve() : completion
        settlementEventCompletion = watcherEventCompletion
        void completion.catch(() => {})
        if (!shouldRestart) {
          // 原生 watcher 必须等本代样式与 profile 收尾，才能启动下一代。
          return completion
        }
      }
      else if (e.code === 'ERROR') {
        sourcePublication?.finish(false)
        reportDevModuleGraphBuild(ctx, false)
        void writeHmrProfileJsonSample(Math.max(0, performance.now() - startTime), 'failed').catch((error) => {
          debug?.(`write failed hmr profile json: ${String(error)}`)
        })
        settlementEventCompletion = profileWriteChain.then(() => {
          throw e.error
        })
        void settlementEventCompletion.catch(() => {})
        resetHmrProfile()
        if (target !== 'app') {
          rejectWatcher(e)
        }
        return closingResult
      }
    }
    if (!classicSession) {
      watcher.on('event', onWatcherEvent)
    }
    if (target !== 'app') {
      await promise
    }

    const watcherRoot = target === 'plugin'
      ? configService.absolutePluginRoot ?? configService.absoluteSrcRoot
      : '/'
    const registeredWatcher = target === 'app' ? publicBuildEvents?.watcher ?? watcher : watcher
    if (snapshotSidecar) {
      const assetOptions = {
        publicAssets,
        ignored: isOutput,
        isGenerated: (file: string) => hmrRuntimeSession.projectConfigOutput.has(file),
        isModule: (file: string) => ctx.moduleGraphService.hasModule(file),
        onChange: (file: string, event: 'create' | 'update' | 'delete') => scheduleSnapshotBuild({ file, event, forceFullRescan: true }, performance.now()),
        onError: (error: Error) => {
          devBuildWatcher?.emitEvent({ code: 'ERROR', error, result: undefined as never })
          logger.error(error)
        },
      }
      if (snapshotSidecar.native) {
        // 原生接管：provider 事件中的资产路径进入同一份重扫会话，不再另建 watcher。
        const assetSession = createAssetSourceSession(configService, assetOptions)
        assetChangeSink = (change) => {
          if (!assetSession.claims(change.file)) {
            return false
          }
          assetSession.push([{ file: change.file, event: change.event }])
          return true
        }
        assetSession.start()
        // 计划根可能位于项目根外且启动时缺失；宿主只递归观察项目根，必须登记最近存在的父目录。
        // 根内目标已由宿主递归观察，重复 add 会重置轮询基线并吞掉紧随其后的保存。
        const externalAssetTargets = assetSession.watchTargets.filter(target => !isPathInside(configService.cwd, target))
        if (externalAssetTargets.length) {
          moduleGraphProvider?.addWatchTargets?.(externalAssetTargets)
        }
        assetWatcher = {
          ready: assetSession.ready,
          async close() {
            assetChangeSink = undefined
            await assetSession.close()
          },
        }
      }
      else {
        assetWatcher = watchAssetSources(configService, assetOptions)
      }
      attachSidecarWatcherToWatcherClose({
        watcher,
        registeredWatcher,
        watcherRoot,
        sidecarRoot: snapshotWatcherRoot,
        // 完整 drain 可以在 native 发布期间清空 map，本代仍须保留自己的关闭归属。
        ownedSidecarWatcher: snapshotSidecar.resource,
        async waitForPendingSnapshotBuilds() {
          await snapshotBuildChain
          await profileWriteChain
        },
        markClosed: markSnapshotClosed,
        releaseResources: releaseWatcherResources?.releaseResources,
      })
      // 首构已完成，但资产扫描尚未就绪；冻结本代关闭入口，避免等待尚未交接的 restart。
      const stopPendingWatcher = watcher.close.bind(watcher)
      const releaseReadiness = await classicOwner.ownResource(stopPendingWatcher)
      try {
        await assetWatcher.ready
        if (devWatcherClosed || classicOwner.isClosing) {
          await stopPendingWatcher()
          return publicBuildEvents?.watcher ?? watcher
        }
      }
      catch (error) {
        try {
          await stopPendingWatcher()
        }
        catch (cleanupError) {
          if (!containsFailure(error, cleanupError)) {
            throw new AggregateError([error, cleanupError], 'Sidecar watcher startup and cleanup failed', { cause: error })
          }
        }
        throw error
      }
      finally {
        releaseReadiness()
      }
    }
    if (classicSession) {
      // 初次 END 可以在订阅时回放；先登记完整代际，再允许配置重启消费该事件。
      await classicSession.own(watcher)
      if (!devWatcherClosed && !classicSession.isClosing) {
        watcher.on('event', onWatcherEvent)
      }
    }
    if (!devWatcherClosed && !classicSession?.isClosing && !(target === 'app' && statefulWatcherClosed)
      && watcherService.rollupWatcherMap.get(watcherRoot) !== registeredWatcher) {
      watcherService.setRollupWatcher(registeredWatcher, watcherRoot)
    }
    try {
      try {
        await watcherEventCompletion
      }
      finally {
        initialSnapshot.resolve(undefined)
      }
      // 配置通知必须能在 drain 期间启动新代；旧代只等 native 队列，不把 readiness 加入队列。
      generationReadyForRestart = true
      while (true) {
        if (devWatcherClosed || snapshotConfigRestartRequested) {
          break
        }
        flushPendingSnapshotBuild()
        const pendingBuilds = snapshotBuildChain
        await pendingBuilds
        if (pendingBuilds === snapshotBuildChain && !pendingSnapshotBatch) {
          break
        }
      }
      if (snapshotConfigRestartRequested) {
        requestSnapshotConfigRestart()
        await configRestartTask
      }
      else if (startupSnapshotFailure && !canRecoverStartupFailure) {
        throw startupSnapshotFailure.error
      }
    }
    catch (error) {
      try {
        if (classicSession) {
          await classicSession.stopGeneration(watcher)
        }
        else {
          await watcher.close()
        }
      }
      catch (cleanupError) {
        if (!containsFailure(error, cleanupError)) {
          throw new AggregateError([error, cleanupError], 'Development watcher startup and cleanup failed', { cause: error })
        }
      }
      throw error
    }
    finally {
      startupSnapshotsSettled = true
      startupSnapshotFailure = undefined
    }
    if (target === 'app' && statefulBuildEvents && !snapshotConfigRestartRequested) {
      if (statefulWatcherClosed) {
        // 公共关闭可能正在等待本次重启；这里只释放新代，不能反向等待整个会话。
        await classicSession!.stopGeneration(watcher)
      }
      else {
        activeStatefulWatcher = watcher
      }
    }
    return publicBuildEvents?.watcher ?? watcher
  }
  async function runDev(target: BuildTarget, inheritedClassicOwner?: DevWatcherSession): Promise<RolldownWatcher> {
    const classicOwner = inheritedClassicOwner ?? createDevWatcherSession(watcherService)
    const session = {}
    activeDevSession = session
    const releaseSession = () => {
      if (activeDevSession === session) {
        activeDevSession = undefined
        if (ctx.configService) {
          getInitialBuildInputObservation(ctx.configService)?.close()
        }
        ctx.moduleGraphService.resetSession()
      }
    }
    classicOwner.setCleanup(releaseSession)
    try {
      const watcher = await startDev(target, nextTarget => runDev(nextTarget, classicOwner), classicOwner)
      if (classicOwner.hasOwnership && watcher !== statefulBuildEvents?.watcher) {
        await classicOwner.own(watcher)
        bindWatcherServiceController(watcherService, watcher)
        return watcher
      }
      // 递归降级或重启已经把所有权交给新会话，旧关闭回调不能清空新图。
      if (activeDevSession !== session) {
        bindWatcherServiceController(watcherService, watcher)
        return watcher
      }
      const existingCleanup = devWatcherCleanups.get(watcher)
      if (existingCleanup) {
        // native 重启复用公共 watcher；已保存的 close 也必须释放当前会话。
        existingCleanup.releaseSession = releaseSession
        if (bindWatcherServiceController(watcherService, watcher)) {
          // 原生启动已在关闭标记下释放新资源；公共 close 正在等待本轮重启，不在这里形成循环等待。
          releaseSession()
        }
        return watcher
      }
      const cleanup: DevWatcherCleanup = { releaseSession }
      devWatcherCleanups.set(watcher, cleanup)
      bindWatcherServiceController(watcherService, watcher, () => cleanup.releaseSession())
      return watcher
    }
    catch (error) {
      releaseSession()
      // 最外层启动失败尚无公共控制器负责完整 drain；递归重启必须把失败交回父控制器，避免等待自身。
      if (!inheritedClassicOwner) {
        try {
          await watcherService.closeAll()
        }
        catch (cleanupError) {
          const errors = deduplicateCleanupErrors([error, cleanupError])
          if (errors.length > 1) {
            throw new AggregateError(errors, 'Development watcher startup and cleanup failed', { cause: error })
          }
        }
      }
      throw error
    }
  }

  async function runProd(target: BuildTarget) {
    debug?.(`[${target}] prod build start`)
    checkWorkersOptions(target, configService, scanService)
    // eslint-disable-next-line ts/no-use-before-define
    const buildConfig = applyTargetBuildOverride(
      configService.merge(
        undefined,
        createSharedBuildConfig(configService, scanService),
        // eslint-disable-next-line ts/no-use-before-define
        resolveTargetBuildOverride(target),
      ),
      target,
    )
    const bundlerPromise = build(
      buildConfig,
    )
    const output = await bundlerPromise

    debug?.(`[${target}] prod build end`)
    return output as RolldownOutput | RolldownOutput[]
  }

  function scheduleNpmBuild(options?: BuildOptions) {
    if (options?.skipNpm) {
      return Promise.resolve()
    }

    const runTask = () => queue.add(async () => {
      await npmService.build()
      if (configService.isDev) {
        buildState.npmBuilt = true
      }
    })

    if (configService.isDev) {
      return (async () => {
        const isDependenciesOutdated = await npmService.checkDependenciesCacheOutdate()
        if (!isDependenciesOutdated && buildState.npmBuilt) {
          return
        }
        if (isDependenciesOutdated) {
          buildState.npmBuilt = false
        }
        const task = runTask()
        queue.start()
        await task
      })()
    }

    const task = runTask()
    queue.start()
    return task
  }

  function resolveTargetBuildOverride(target: BuildTarget) {
    if (target !== 'plugin') {
      return undefined
    }

    const pluginOutputRoot = configService.absolutePluginOutputRoot
    if (!pluginOutputRoot) {
      return undefined
    }

    if (isOutputRootInsideOutDir(configService.outDir, pluginOutputRoot)) {
      return undefined
    }

    return {
      build: {
        outDir: pluginOutputRoot,
      },
    }
  }

  function applyTargetBuildOverride<T extends { build?: { outDir?: string } }>(config: T, target: BuildTarget): T {
    const override = resolveTargetBuildOverride(target)
    if (!override?.build?.outDir) {
      return config
    }

    return {
      ...config,
      build: {
        ...(config.build ?? {}),
        outDir: override.build.outDir,
      },
    }
  }

  async function runIsolatedPluginBuild(options?: BuildOptions) {
    const pluginOutputRoot = configService.absolutePluginOutputRoot
    if (!pluginOutputRoot) {
      return undefined
    }

    const root = `plugin-session:${configService.absolutePluginRoot}`
    const isWatching = Boolean(configService.inlineConfig?.build?.watch)
    await watcherService.sidecarWatcherMap.get(root)?.close()
    const session = await createPluginProjectSession(ctx as CompilerContext)
    try {
      const result = await session.run(() => session.context.buildService.build(options))
      if (configService.isDev || isWatching) {
        const watcher = result as RolldownWatcher
        let activeBuild = Promise.resolve()
        let completeBuild: (() => void) | undefined
        const onEvent = (event: RolldownWatcherEvent) => {
          if (event.code === 'START') {
            const completion = Promise.withResolvers<void>()
            activeBuild = completion.promise
            completeBuild = completion.resolve
          }
          else if (event.code === 'BUNDLE_END') {
            return closeWatcherEventResult(event)
          }
          else if (event.code === 'END' || event.code === 'ERROR') {
            const complete = completeBuild
            completeBuild = undefined
            if (event.code === 'ERROR') {
              return closeWatcherEventResult(event).finally(complete)
            }
            complete?.()
          }
        }
        watcher.on('event', onEvent)
        const resource: SidecarWatcher = {
          close: async () => {
            if (watcherService.sidecarWatcherMap.get(root) === resource) {
              watcherService.sidecarWatcherMap.delete(root)
            }
            try {
              await activeBuild
              await session.close()
            }
            finally {
              watcher.off?.('event', onEvent)
            }
          },
        }
        watcherService.sidecarWatcherMap.set(root, resource)
      }
      else {
        await session.close()
      }
      return result
    }
    catch (error) {
      await session.close().catch(() => {})
      throw error
    }
  }

  async function runBuildTarget(target: BuildTarget) {
    ctx.currentBuildTarget = target
    if (configService.isDev) {
      requestedConfigRestartBuilds.delete(target)
      return await runDev(target)
    }
    return await runProd(target)
  }

  async function buildEntry(options?: BuildOptions) {
    if (configService.isDev) {
      assertDevOutputDirectory(configService.cwd, configService.outDir)
    }
    configureNpmPublication(ctx as CompilerContext, options ?? {})
    assertPluginProjectOutput(ctx as CompilerContext)
    setPluginProjectBuildOptions(ctx as CompilerContext, options ?? {})
    await prepareClassicIdeConfig(ctx)
    // 宿主替换仍属于同一开发命令；成功发布过的根必须保留旧字节，直到新代原生 write 完成交接。
    const runtime = getHmrRuntimeSession(ctx)
    const resumesPublishedDevOutput = configService.isDev
      && (runtime.outputOwnership.has(path.resolve(configService.outDir))
        || runtime.classicIdeConfig.preservesPendingOutput(configService.outDir))
    if (!resumesPublishedDevOutput && shouldCleanOutputs(configService, 'startup')) {
      await cleanOutputs(configService)
      resetEmittedOutputCaches(ctx.runtimeState)
    }
    const pluginOnly = configService.pluginOnly
    const isLibMode = configService.weappLibConfig?.enabled
    const shouldPreloadAppEntryForWorkers = (
      !configService.isDev
      && !isLibMode
      && !pluginOnly
      && configService.weappViteConfig.worker?.entry !== undefined
    )
    if (shouldPreloadAppEntryForWorkers) {
      await scanService.loadAppEntry()
      scanService.loadSubPackages()
    }
    debug?.('build start')
    const npmBuildTask = isLibMode || usesBundlerNpmPublication(ctx as CompilerContext)
      ? Promise.resolve()
      : scheduleNpmBuild(options)
    const [result] = await waitForBuildTasks([
      runBuildTarget(pluginOnly ? 'plugin' : 'app'),
      npmBuildTask,
    ])
    if (configService.isDev && !pluginOnly && !isLibMode && configService.absolutePluginRoot) {
      await runIsolatedPluginBuild(options)
    }
    debug?.('build end')
    return result
  }

  return {
    queue,
    build: buildEntry,
    requestConfigRestart(target: BuildTarget = 'app') {
      requestedConfigRestartBuilds.add(target)
    },
    buildIndependentBundle,
    getIndependentOutput,
    invalidateIndependentOutput,
  }
}
