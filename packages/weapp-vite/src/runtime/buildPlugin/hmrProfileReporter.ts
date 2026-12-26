import type { InlineConfig } from 'vite'
import type { MutableCompilerContext } from '../../context'
import type { HmrProfileRecordMetadata } from '../../utils/hmrProfile/provenance'
import { randomUUID } from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import process from 'node:process'
import path from 'pathe'
import { logger } from '../../context/shared'
import { resolveActiveHmrProfileJsonPath } from '../../utils/hmrProfile'
import { createHmrProfileMetricsPlugin } from './hmrProfileMetricsPlugin'

export interface HmrProfileJsonSample extends HmrProfileRecordMetadata {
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

type HmrProfileState = MutableCompilerContext['runtimeState']['build']['hmr']['profile']
type RecentHmrProfile = MutableCompilerContext['runtimeState']['build']['hmr']['recentProfiles'][number]

type NumericPhaseKey = {
  [K in keyof HmrProfileState]-?: NonNullable<HmrProfileState[K]> extends number ? K : never
}[keyof HmrProfileState]

const CONCISE_LOG_PHASES: ReadonlyArray<readonly [NumericPhaseKey, string]> = [
  ['buildCoreMs', 'build-core'],
  ['buildStartMs', 'build-start'],
  ['pluginResolveMs', 'plugin-resolve'],
  ['bundlerMs', 'bundler'],
  ['renderStartMs', 'render-start'],
  ['generateBundleMs', 'generate'],
  ['generateSharedMs', 'generate-shared'],
  ['generateRewriteMs', 'generate-rewrite'],
  ['generateModuleGraphMs', 'module-graph'],
  ['snapshotResolveMs', 'snapshot-resolve'],
  ['snapshotBuildMs', 'snapshot-build'],
  ['coreLoadMs', 'core-load'],
  ['entryLoadMs', 'entry-load'],
  ['entryEmitOutputMs', 'entry-emit-output'],
  ['entryTemplateScanMs', 'entry-template-scan'],
  ['entryAutoImportMs', 'entry-auto-import'],
  ['entryScriptSetupMs', 'entry-script-setup'],
  ['entryVueSignatureMs', 'entry-vue-signature'],
  ['entrySidecarResolveMs', 'entry-sidecar-resolve'],
  ['entryJsonReadMs', 'entry-json-read'],
  ['entryVueConfigMs', 'entry-vue-config'],
  ['entryPrepareMs', 'entry-prepare'],
  ['entryResolveMs', 'entry-resolve'],
  ['entryStyleScanMs', 'entry-style-scan'],
  ['entryStyleReadMs', 'entry-style-read'],
  ['entryCodeReadMs', 'entry-code-read'],
  ['entryChunkEmitMs', 'entry-chunk-emit'],
  ['entryChunkLoadMs', 'entry-chunk-load'],
  ['entryChunkEmitFileMs', 'entry-chunk-emit-file'],
  ['entryLayoutMs', 'entry-layout'],
  ['requestGlobalsMs', 'request-globals'],
  ['weapiResolveMs', 'weapi-resolve'],
  ['transformMs', 'transform'],
  ['vueReadSourceMs', 'vue-read'],
  ['vueCompileMs', 'vue-compile'],
  ['vueFinalizeCompiledMs', 'vue-finalize-compiled'],
  ['vueFinalizeCodeMs', 'vue-finalize-code'],
  ['writeMs', 'write'],
]

const VERBOSE_LOG_PHASES: ReadonlyArray<readonly [NumericPhaseKey, string]> = [
  ['buildCoreMs', 'build-core'],
  ['transformMs', 'transform'],
  ['vueReadSourceMs', 'vue-read'],
  ['vueCompileMs', 'vue-compile'],
  ['vueFinalizeCompiledMs', 'vue-finalize-compiled'],
  ['vueFinalizeCodeMs', 'vue-finalize-code'],
  ['buildStartMs', 'build-start'],
  ['pluginResolveMs', 'plugin-resolve'],
  ['bundlerMs', 'bundler'],
  ['coreLoadMs', 'core-load'],
  ['entryLoadMs', 'entry-load'],
  ['entryEmitOutputMs', 'entry-emit-output'],
  ['entryTemplateScanMs', 'entry-template-scan'],
  ['entryAutoImportMs', 'entry-auto-import'],
  ['entryScriptSetupMs', 'entry-script-setup'],
  ['entryVueSignatureMs', 'entry-vue-signature'],
  ['entrySidecarResolveMs', 'entry-sidecar-resolve'],
  ['entryJsonReadMs', 'entry-json-read'],
  ['entryVueConfigMs', 'entry-vue-config'],
  ['entryPrepareMs', 'entry-prepare'],
  ['entryResolveMs', 'entry-resolve'],
  ['entryStyleScanMs', 'entry-style-scan'],
  ['entryStyleReadMs', 'entry-style-read'],
  ['entryCodeReadMs', 'entry-code-read'],
  ['entryChunkEmitMs', 'entry-chunk-emit'],
  ['entryChunkLoadMs', 'entry-chunk-load'],
  ['entryChunkEmitFileMs', 'entry-chunk-emit-file'],
  ['entryLayoutMs', 'entry-layout'],
  ['requestGlobalsMs', 'request-globals'],
  ['weapiResolveMs', 'weapi-resolve'],
  ['renderStartMs', 'render-start'],
  ['generateBundleMs', 'generate'],
  ['generateSharedMs', 'generate-shared'],
  ['generateRewriteMs', 'generate-rewrite'],
  ['generateModuleGraphMs', 'module-graph'],
  ['snapshotResolveMs', 'snapshot-resolve'],
  ['snapshotBuildMs', 'snapshot-build'],
  ['writeMs', 'write'],
  ['watchToDirtyMs', 'watch->dirty'],
  ['emitMs', 'emit'],
  ['sharedChunkResolveMs', 'shared'],
]

/** 按并列回归时的优先级升序排列，索引即优先级。 */
const REGRESSION_PHASES: ReadonlyArray<readonly [keyof RecentHmrProfile & NumericPhaseKey, string]> = [
  ['emitMs', 'emit'],
  ['sharedChunkResolveMs', 'shared'],
  ['writeMs', 'write'],
  ['buildStartMs', 'build-start'],
  ['pluginResolveMs', 'plugin-resolve'],
  ['transformMs', 'transform'],
  ['coreTransformMs', 'core-transform'],
  ['wevuTransformMs', 'wevu-transform'],
  ['vueTransformMs', 'vue-transform'],
  ['vueReadSourceMs', 'vue-read'],
  ['vueCompileMs', 'vue-compile'],
  ['vueFinalizeCompiledMs', 'vue-finalize-compiled'],
  ['vueFinalizeCodeMs', 'vue-finalize-code'],
  ['coreLoadMs', 'core-load'],
  ['entryLoadMs', 'entry-load'],
  ['entryEmitOutputMs', 'entry-emit-output'],
  ['entryTemplateScanMs', 'entry-template-scan'],
  ['entryAutoImportMs', 'entry-auto-import'],
  ['entryScriptSetupMs', 'entry-script-setup'],
  ['entryVueSignatureMs', 'entry-vue-signature'],
  ['entrySidecarResolveMs', 'entry-sidecar-resolve'],
  ['entryJsonReadMs', 'entry-json-read'],
  ['entryVueConfigMs', 'entry-vue-config'],
  ['entryPrepareMs', 'entry-prepare'],
  ['entryResolveMs', 'entry-resolve'],
  ['entryStyleScanMs', 'entry-style-scan'],
  ['entryStyleReadMs', 'entry-style-read'],
  ['entryCodeReadMs', 'entry-code-read'],
  ['entryChunkEmitMs', 'entry-chunk-emit'],
  ['entryChunkLoadMs', 'entry-chunk-load'],
  ['entryChunkEmitFileMs', 'entry-chunk-emit-file'],
  ['entryLayoutMs', 'entry-layout'],
  ['requestGlobalsMs', 'request-globals'],
  ['weapiResolveMs', 'weapi-resolve'],
  ['renderStartMs', 'render-start'],
  ['generateBundleMs', 'generate'],
  ['generateSharedMs', 'generate-shared'],
  ['generateRewriteMs', 'generate-rewrite'],
  ['generateModuleGraphMs', 'module-graph'],
  ['snapshotResolveMs', 'snapshot-resolve'],
  ['snapshotBuildMs', 'snapshot-build'],
  ['watchToDirtyMs', 'watch->dirty'],
  ['buildCoreMs', 'build-core'],
]

const MEASURED_CORE_KEYS: ReadonlyArray<NumericPhaseKey> = [
  'transformMs',
  'buildStartMs',
  'pluginResolveMs',
  'coreLoadMs',
  'renderStartMs',
  'generateBundleMs',
  'watchToDirtyMs',
  'emitMs',
  'writeMs',
]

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
  const [first, ...rest] = reasons.map(formatReasonLabel)
  return rest.length ? `${first}+${rest.length}` : first
}

