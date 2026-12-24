import type { Plugin as PluginJson } from '@weapp-core/schematics'
import type { Buffer } from 'node:buffer'
import type { DetectResult } from 'package-manager-detector'
import type { OutputChunk, ResolvedId, RolldownOutput } from 'rolldown'
import type { ComponentStyleOptions, VueSfcBlockSignatures } from 'wevu/compiler'
import type { GlassEaselAnalysisFact } from '../analyze/glassEasel/types'
import type { AppEntry, ChangeEvent, ComponentsMap, Entry, StyleEntry, SubPackageMetaValue } from '../types'
import type { AutoRoutes } from '../types/routes'
import type { HmrProfileProvenance } from '../utils/hmrProfile/provenance'
import type { ScanWxmlResult } from '../wxml'
import type { WxmlDependencyRegistry } from '../wxml/processing/registry'
import type { LocalAutoImportMatch } from './autoImport/types'
import type { NamedAutoRoute } from './autoRoutesPlugin/types'
import type { LoadConfigResult, PackageInfo } from './config/types'
import type { NativeWatchBridge } from './watch/nativeWatch'
import type { SidecarWatcher, WatcherInstance } from './watcher/types'
import process from 'node:process'
import PQueue from 'p-queue'
import { FileCache } from '../cache'
import { getOutputExtensions } from '../defaults'
import { resolveMultiPlatformConfig } from '../multiPlatform'
import { DEFAULT_MP_PLATFORM } from '../platform'
import { createAutoRoutesArtifacts, createEmptyAutoRoutesSnapshot } from './autoRoutesPlugin/service/shared'

interface AutoRoutesCandidateState {
  base: string
  files: Set<string>
  hasScript: boolean
  hasTemplate: boolean
  jsonPath?: string
}

interface VueEntryStyleBindings {
  sources: string[]
  expressions?: string[]
}

interface LibEntryState {
  name: string
  input: string
  outputBase: string
  relativeBase: string
}

function createDefaultLoadConfigResult(): LoadConfigResult {
  return {
    config: {},
    loadOptions: {
      cwd: process.cwd(),
      isDev: false,
      mode: 'development',
      emitDefaultAutoImportOutputs: true,
    },
    aliasEntries: [],
    outputExtensions: getOutputExtensions(DEFAULT_MP_PLATFORM),
    packageJson: {},
    relativeSrcRoot: p => p,
    cwd: process.cwd(),
    isDev: false,
    mode: 'development',
    emitDefaultAutoImportOutputs: true,
    projectConfig: {},
    projectConfigPath: undefined,
    projectPrivateConfig: {},
    projectPrivateConfigPath: undefined,
    mpDistRoot: '',
    multiPlatform: resolveMultiPlatformConfig(false),
    weappLib: undefined,
    weappLibOutputMap: undefined,
    packageJsonPath: '',
    platform: DEFAULT_MP_PLATFORM,
    srcRoot: '',
    configFilePath: undefined,
    configFileDependencies: [],
    weappWeb: undefined,
    configMergeInfo: undefined,
  }
}

function createDefaultPackageInfo(): PackageInfo {
  return {
    name: '',
    version: undefined,
    rootPath: '',
    packageJsonPath: '',
    packageJson: {},
  }
}

function createDefaultPackageManager(): DetectResult {
  return {
    agent: 'npm',
    name: 'npm',
  }
}