function formatPhaseSegments(profile: HmrProfileState, phases: ReadonlyArray<readonly [NumericPhaseKey, string]>) {
  const segments: string[] = []
  for (const [key, label] of phases) {
    const value = profile[key]
    if (typeof value === 'number') {
      segments.push(`${label} ${value.toFixed(2)} ms`)
    }
  }
  return segments
}

function formatHmrPhaseRegressionHint(
  currentProfile: RecentHmrProfile,
  previousProfiles: readonly RecentHmrProfile[],
) {
  let best: { label: string, currentMs: number, averageMs: number, ratio: number, priority: number } | undefined

  for (let priority = 0; priority < REGRESSION_PHASES.length; priority++) {
    const [key, label] = REGRESSION_PHASES[priority]!
    const currentValue = currentProfile[key]
    if (currentValue === undefined || currentValue < 10) {
      continue
    }
    let sum = 0
    let count = 0
    for (const item of previousProfiles) {
      const value = item[key]
      if (value !== undefined) {
        sum += value
        count++
      }
    }
    if (count === 0) {
      continue
    }
    const averageMs = sum / count
    if (averageMs <= 0) {
      continue
    }
    const ratio = currentValue / averageMs
    if (ratio < 1.3) {
      continue
    }
    if (
      !best
      || ratio > best.ratio
      || (ratio === best.ratio && (currentValue > best.currentMs || (currentValue === best.currentMs && priority < best.priority)))
    ) {
      best = { label, currentMs: currentValue, averageMs, ratio, priority }
    }
  }

  if (!best) {
    return ''
  }

  return `；疑似慢段 ${best.label} ${best.currentMs.toFixed(2)} ms（近${previousProfiles.length}次均值 ${best.averageMs.toFixed(2)} ms）`
}