export interface RuntimeState {
  wxmlProcessing: WxmlDependencyRegistry
  glassEasel: {
    analysisByOwner: Map<string, GlassEaselAnalysisFact>
    warnedDiagnostics: Set<string>
    silent: boolean
  }
  autoRoutes: {
    routes: AutoRoutes
    namedRoutes: NamedAutoRoute[]
    serialized: string
    moduleCode: string
    namedModuleCode: string
    signature: string
    topologyKey: string
    typedDefinition: string
    pageDeclarationDependencies: Map<string, Set<string>>
    pageDeclarationFingerprints: Map<string, string>
    usesOpaquePageDeclarationResolver: boolean
    pageSourceFiles: Set<string>
    namedRouteSourceFiles: Set<string>
    watchFiles: Set<string>
    watchDirs: Set<string>
    dirty: boolean
    initialized: boolean
    candidates: Map<string, AutoRoutesCandidateState>
    needsFullRescan: boolean
    loadingAppConfig: boolean
  }
  autoImport: {
    registry: Map<string, LocalAutoImportMatch>
    normalizedLocalComponents: Map<string, LocalAutoImportMatch>
    resolvedResolverComponents: Map<string, string>
    matcher?: (input: string) => boolean
    matcherKey: string
    preparedGlobsKey?: string
    version: number
    pendingEntriesByImporter: Map<string, Set<string>>
  }
  build: {
    queue: PQueue
    npmBuilt: boolean
    independent: {
      outputs: Map<string, RolldownOutput>
      watchFiles: Map<string, Set<string>>
      watchListeners: Set<(files: string[]) => void>
      pendingOutputs: Promise<RolldownOutput>[]
    }
    output: {
      emittedSource: Map<string, string>
      /** 仅 analyze 启用，保留转为 asset 的 chunk 模块来源。 */
      analysisChunks?: Map<string, OutputChunk>
      /** 仅分析时记录原生异步入口，不向打包器注入同步依赖。 */
      analysisNativeImports?: Map<string, string[]>
      wevuInternalRuntimeFileName?: string
      wevuInternalRuntimeFileNames?: Map<string, string>
    }
    hmr: {
      componentPageStyleOptions: Map<string, ComponentStyleOptions>
      loadedEntrySet: Set<string>
      dirtyEntrySet: Set<string>
      dirtyEntryReasons: Map<string, 'direct' | 'dependency' | 'metadata'>
      resolvedEntryMap: Map<string, ResolvedId>
      externalComponentEntryMap: Map<string, string>
      entriesMap: Map<string, Entry | undefined>
      vueEntryHasTemplate: Map<string, boolean>
      vueEntrySfcSignatures: Map<string, VueSfcBlockSignatures>
      /** 当前编译 generation 的模板注册签名，只随成功快照交付为基线。 */
      templateRegistrationSignatures?: Map<string, string | undefined>
      vueEntryStyleBindings: Map<string, VueEntryStyleBindings>
      /** 编译 provider 内容签名；key 为入口，value 的 key 为 provider 名称。 */
      vueEntryContentSignatures?: Map<string, Readonly<Record<string, string>>>
      vueEntryTemplateContentSignatures?: Map<string, Readonly<Record<string, string>>>
      vueEntryScriptContentSignatures?: Map<string, Readonly<Record<string, string>>>
      vueEntryTailwindContentSignatures: Map<string, string>
      vueEntryTailwindTemplateContentSignatures: Map<string, string>
      vueEntryTailwindScriptContentSignatures: Map<string, string>
      appEntryAutoRoutesSignature?: string
      dirtyVueEntryIds: Set<string>
      /** 当前构建是否为已有输出的后续发布，不依赖单文件诊断事件。 */
      isRebuild: boolean
      /** 当前快照从根入口重建可达图；完整发布后才撤销旧产物。 */
      fullEntryScan?: boolean
      /** 当前快照已清空输出缓存并重发全部资源，不要求重新扫描入口拓扑。 */
      fullSnapshotOutput: boolean
      didEmitAllEntries: boolean
      lastHmrEntryIds: Set<string>
      lastEmittedEntryIds: Set<string>
      lastEmittedChunkFileNames: Set<string>
      forceEmitUnchangedChunks: boolean
      forceFullSharedChunkRefresh: boolean
      sharedChunkSourceModuleIds: Set<string>
      recentProfiles: Array<{
        timestamp?: string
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
      }>
      profile: HmrProfileProvenance & {
        eventId?: string
        event?: ChangeEvent
        file?: string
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
    }
  }
  json: {
    cache: FileCache<any>
    emittedSource: Map<string, string>
  }
  asset: {
    emittedBuffer: Map<string, Buffer>
    scopedSlotGenerics: Map<string, Set<string>>
  }
  css: {
    importerToDependencies: Map<string, Set<string>>
    dependencyToImporters: Map<string, Set<string>>
    transformedSidecarSource: Map<string, { code: string, diskSource: string }>
    emittedSource: Map<string, string>
    sidecarImports: Set<string>
    sidecarImportsByOwner: Map<string, Set<string>>
  }
  watcher: {
    rollupWatcherMap: Map<string, WatcherInstance>
    sidecarWatcherMap: Map<string, SidecarWatcher>
    sidecarDirtyFiles: Map<string, 'json-sidecar' | 'style-sidecar' | 'sidecar-direct'>
    /** 宿主 Vite watcher 接管时提供给发现型插件的原生事件桥。 */
    nativeWatch?: NativeWatchBridge
  }
  wxml: {
    depsMap: Map<string, Set<string>>
    importerMap: Map<string, Set<string>>
    depKindMap: Map<string, Map<string, Set<'template-import' | 'template-include' | 'script-module' | 'unknown'>>>
    tokenMap: Map<string, ScanWxmlResult>
    componentsMap: Map<string, ComponentsMap>
    aggregatedComponentsMap: Map<string, ComponentsMap>
    templatePathMap: Map<string, string>
    cache: FileCache<ScanWxmlResult>
    emittedCode: Map<string, string>
  }
  scan: {
    mainPackageStyleEntries?: StyleEntry[]
    subPackageMap: Map<string, SubPackageMetaValue>
    independentSubPackageMap: Map<string, SubPackageMetaValue>
    warnedMessages: Set<string>
    appEntry?: AppEntry
    pluginJson?: PluginJson
    pluginJsonPath?: string
    isDirty: boolean
    independentDirtyRoots: Set<string>
  }
  lib: {
    enabled: boolean
    entries: Map<string, LibEntryState>
  }
  config: {
    packageInfo: PackageInfo
    defineEnv: Record<string, any>
    importMetaEnvDefineOverride?: Record<string, any>
    packageManager: DetectResult
    options: LoadConfigResult
  }
}

export function createRuntimeState(): RuntimeState {
  const emptyAutoRoutesSnapshot = createEmptyAutoRoutesSnapshot()
  const emptyAutoRoutesArtifacts = createAutoRoutesArtifacts(emptyAutoRoutesSnapshot)
  return {
    wxmlProcessing: { dependencies: new Map(), pending: new Map(), failed: new Map(), references: new Map(), listeners: new Set() },
    glassEasel: {
      analysisByOwner: new Map<string, GlassEaselAnalysisFact>(),
      warnedDiagnostics: new Set<string>(),
      silent: false,
    },
    autoRoutes: {
      routes: emptyAutoRoutesSnapshot,
      namedRoutes: [],
      serialized: emptyAutoRoutesArtifacts.serialized,
      moduleCode: emptyAutoRoutesArtifacts.moduleCode,
      namedModuleCode: emptyAutoRoutesArtifacts.namedModuleCode,
      signature: emptyAutoRoutesArtifacts.signature,
      topologyKey: '',
      typedDefinition: '',
      pageDeclarationDependencies: new Map<string, Set<string>>(),
      pageDeclarationFingerprints: new Map<string, string>(),
      usesOpaquePageDeclarationResolver: false,
      pageSourceFiles: new Set<string>(),
      namedRouteSourceFiles: new Set<string>(),
      watchFiles: new Set<string>(),
      watchDirs: new Set<string>(),
      dirty: true,
      initialized: false,
      candidates: new Map<string, AutoRoutesCandidateState>(),
      needsFullRescan: true,
      loadingAppConfig: false,
    },
    autoImport: {
      registry: new Map<string, LocalAutoImportMatch>(),
      normalizedLocalComponents: new Map<string, LocalAutoImportMatch>(),
      resolvedResolverComponents: new Map<string, string>(),
      matcherKey: '',
      preparedGlobsKey: undefined,
      version: 0,
      pendingEntriesByImporter: new Map<string, Set<string>>(),
    },
    build: {
      queue: new PQueue({ autoStart: false }),
      npmBuilt: false,
      independent: {
        outputs: new Map<string, RolldownOutput>(),
        watchFiles: new Map<string, Set<string>>(),
        watchListeners: new Set<(files: string[]) => void>(),
        pendingOutputs: [],
      },
      output: {
        emittedSource: new Map<string, string>(),
        wevuInternalRuntimeFileName: undefined,
        wevuInternalRuntimeFileNames: new Map<string, string>(),
      },
      hmr: {
        componentPageStyleOptions: new Map<string, ComponentStyleOptions>(),
        loadedEntrySet: new Set<string>(),
        dirtyEntrySet: new Set<string>(),
        dirtyEntryReasons: new Map<string, 'direct' | 'dependency' | 'metadata'>(),
        resolvedEntryMap: new Map<string, ResolvedId>(),
        externalComponentEntryMap: new Map<string, string>(),
        entriesMap: new Map<string, Entry | undefined>(),
        vueEntryHasTemplate: new Map<string, boolean>(),
        vueEntrySfcSignatures: new Map<string, VueSfcBlockSignatures>(),
        vueEntryStyleBindings: new Map<string, VueEntryStyleBindings>(),
        vueEntryContentSignatures: new Map<string, Readonly<Record<string, string>>>(),
        vueEntryTemplateContentSignatures: new Map<string, Readonly<Record<string, string>>>(),
        vueEntryScriptContentSignatures: new Map<string, Readonly<Record<string, string>>>(),
        vueEntryTailwindContentSignatures: new Map<string, string>(),
        vueEntryTailwindTemplateContentSignatures: new Map<string, string>(),
        vueEntryTailwindScriptContentSignatures: new Map<string, string>(),
        appEntryAutoRoutesSignature: undefined,
        dirtyVueEntryIds: new Set<string>(),
        isRebuild: false,
        fullSnapshotOutput: false,
        didEmitAllEntries: false,
        lastHmrEntryIds: new Set<string>(),
        lastEmittedEntryIds: new Set<string>(),
        lastEmittedChunkFileNames: new Set<string>(),
        forceEmitUnchangedChunks: true,
        forceFullSharedChunkRefresh: false,
        sharedChunkSourceModuleIds: new Set<string>(),
        recentProfiles: [],
        profile: {},
      },
    },
    json: {
      cache: new FileCache<any>(),
      emittedSource: new Map<string, string>(),
    },
    asset: {
      emittedBuffer: new Map<string, Buffer>(),
      scopedSlotGenerics: new Map<string, Set<string>>(),
    },
    css: {
      importerToDependencies: new Map<string, Set<string>>(),
      dependencyToImporters: new Map<string, Set<string>>(),
      transformedSidecarSource: new Map<string, { code: string, diskSource: string }>(),
      emittedSource: new Map<string, string>(),
      sidecarImports: new Set<string>(),
      sidecarImportsByOwner: new Map<string, Set<string>>(),
    },
    watcher: {
      rollupWatcherMap: new Map<string, WatcherInstance>(),
      sidecarWatcherMap: new Map<string, SidecarWatcher>(),
      sidecarDirtyFiles: new Map<string, 'json-sidecar' | 'style-sidecar' | 'sidecar-direct'>(),
    },
    wxml: {
      depsMap: new Map<string, Set<string>>(),
      importerMap: new Map<string, Set<string>>(),
      depKindMap: new Map<string, Map<string, Set<'template-import' | 'template-include' | 'script-module' | 'unknown'>>>(),
      tokenMap: new Map<string, ScanWxmlResult>(),
      componentsMap: new Map<string, ComponentsMap>(),
      aggregatedComponentsMap: new Map<string, ComponentsMap>(),
      templatePathMap: new Map<string, string>(),
      cache: new FileCache<ScanWxmlResult>(),
      emittedCode: new Map<string, string>(),
    },
    scan: {
      mainPackageStyleEntries: undefined,
      subPackageMap: new Map<string, SubPackageMetaValue>(),
      independentSubPackageMap: new Map<string, SubPackageMetaValue>(),
      warnedMessages: new Set<string>(),
      isDirty: true,
      independentDirtyRoots: new Set<string>(),
      pluginJsonPath: undefined,
    },
    lib: {
      enabled: false,
      entries: new Map<string, LibEntryState>(),
    },
    config: {
      packageInfo: createDefaultPackageInfo(),
      defineEnv: {},
      importMetaEnvDefineOverride: undefined,
      packageManager: createDefaultPackageManager(),
      options: createDefaultLoadConfigResult(),
    },
  }
}