export interface HmrProfileReporter {
  nextBuildId: () => string
  getWriteChain: () => Promise<void>
  appendMetricsPlugin: (config: InlineConfig) => InlineConfig
  finalize: (totalMs: number) => void
  record: (totalMs: number) => void
  reset: () => void
  formatLogLine: (durationMs: number) => string
  shouldLogSlowTip: () => boolean
  writeJsonSample: (totalMs: number, status?: HmrProfileRecordMetadata['status'], reason?: string) => Promise<void>
}

/** 创建构建服务的 HMR 性能采样、日志格式化与 JSONL 落盘报告器。 */
export function createHmrProfileReporter(ctx: MutableCompilerContext): HmrProfileReporter {
  const sessionId = randomUUID()
  let buildSequence = 0
  let writeChain = Promise.resolve()
  let lastSlowTipProfileCount = 0

  function resolveJsonPath() {
    return resolveActiveHmrProfileJsonPath({
      cwd: ctx.configService?.cwd ?? process.cwd(),
      option: ctx.configService?.weappViteConfig.hmr?.profileJson,
    })
  }

  function createSample(totalMs: number): HmrProfileJsonSample {
    const profile = ctx.runtimeState.build.hmr.profile
    const relativeFile = profile.file && ctx.configService
      ? ctx.configService.relativeCwd(profile.file)
      : undefined
    const sourceRootFile = profile.file && ctx.configService
      ? ctx.configService.relativeAbsoluteSrcRoot(profile.file)
      : undefined
    return {
      ...profile,
      schemaVersion: 1,
      pipeline: 'standard',
      sessionId,
      sourceEvents: profile.sourceEvents?.map(event => ({ ...event })),
      clock: { durations: 'performance.now', timestamp: 'UTC', timeOrigin: performance.timeOrigin },
      correlation: profile.sourceEvents?.length ? 'known' : 'unknown',
      estimates: { buildCoreMs: 'residual-overlapping-phases' },
      status: 'complete',
      timestamp: new Date().toISOString(),
      totalMs,
      relativeFile,
      sourceRootFile,
      dirtyReasonSummary: profile.dirtyReasonSummary?.slice(),
      pendingReasonSummary: profile.pendingReasonSummary?.slice(),
    }
  }

  function formatRecentSummary() {
    const recentProfiles = ctx.runtimeState.build.hmr.recentProfiles
    if (recentProfiles.length < 2) {
      return ''
    }
    const totalValues = recentProfiles.map(item => item.totalMs)
    const average = totalValues.reduce((sum, value) => sum + value, 0) / totalValues.length
    return `；近${recentProfiles.length}次 avg ${average.toFixed(0)} ms，max ${Math.max(...totalValues).toFixed(2)} ms`
  }

  return {
    nextBuildId() {
      return `${sessionId}:${++buildSequence}`
    },

    getWriteChain() {
      return writeChain
    },

    appendMetricsPlugin(config: InlineConfig) {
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
    },

    finalize(totalMs: number) {
      const profile = ctx.runtimeState.build.hmr.profile
      let measuredMs = 0
      for (const key of MEASURED_CORE_KEYS) {
        const value = profile[key]
        if (typeof value === 'number') {
          measuredMs += value
        }
      }
      profile.buildCoreMs = Math.max(0, totalMs - measuredMs)
    },

    record(totalMs: number) {
      const hmrState = ctx.runtimeState.build.hmr
      hmrState.recentProfiles.push(createSample(totalMs))
      if (hmrState.recentProfiles.length > 5) {
        hmrState.recentProfiles.splice(0, hmrState.recentProfiles.length - 5)
      }
    },

    reset() {
      ctx.runtimeState.build.hmr.profile = {}
    },

    formatLogLine(durationMs: number) {
      const duration = durationMs.toFixed(2)
      const profile = ctx.runtimeState.build.hmr.profile
      const logLevel = ctx.configService?.weappViteConfig.hmr?.logLevel ?? 'default'

      if (logLevel === 'default') {
        return `小程序已重新构建（${duration} ms）`
      }

      if (logLevel === 'concise') {
        const conciseSegments = formatPhaseSegments(profile, CONCISE_LOG_PHASES)
        return conciseSegments.length
          ? `小程序已重新构建（${duration} ms，${conciseSegments.join('，')}）`
          : `小程序已重新构建（${duration} ms）`
      }

      const verboseSegments = formatPhaseSegments(profile, VERBOSE_LOG_PHASES)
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
        ? `小程序已重新构建（${duration} ms，${verboseSegments.join('，')}${formatRecentSummary()}）`
        : `小程序已重新构建（${duration} ms）`
    },

    shouldLogSlowTip() {
      if (!resolveJsonPath()) {
        return false
      }

      const recentProfiles = ctx.runtimeState.build.hmr.recentProfiles
      if (recentProfiles.length < 4 || recentProfiles.length - lastSlowTipProfileCount < 3) {
        return false
      }

      const currentProfile = recentProfiles[recentProfiles.length - 1]
      if (!currentProfile) {
        return false
      }

      const previousProfiles = recentProfiles.slice(0, -1)
      const previousAverage = previousProfiles.reduce((sum, item) => sum + item.totalMs, 0) / previousProfiles.length

      if (currentProfile.totalMs < 120 || currentProfile.totalMs < previousAverage * 1.5) {
        return false
      }

      lastSlowTipProfileCount = recentProfiles.length
      logger.info(
        `检测到 HMR 重建明显变慢：当前 ${currentProfile.totalMs.toFixed(2)} ms，近${previousProfiles.length}次均值 ${previousAverage.toFixed(2)} ms${formatHmrPhaseRegressionHint(currentProfile, previousProfiles)}；建议运行 weapp-vite analyze --hmr-profile 查看阶段统计。`,
      )
      return true
    },

    async writeJsonSample(totalMs: number, status: HmrProfileRecordMetadata['status'] = 'complete', reason?: string) {
      const outputPath = resolveJsonPath()
      if (!outputPath) {
        return
      }

      // 发布边界即刻序列化，目录创建和写盘不能重新读取下一轮的可变 profile。
      const sample = createSample(totalMs)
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
      const write = writeChain.then(async () => {
        await mkdir(path.dirname(outputPath), { recursive: true })
        await appendFile(outputPath, `${payload}\n`, 'utf8')
      })
      writeChain = write.catch(() => {})
      await write
    },
  }
}
