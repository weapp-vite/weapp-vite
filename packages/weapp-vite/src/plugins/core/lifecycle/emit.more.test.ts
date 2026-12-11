import type { OutputBundle, OutputChunk } from 'rolldown'
import path from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { eachMapping, originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import {
  APP_PRELUDE_CHUNK_MARKER,
  APP_PRELUDE_GUARD_KEY,
  APP_PRELUDE_REQUIRE_MARKER,
  REQUEST_GLOBAL_ACTUALS_KEY,
  REQUEST_GLOBAL_BUNDLE_HOST_REF,
  REQUEST_GLOBAL_BUNDLE_MARKER,
  REQUEST_GLOBAL_CHUNK_HOST_REF,
  REQUEST_GLOBAL_CHUNK_MODULE_REF,
  REQUEST_GLOBAL_EXPOSE_HELPER,
  REQUEST_GLOBAL_INSTALLER_HOST_REF,
  REQUEST_GLOBAL_INSTALLER_MARKER,
  REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER,
  REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER,
  REQUEST_GLOBAL_PRELUDE_MARKER,
  REQUEST_GLOBAL_SYNTHETIC_EXPORT_NAME,
  REQUEST_GLOBAL_USABLE_CONSTRUCTOR_HELPER,
} from '@weapp-core/constants'
import MagicString from 'magic-string'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FULL_REQUEST_GLOBAL_TARGETS } from '../../../runtime/config/internal/injectRequestGlobals'
import { WEB_RUNTIME_INJECT_RESOLVED_ID } from '../../../runtime/config/internal/injectRequestGlobals/nativeInject'
import { createRuntimeState } from '../../../runtime/runtimeState'
import { createGenerateBundleHook, createRenderStartHook } from './emit'
import { collectActiveHmrImportedChunkIds, createSubPackageMatcher, shouldWarmupBundleScriptAnalysis } from './emit/generate'
import { resolveRequestGlobalsEagerTargets, resolveRequestGlobalsExportName, resolveRequestGlobalsInstallerName } from './emit/requestGlobals'

const readFileMock = vi.hoisted(() => vi.fn(async () => 'globalThis.__probe = (globalThis.__probe || 0) + 1'))
const transformWithOxcMock = vi.hoisted(() => vi.fn(async (code: string) => ({ code })))
const applySharedChunkStrategyMock = vi.hoisted(() => vi.fn())
const applyRuntimeChunkLocalizationMock = vi.hoisted(() => vi.fn())
const applyVendorChunkLocalizationMock = vi.hoisted(() => vi.fn())
const emitWxmlAssetsWithCacheMock = vi.hoisted(() => vi.fn())
const emitJsonAssetsMock = vi.hoisted(() => vi.fn())
const createBundleChunkSnapshotMock = vi.hoisted(() => vi.fn((bundle: Record<string, any>) => ({
  chunks: new Map(
    Object.entries(bundle)
      .filter(([, output]) => output?.type === 'chunk')
      .map(([key, output]) => [key, output]),
  ),
})))
const filterPluginBundleOutputsMock = vi.hoisted(() => vi.fn())
const formatBytesMock = vi.hoisted(() => vi.fn((value: number) => `${value}B`))
const refreshPartialSharedChunkImportersMock = vi.hoisted(() => vi.fn())
const refreshSharedChunkImportersMock = vi.hoisted(() => vi.fn())
const removeImplicitPagePreloadsMock = vi.hoisted(() => vi.fn())
const rewriteWevuInternalRuntimeImportsMock = vi.hoisted(() => vi.fn())
const syncChunkImportsFromRequireCallsMock = vi.hoisted(() => vi.fn())
const emitStyleSidecarAssetMock = vi.hoisted(() => vi.fn(async () => true))
const loggerInfoMock = vi.hoisted(() => vi.fn())
const loggerWarnMock = vi.hoisted(() => vi.fn())
const FULL_REQUEST_GLOBAL_TARGETS_LITERAL = JSON.stringify(FULL_REQUEST_GLOBAL_TARGETS)

vi.mock('../../../runtime/chunkStrategy', () => ({
  DEFAULT_SHARED_CHUNK_STRATEGY: 'copy',
  applySharedChunkStrategy: applySharedChunkStrategyMock,
  applyRuntimeChunkLocalization: applyRuntimeChunkLocalizationMock,
  applyVendorChunkLocalization: applyVendorChunkLocalizationMock,
}))

vi.mock('node:fs/promises', () => ({
  readFile: readFileMock,
}))

vi.mock('vite', () => ({
  transformWithOxc: transformWithOxcMock,
}))

vi.mock('../../utils/wxmlEmit', () => ({
  emitWxmlAssetsWithCache: emitWxmlAssetsWithCacheMock,
}))

vi.mock('../../css', () => ({
  emitStyleSidecarAsset: emitStyleSidecarAssetMock,
}))

vi.mock('../helpers', () => ({
  createBundleChunkSnapshot: createBundleChunkSnapshotMock,
  emitJsonAssets: emitJsonAssetsMock,
  filterPluginBundleOutputs: filterPluginBundleOutputsMock,
  formatBytes: formatBytesMock,
  refreshPartialSharedChunkImporters: refreshPartialSharedChunkImportersMock,
  refreshSharedChunkImporters: refreshSharedChunkImportersMock,
  removeImplicitPagePreloads: removeImplicitPagePreloadsMock,
  rewriteWevuInternalRuntimeImports: rewriteWevuInternalRuntimeImportsMock,
  stabilizeWevuRuntimeChunkAccess: vi.fn(),
  syncChunkImportsFromRequireCalls: syncChunkImportsFromRequireCallsMock,
}))

vi.mock('../../../logger', () => ({
  default: {
    info: loggerInfoMock,
    warn: loggerWarnMock,
  },
}))

function createState(overrides: Record<string, any> = {}) {
  const state = {
    ctx: {
      runtimeState: createRuntimeState(),
      scanService: {
        subPackageMap: new Map(),
      },
      configService: {
        isDev: false,
        platform: 'weapp',
        outDir: '/project/dist',
        absolutePluginOutputRoot: '/project/dist/plugin',
        absolutePluginRoot: '/project/plugin',
        packageJson: {
          dependencies: {},
        },
        weappViteConfig: {},
        relativeAbsoluteSrcRoot: (id: string) => id,
      },
    },
    subPackageMeta: {
      subPackage: {
        root: 'pkg',
      },
    },
    entriesMap: new Map(),
    watchFilesSnapshot: [],
    hmrState: {
      didEmitAllEntries: false,
      hasBuiltOnce: false,
    },
    hmrSharedChunksMode: 'auto',
    hmrSharedChunkImporters: new Map(),
    jsonEmitFilesMap: new Map(),
    pendingJsonEmitFilesMap: new Map(),
  } as any

  return {
    ...state,
    ...overrides,
    ctx: {
      ...state.ctx,
      ...(overrides.ctx ?? {}),
      configService: {
        ...state.ctx.configService,
        ...(overrides.ctx?.configService ?? {}),
      },
      scanService: {
        ...state.ctx.scanService,
        ...(overrides.ctx?.scanService ?? {}),
      },
      runtimeState: {
        ...state.ctx.runtimeState,
        ...(overrides.ctx?.runtimeState ?? {}),
      },
    },
    hmrState: {
      ...state.hmrState,
      ...(overrides.hmrState ?? {}),
    },
  }
}

function createBundleAssetEmitter(bundle: Record<string, any>) {
  return (asset: any) => {
    bundle[asset.fileName] = {
      ...asset,
      fileName: asset.fileName,
    }
  }
}

describe('core lifecycle emit hook extra branches', () => {
  it('distinguishes the public request globals installer from its internal target helper', () => {
    const code = [
      'function installSingleTarget(host,target){if(target==="fetch")host.fetch=fetch;if(target==="Headers")host.Headers=Headers;if(target==="Request")host.Request=Request;if(target==="Response")host.Response=Response;if(target==="TextEncoder")host.TextEncoder=TextEncoder;if(target==="TextDecoder")host.TextDecoder=TextDecoder;if(target==="AbortController")host.AbortController=AbortController;if(target==="AbortSignal")host.AbortSignal=AbortSignal;if(target==="XMLHttpRequest")host.XMLHttpRequest=XMLHttpRequest;if(target==="WebSocket")host.WebSocket=WebSocket}',
      'function installWebRuntimeGlobals(options={}){const targets=resolveInstallTargets(options.targets??["fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest","WebSocket"]);for(const target of targets)installSingleTarget(globalThis,target);return globalThis}',
      'Object.defineProperty(exports,"installWebRuntimeGlobals",{enumerable:true,get:function(){return installWebRuntimeGlobals}})',
    ].join(';')

    expect(resolveRequestGlobalsInstallerName(code)).toBe('installWebRuntimeGlobals')
    expect(resolveRequestGlobalsExportName(code)).toBe('installWebRuntimeGlobals')
  })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('matches subpackage roots with stable order and cached misses', () => {
    const matchSubPackage = createSubPackageMatcher(['pkg', 'pkg-a'])

    expect(matchSubPackage('pkg')).toBe('pkg')
    expect(matchSubPackage('pkg-a/pages/a.js')).toBe('pkg-a')
    expect(matchSubPackage('pkg-extra/pages/a.js')).toBeUndefined()
    expect(matchSubPackage('pkg-extra/pages/a.js')).toBeUndefined()
  })

  it('collects active hmr imports without including inactive entry imports', () => {
    const importedChunkIds = collectActiveHmrImportedChunkIds({
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        facadeModuleId: 'pages/index/index.ts',
        imports: ['../../common.js'],
        dynamicImports: ['../../weapp-vendors/runtime.js'],
      },
      'pages/other/index.js': {
        type: 'chunk',
        fileName: 'pages/other/index.js',
        facadeModuleId: 'pages/other/index.ts',
        imports: ['../../inactive.js'],
        dynamicImports: [],
      },
    } as any, new Set(['pages/index/index.ts']))

    expect(importedChunkIds).toEqual(new Set([
      'common.js',
      'weapp-vendors/runtime.js',
    ]))
  })

  it('warms bundle script analysis only when a follow-up rewrite consumes it', () => {
    expect(shouldWarmupBundleScriptAnalysis({
      rewritesBundleNpmImports: false,
      hasNpmBuildCandidateDependencies: false,
      hasLocalRootNpmRewriteTargets: false,
      hasPlatformApiRewrite: false,
    })).toBe(false)

    expect(shouldWarmupBundleScriptAnalysis({
      rewritesBundleNpmImports: false,
      hasNpmBuildCandidateDependencies: false,
      hasLocalRootNpmRewriteTargets: true,
      hasPlatformApiRewrite: false,
    })).toBe(true)

    expect(shouldWarmupBundleScriptAnalysis({
      rewritesBundleNpmImports: false,
      hasNpmBuildCandidateDependencies: false,
      hasLocalRootNpmRewriteTargets: false,
      hasPlatformApiRewrite: true,
    })).toBe(true)

    expect(shouldWarmupBundleScriptAnalysis({
      rewritesBundleNpmImports: true,
      hasNpmBuildCandidateDependencies: true,
      hasLocalRootNpmRewriteTargets: true,
      hasPlatformApiRewrite: true,
    })).toBe(false)
  })

  it('creates renderStart runtime without forwarding module dependencies as watch files', async () => {
    emitWxmlAssetsWithCacheMock.mockImplementationOnce(({ runtime }) => {
      runtime.addWatchFile?.('foo\\\\bar//main.wxml')
      runtime.emitFile({ type: 'asset', fileName: 'a.wxml', source: '<view />' })
      return ['cached/watch/a.wxml']
    })

    const state = createState()
    const addWatchFile = vi.fn()
    const emitFile = vi.fn()
    const hook = createRenderStartHook(state)

    await hook.call({
      addWatchFile,
      emitFile,
    })

    expect(emitJsonAssetsMock).toHaveBeenCalledTimes(1)
    expect(addWatchFile).not.toHaveBeenCalled()
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'a.wxml',
      source: '<view />',
    })
    expect(state.watchFilesSnapshot).toEqual(['cached/watch/a.wxml'])
  })

  it('skips app prelude scanning when no prelude source or request globals prelude is enabled', async () => {
    const state = createState({
      subPackageMeta: null,
      ctx: {
        scanService: {
          subPackageMap: new Map(),
          appEntry: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(readFileMock).not.toHaveBeenCalled()
    expect(bundle['app.js'].code).toBe('App({})')
  })

  it('narrows wxml emit targets during incremental hmr renderStart', async () => {
    const state = createState({
      entriesMap: new Map([
        ['pages/hmr/index', {
          templatePath: '/project/src/pages/hmr/index.wxml',
        }],
      ]),
      ctx: {
        configService: {
          isDev: true,
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        runtimeState: {
          build: {
            hmr: {
              profile: {
                file: '/project/src/pages/hmr/index.wxml',
              },
            },
          },
          wxml: {
            emittedCode: new Map(),
          },
        },
      },
      hmrState: {
        hasBuiltOnce: true,
        didEmitAllEntries: false,
        lastHmrEntryIds: new Set(['/project/src/pages/hmr/index.ts']),
      },
    })
    const hook = createRenderStartHook(state)

    await hook.call({ emitFile: vi.fn() })

    expect(emitWxmlAssetsWithCacheMock).toHaveBeenCalledWith(
      expect.objectContaining({
        targetIds: new Set(['/project/src/pages/hmr/index.wxml']),
      }),
    )
  })

  it.each([
    { files: ['/project/src/pages/hmr/index.wxss', '/project/src/pages/other/index.css'] },
    { files: [] },
  ])('emits only the current style plan despite stale script diagnostics ($files)', async ({ files }) => {
    const state = createState({
      ctx: {
        configService: {
          isDev: true,
          packageJson: {
            dependencies: {},
          },
          platform: 'weapp',
          weappViteConfig: {},
        },
        scanService: {
          subPackageMap: new Map(),
        },
        runtimeState: {
          build: {
            hmr: {
              profile: {
                file: '/project/src/pages/hmr/index.ts',
                dirtyReasonSummary: ['style-sidecar:1'],
              },
            },
          },
          wxml: {
            emittedCode: new Map(),
          },
        },
      },
      hmrState: {
        styleSidecarFiles: new Set(files),
        hasBuiltOnce: true,
        didEmitAllEntries: false,
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const emitFile = vi.fn()
    const bundle = {}

    await hook.call({ emitFile }, {}, bundle)

    expect(emitStyleSidecarAssetMock).toHaveBeenCalledTimes(files.length)
    for (const file of files) {
      expect(emitStyleSidecarAssetMock).toHaveBeenCalledWith(
        state.ctx,
        expect.objectContaining({ emitFile }),
        bundle,
        file,
        undefined,
      )
    }
  })

  it('returns early for plugin builds after filtering outputs', async () => {
    const state = createState()
    const hook = createGenerateBundleHook(state, true)
    const bundle = {
      'plugin/index.js': {
        type: 'chunk',
        fileName: 'plugin/index.js',
        code: 'module.exports = 1',
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'module.exports = 2',
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(filterPluginBundleOutputsMock).toHaveBeenCalledWith(bundle, state.ctx.configService)
    expect(removeImplicitPagePreloadsMock).not.toHaveBeenCalled()
    expect(state.hmrState.hasBuiltOnce).toBe(true)
  })

  it('drops graph-only chunks during metadata-only dev hmr', async () => {
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        configService: {
          isDev: true,
          weappViteConfig: { hmr: { runtime: 'stateful-experimental' } },
        },
      },
      hmrState: {
        hasBuiltOnce: true,
        skipSharedChunkRefresh: true,
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'Object.defineProperty(exports, "onlyFresh", { get: function() { return onlyFresh } })',
        imports: [],
        dynamicImports: [],
      },
      'pages/hmr/index.json': {
        type: 'asset',
        fileName: 'pages/hmr/index.json',
        source: '{}',
      },
      'pages/hmr/index.wxml': {
        type: 'asset',
        fileName: 'pages/hmr/index.wxml',
        source: '<view />',
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['common.js']).toBeUndefined()
    expect(bundle['pages/hmr/index.json']).toBeDefined()
    expect(bundle['pages/hmr/index.wxml']).toBeDefined()
    expect(refreshSharedChunkImportersMock).not.toHaveBeenCalled()
    expect(refreshPartialSharedChunkImportersMock).not.toHaveBeenCalled()
    expect(applySharedChunkStrategyMock).not.toHaveBeenCalled()
  })

  it('drops incomplete stable shared chunks during partial dev hmr rebuilds', async () => {
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        configService: {
          isDev: true,
        },
      },
      hmrState: {
        didEmitAllEntries: false,
        hasBuiltOnce: true,
        lastEmittedEntryIds: new Set(['pages/hmr/index.ts']),
      },
      hmrSharedChunkImporters: new Map([
        ['common.js', new Set(['app.ts', 'pages/hmr/index.ts'])],
        ['weapp-vendors/wevu-src.js', new Set(['pages/runtime/index.ts', 'pages/hmr/index.ts'])],
      ]),
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'pages/hmr/index.js': {
        type: 'chunk',
        fileName: 'pages/hmr/index.js',
        code: 'exports.default = {}',
        imports: ['../../common.js'],
        dynamicImports: [],
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'Object.defineProperty(exports, "initStoreManager", { get: function() { return initStoreManager } })',
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/wevu-src.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/wevu-src.js',
        code: 'Object.defineProperty(exports, "T", { get: function() { return T } })',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['pages/hmr/index.js']).toBeDefined()
    expect(bundle['common.js']).toBeUndefined()
    expect(bundle['weapp-vendors/wevu-src.js']).toBeUndefined()
    expect(refreshPartialSharedChunkImportersMock).toHaveBeenCalledWith(
      bundle,
      state,
      state.hmrState.lastEmittedEntryIds,
    )
  })

  it('keeps infrastructure runtimes without emitting partial wevu vendors during hmr', async () => {
    const emittedChunkFileNames = new Set<string>()
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        runtimeState: {
          build: {
            hmr: {
              lastEmittedChunkFileNames: emittedChunkFileNames,
            },
          },
        },
        configService: {
          isDev: true,
        },
      },
      hmrState: {
        didEmitAllEntries: false,
        hasBuiltOnce: true,
        lastEmittedEntryIds: new Set(['pages/index/index.ts']),
        lastHmrEntryIds: new Set(['pages/index/index.ts']),
      },
      hmrSharedChunkImporters: new Map([
        ['weapp-vendors/weapp-vite-runtime.js', new Set(['app.ts', 'pages/index/index.ts'])],
        ['weapp-vendors/request-globals-runtime.js', new Set(['app.ts', 'pages/index/index.ts'])],
        ['weapp-vendors/request-runtime.js', new Set(['app.ts', 'pages/index/index.ts'])],
        ['weapp-vendors/wevu-src.js', new Set(['app.ts', 'pages/index/index.ts'])],
      ]),
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        facadeModuleId: 'pages/index/index.ts',
        code: [
          'const layoutRuntime = require("../../weapp-vendors/weapp-vite-runtime.js")',
          'const requestGlobalsRuntime = require("../../weapp-vendors/request-globals-runtime.js")',
          'const requestRuntime = require("../../weapp-vendors/request-runtime.js")',
          'const wevu = require("../../weapp-vendors/wevu-src.js")',
        ].join('\n'),
        imports: [
          '../../weapp-vendors/weapp-vite-runtime.js',
          '../../weapp-vendors/request-globals-runtime.js',
          '../../weapp-vendors/request-runtime.js',
          '../../weapp-vendors/wevu-src.js',
        ],
        dynamicImports: [],
      },
      'weapp-vendors/weapp-vite-runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/weapp-vite-runtime.js',
        code: 'Object.defineProperty(exports, "setPageLayout", { get: function() { return setPageLayout } })',
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/request-globals-runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-globals-runtime.js',
        code: 'Object.defineProperty(exports, "install", { get: function() { return install } })',
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/request-runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-runtime.js',
        code: 'Object.defineProperty(exports, "request", { get: function() { return request } })',
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/wevu-src.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/wevu-src.js',
        code: 'Object.defineProperty(exports, "createApp", { get: function() { return createApp } })',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['pages/index/index.js']).toBeDefined()
    expect(bundle['weapp-vendors/weapp-vite-runtime.js']).toBeDefined()
    expect(bundle['weapp-vendors/request-globals-runtime.js']).toBeDefined()
    expect(bundle['weapp-vendors/request-runtime.js']).toBeDefined()
    expect(bundle['weapp-vendors/wevu-src.js']).toBeUndefined()
    expect(emittedChunkFileNames.has('weapp-vendors/weapp-vite-runtime.js')).toBe(true)
    expect(emittedChunkFileNames.has('weapp-vendors/request-globals-runtime.js')).toBe(true)
    expect(emittedChunkFileNames.has('weapp-vendors/request-runtime.js')).toBe(true)
    expect(emittedChunkFileNames.has('weapp-vendors/wevu-src.js')).toBe(false)
  })

  it('keeps stable shared chunks when all known importers are emitted in dev hmr', async () => {
    const emittedEntryIds = new Set(['pages/runtime/index.ts', 'pages/hmr/index.ts'])
    const emittedChunkFileNames = new Set<string>()
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        runtimeState: {
          build: {
            hmr: {
              lastEmittedChunkFileNames: emittedChunkFileNames,
            },
          },
        },
        configService: {
          isDev: true,
        },
      },
      hmrState: {
        didEmitAllEntries: false,
        hasBuiltOnce: true,
        lastEmittedEntryIds: emittedEntryIds,
      },
      hmrSharedChunkImporters: new Map([
        ['weapp-vendors/wevu-src.js', new Set(emittedEntryIds)],
      ]),
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'weapp-vendors/wevu-src.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/wevu-src.js',
        code: 'Object.defineProperty(exports, "Fn", { get: function() { return Fn } })',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['weapp-vendors/wevu-src.js']).toBeDefined()
    expect(emittedChunkFileNames.has('weapp-vendors/wevu-src.js')).toBe(true)
  })

  it.each([
    { bundledDev: false, metadataOnly: false },
    { bundledDev: false, metadataOnly: true },
    { bundledDev: true, metadataOnly: false },
    { bundledDev: true, metadataOnly: true },
  ].flatMap(options => [false, true].map(forceFullSharedChunkRefresh => ({
    ...options,
    forceFullSharedChunkRefresh,
  }))))('uses native bundle ownership instead of classic event pruning ($bundledDev/$metadataOnly/$forceFullSharedChunkRefresh)', async ({ bundledDev, metadataOnly, forceFullSharedChunkRefresh }) => {
    const state = createState({
      subPackageMeta: undefined,
      resolvedConfig: { experimental: { bundledDev } },
      ctx: {
        configService: { isDev: true },
        runtimeState: { build: { hmr: {
          forceFullSharedChunkRefresh,
          isRebuild: true,
          profile: { event: 'update' },
          lastEmittedChunkFileNames: new Set(['components/example.js']),
        } } },
      },
      hmrState: {
        didEmitAllEntries: false,
        hasBuiltOnce: true,
        lastEmittedEntryIds: new Set(['components/example.ts']),
        skipSharedChunkRefresh: metadataOnly,
      },
    })
    const bundle = Object.fromEntries(['app.js', 'components/example.js', 'common.js'].map(fileName => [fileName, {
      type: 'chunk',
      fileName,
      isEntry: fileName === 'app.js',
      code: 'exports.value = 1',
      imports: [],
      dynamicImports: [],
    }])) as any
    await createGenerateBundleHook(state, false).call({}, {}, bundle)
    expect(Boolean(bundle['app.js'])).toBe(true)
    expect(Boolean(bundle['common.js'])).toBe(bundledDev)
    expect(Boolean(bundle['components/example.js'])).toBe(true)
  })

  it('keeps shared chunks during full-entry dev hmr refreshes', async () => {
    const emittedChunkFileNames = new Set<string>(['app.js'])
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        runtimeState: {
          build: {
            hmr: {
              lastEmittedChunkFileNames: emittedChunkFileNames,
            },
          },
        },
        configService: {
          isDev: true,
        },
      },
      hmrState: {
        didEmitAllEntries: true,
        hasBuiltOnce: true,
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'exports.default = {}',
        imports: ['./common.js'],
        dynamicImports: [],
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'exports.shared = 1',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['app.js']).toBeDefined()
    expect(bundle['common.js']).toBeDefined()
    expect(emittedChunkFileNames.has('common.js')).toBe(true)
  })

  it('handles shared/runtime chunk diagnostics and watcher service watch files', async () => {
    applySharedChunkStrategyMock.mockImplementationOnce((_bundle, options) => {
      options.onDuplicate?.({
        sharedFileName: 'shared/common.js',
        retainedInMain: true,
        ignoredMainImporters: ['pages/index/index.js'],
        chunkBytes: 120,
        redundantBytes: 240,
        duplicates: [
          {
            fileName: 'pkg-a/pages/a.js',
            importers: ['pkg-a/pages/a.js'],
          },
          {
            fileName: 'pkg-b/pages/b.js',
            importers: ['pkg-b/pages/b.js', 'pkg-b/pages/c.js'],
          },
        ],
      })
      // 分包 chunk 被其他分包引用后复制：不是主包保留，不能提示「同时被主包引用」
      options.onDuplicate?.({
        sharedFileName: 'pkg-a/common.js',
        retainedInMain: false,
        sourceRoot: 'pkg-a',
        duplicates: [
          {
            fileName: 'pkg-b/weapp-shared/pkg-a.common.js',
            importers: ['pkg-b/pages/b.js'],
          },
        ],
      })
      options.onFallback?.({
        reason: 'main-package',
        importers: ['pkg-a/pages/a.js', 'pages/index/index.js'],
        sharedFileName: 'missing.js',
        finalFileName: 'common.js',
      })
      options.onFallback?.({
        reason: 'main-only',
        importers: ['pages/index/index.js'],
        sharedFileName: 'missing.js',
        finalFileName: 'common.js',
      })
    })

    applyRuntimeChunkLocalizationMock.mockImplementationOnce((_bundle, options) => {
      options.onDuplicate?.({
        runtimeFileName: 'runtime.js',
        duplicates: [
          {
            fileName: 'pkg-b/pages/b.js',
            importers: ['pkg-b/pages/b.js'],
          },
        ],
      })
    })

    const watchFiles = vi.fn()
    const getWatchFiles = vi.fn(async () => ['watch/from/watcher.js'])
    const state = createState({
      subPackageMeta: null,
      watchFilesSnapshot: ['watch/from/snapshot.js'],
      hmrState: {
        didEmitAllEntries: true,
        hasBuiltOnce: true,
      },
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['pkg-a', {}],
            ['pkg-b', {}],
          ]),
        },
        watcherService: {
          getRollupWatcher: vi.fn(() => ({
            getWatchFiles,
          })),
        },
        configService: {
          isDev: true,
          weappViteConfig: {
            chunks: {
              sharedStrategy: 'copy',
              logOptimization: true,
              duplicateWarningBytes: 100,
            },
            debug: {
              watchFiles,
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/', ''),
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'const n = 1',
        imports: [],
        dynamicImports: [],
        modules: {
          '/project/node_modules/.pnpm/pkg@1.0.0/node_modules/pkg/a.js': {},
          '/project/src/shared/util.ts': {},
          '\0virtual:shared': {},
        },
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(refreshSharedChunkImportersMock).toHaveBeenCalledWith(bundle, state)
    expect(applySharedChunkStrategyMock).toHaveBeenCalledTimes(1)
    expect(applyRuntimeChunkLocalizationMock).toHaveBeenCalledTimes(1)
    expect(loggerInfoMock).toHaveBeenCalled()
    expect(loggerWarnMock).toHaveBeenCalled()
    expect(loggerWarnMock.mock.calls.some(args => String(args[0]).includes('超过阈值'))).toBe(true)
    const duplicateWarnings = loggerWarnMock.mock.calls.map(args => String(args[0])).filter(message => message.startsWith('[分包] '))
    expect(duplicateWarnings.filter(message => message.includes('同时被主包引用'))).toEqual([
      expect.stringContaining('模块 shared/common.js 同时被主包引用'),
    ])
    expect(duplicateWarnings).toContainEqual(expect.stringContaining('分包 pkg-a 中的模块 pkg-a/common.js 被其他分包引用，已复制到 pkg-b'))
    expect(watchFiles).toHaveBeenCalledWith(['watch/from/watcher.js'], null)
    expect(state.hmrState.hasBuiltOnce).toBe(true)
    expect(state.watchFilesSnapshot).toEqual([])
    expect(removeImplicitPagePreloadsMock).toHaveBeenCalledTimes(1)
  })

  it('uses partial shared chunk importer refresh during hmr incremental builds', async () => {
    const state = createState({
      subPackageMeta: null,
      hmrState: {
        didEmitAllEntries: false,
        hasBuiltOnce: true,
        lastEmittedEntryIds: new Set(['pages/home/index.ts']),
      },
      ctx: {
        configService: {
          isDev: true,
          weappViteConfig: {
            chunks: {
              logOptimization: false,
            },
          },
        },
      },
    })

    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'module.exports = 1',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(refreshSharedChunkImportersMock).not.toHaveBeenCalled()
    expect(refreshPartialSharedChunkImportersMock).toHaveBeenCalledWith(
      bundle,
      state,
      state.hmrState.lastEmittedEntryIds,
    )
    expect(state.hmrState.hasBuiltOnce).toBe(true)
  })

  it('syncs textual page requires before pruning unchanged runtime vendors', async () => {
    const entryId = '/src/pages/home/index.ts'
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        configService: { isDev: true },
        runtimeState: {
          build: {
            hmr: {
              lastEmittedChunkFileNames: new Set<string>(),
            },
          },
        },
      },
      hmrState: {
        didEmitAllEntries: false,
        hasBuiltOnce: true,
        lastEmittedEntryIds: new Set([entryId]),
      },
      hmrSharedChunkImporters: new Map([
        ['weapp-vendors/wevu-runtime.js', new Set([entryId])],
      ]),
    })
    syncChunkImportsFromRequireCallsMock.mockImplementationOnce((bundle: Record<string, any>) => {
      bundle['pages/home/index.js'].imports = ['../../weapp-vendors/wevu-runtime.js']
    })
    const bundle = {
      'pages/home/index.js': {
        type: 'chunk',
        fileName: 'pages/home/index.js',
        facadeModuleId: entryId,
        code: 'require("../../weapp-vendors/wevu-runtime.js").createWevuComponent({})',
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/wevu-runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/wevu-runtime.js',
        code: 'exports.createWevuComponent = createWevuComponent',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await createGenerateBundleHook(state, false).call({}, {}, bundle)

    expect(syncChunkImportsFromRequireCallsMock).toHaveBeenCalledWith(bundle)
    expect(bundle['weapp-vendors/wevu-runtime.js']).toBeDefined()
  })

  it('falls back to watch file snapshot when watcher is unavailable', async () => {
    const watchFiles = vi.fn()
    const state = createState({
      watchFilesSnapshot: ['watch/from/snapshot.js'],
      ctx: {
        watcherService: {
          getRollupWatcher: vi.fn(() => undefined),
        },
        configService: {
          weappViteConfig: {
            debug: {
              watchFiles,
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)

    await hook.call({}, {}, {} as any)

    expect(watchFiles).toHaveBeenCalledWith(['watch/from/snapshot.js'], state.subPackageMeta)
    expect(state.watchFilesSnapshot).toEqual([])
  })

  it('rewrites alipay npm imports with edge cases and keeps parse fallback stable', async () => {
    const state = createState({
      ctx: {
        configService: {
          platform: 'alipay',
          packageJson: {
            dependencies: {
              foo: '^1.0.0',
            },
          },
          weappViteConfig: {
            npm: {
              include: ['foo'],
            },
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: [
          'const a = require(`foo/bar`)',
          'const b = require("plugin://demo/plugin")',
          'const c = require(`foo/' + '${' + 'name}`)',
          'const d = require("other/bar")',
          'const e = require("npm:foo/utils")',
          'wx.showToast({ title: "ok" })',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'broken.js': {
        type: 'chunk',
        fileName: 'broken.js',
        code: 'const broken = wx.',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['main.js'].code
    expect(code).toContain('/node_modules/foo/bar')
    expect(code).toContain('/node_modules/foo/utils')
    expect(code).toContain('plugin://demo/plugin')
    expect(code).toMatch(/foo\/\$\{name\}/)
    expect(code).toContain('other/bar')
    expect(code).toContain('__weappViteInjectedApi__')
    expect(code).not.toContain('wx.showToast')
    expect(bundle['broken.js'].code).toBe('const broken = wx.')
  })

  it('keeps bundle code unchanged when require calls are unsupported or scoped', async () => {
    const state = createState({
      ctx: {
        configService: {
          platform: 'alipay',
          packageJson: {
            dependencies: {
              foo: '^1.0.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const sourceCode = [
      'function scoped(require) { return require("foo/path") }',
      'require()',
      'require(null)',
      'require("other/path")',
    ].join(';')
    const bundle = {
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: sourceCode,
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['main.js'].code).toBe(sourceCode)
  })

  it('normalizes explicit /miniprogram_npm and /node_modules imports in alipay mode', async () => {
    const state = createState({
      ctx: {
        configService: {
          platform: 'alipay',
          packageJson: {
            dependencies: {
              foo: '^1.0.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: [
          'const a = require("/node_modules/foo/path")',
          'const b = require("/miniprogram_npm/foo/path")',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['main.js'].code
    expect(code).toContain('/node_modules/foo/path')
    expect(code).not.toContain('/miniprogram_npm/foo/path')
  })

  it('skips subpackage root chunks and ignores invalid local npm rewrite targets', async () => {
    const state = createState({
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['packageA', {
              subPackage: {
                root: 'packageA',
                dependencies: ['dayjs', '@scope/pkg'],
              },
            }],
          ]),
        },
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              'dayjs': '^1.11.13',
              '@scope/pkg': '^1.0.0',
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'packageA.js': {
        type: 'chunk',
        fileName: 'packageA',
        code: 'const rootLevel = require("dayjs")',
        imports: [],
        dynamicImports: [],
      },
      'packageA/pages/foo.js': {
        type: 'chunk',
        fileName: 'packageA/pages/foo.js',
        code: [
          'function scoped(require) { return require("dayjs") }',
          'const a = require("@scope/pkg")',
          'const b = require(null)',
          'const c = require("other-lib")',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'packageA/pages/foo.json': {
        type: 'asset',
        fileName: 'packageA/pages/foo.json',
        source: JSON.stringify({
          usingComponents: {
            scoped: '@scope/pkg',
            ignored: 1,
            other: 'other-lib',
          },
        }),
      },
      'packageA.json': {
        type: 'asset',
        fileName: 'packageA.json',
        source: JSON.stringify({
          usingComponents: {
            rootOnly: 'dayjs',
          },
        }),
      },
      'packageA/pages/invalid.json': {
        type: 'asset',
        fileName: 'packageA/pages/invalid.json',
        source: '{',
      },
      'packageA/pages/empty.json': {
        type: 'asset',
        fileName: 'packageA/pages/empty.json',
        source: '',
      },
      'packageA/pages/array.json': {
        type: 'asset',
        fileName: 'packageA/pages/array.json',
        source: JSON.stringify({
          usingComponents: ['dayjs'],
        }),
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['packageA.js'].code).toBe('const rootLevel = require("dayjs")')
    expect(bundle['packageA/pages/foo.js'].code).toContain('function scoped(require) {')
    expect(bundle['packageA/pages/foo.js'].code).toContain('../miniprogram_npm/@scope/pkg/index')
    expect(bundle['packageA/pages/foo.js'].code).toContain('require(null)')
    expect(bundle['packageA/pages/foo.js'].code).toContain('other-lib')
    expect(bundle['packageA/pages/foo.json'].source).toContain('"scoped": "../miniprogram_npm/@scope/pkg/index"')
    expect(bundle['packageA/pages/foo.json'].source).toContain('"ignored": 1')
    expect(bundle['packageA/pages/foo.json'].source).toContain('"other": "other-lib"')
    expect(bundle['packageA.json'].source).toContain('"rootOnly":"dayjs"')
    expect(bundle['packageA/pages/invalid.json'].source).toBe('{')
    expect(bundle['packageA/pages/empty.json'].source).toBe('')
    expect(bundle['packageA/pages/array.json'].source).toContain('"usingComponents":["dayjs"]')
  })

  it('keeps local npm chunk code unchanged for non-static or unmatched require forms', async () => {
    const state = createState({
      ctx: {
        configService: {
          platform: 'weapp',
          pluginOnly: true,
          packageJson: {
            dependencies: {
              dayjs: '^1.11.13',
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, true)
    const bundle = {
      'plain.js': {
        type: 'chunk',
        fileName: 'plain.js',
        code: 'const value = 1',
        imports: [],
        dynamicImports: [],
      },
      'weird.js': {
        type: 'chunk',
        fileName: 'weird.js',
        code: [
          'loader("dayjs")',
          'require()',
          'require(`dayjs/' + '${' + 'name}`)',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['plain.js'].code).toBe('const value = 1')
    expect(bundle['weird.js'].code).toBe('loader("dayjs");require();require(`dayjs/' + '${' + 'name}`)')
  })

  it('matches local npm dependencies by regex against normalized import path and skips chunks without static require', async () => {
    const state = createState({
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['packageA', {
              subPackage: {
                root: 'packageA',
                dependencies: [/^tdesign-miniprogram\/button\//],
              },
            }],
          ]),
        },
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              'tdesign-miniprogram': '^1.12.3',
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'packageA/pages/keep.js': {
        type: 'chunk',
        fileName: 'packageA/pages/keep.js',
        code: 'const value = 1',
        imports: [],
        dynamicImports: [],
      },
      'packageA/pages/foo.js': {
        type: 'chunk',
        fileName: 'packageA/pages/foo.js',
        code: 'const button = require("tdesign-miniprogram/button/index")',
        imports: [],
        dynamicImports: [],
      },
      'packageA/pages/foo.json': {
        type: 'asset',
        fileName: 'packageA/pages/foo.json',
        source: JSON.stringify({
          usingComponents: {
            't-button': 'tdesign-miniprogram/button/index',
          },
        }),
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['packageA/pages/keep.js'].code).toBe('const value = 1')
    expect(bundle['packageA/pages/foo.js'].code).toContain('../miniprogram_npm/tdesign-miniprogram/button/index')
    expect(bundle['packageA/pages/foo.json'].source).toContain('"t-button": "../miniprogram_npm/tdesign-miniprogram/button/index"')
  })

  it('localizes aliased absolute miniprogram package imports back to subpackage miniprogram_npm paths', async () => {
    const state = createState({
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['packageA', {
              subPackage: {
                root: 'packageA',
                dependencies: [/^tdesign-miniprogram$/],
              },
            }],
          ]),
        },
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              'tdesign-miniprogram': '^1.12.3',
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const aliasedDialogIndex = path.join(
      process.cwd(),
      'node_modules',
      'tdesign-miniprogram',
      'miniprogram_dist',
      'dialog',
      'index.js',
    )
    const bundle = {
      'packageA/pages/foo.js': {
        type: 'chunk',
        fileName: 'packageA/pages/foo.js',
        code: `let dialog = require(${JSON.stringify(aliasedDialogIndex)});dialog = __toESM(dialog, 1);dialog.default.confirm()`,
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['packageA/pages/foo.js'].code).toContain('../miniprogram_npm/tdesign-miniprogram/dialog/index')
    expect(bundle['packageA/pages/foo.js'].code).not.toContain('miniprogram_dist/dialog/index.js')
    expect(bundle['packageA/pages/foo.js'].code).toContain('__toESM(dialog)')
    expect(bundle['packageA/pages/foo.js'].code).not.toContain('__toESM(dialog, 1)')
  })

  it('localizes aliased relative miniprogram package imports back to subpackage miniprogram_npm paths', async () => {
    const state = createState({
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['packageA', {
              subPackage: {
                root: 'packageA',
                dependencies: [/^tdesign-miniprogram$/],
              },
            }],
          ]),
        },
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              'tdesign-miniprogram': '^1.12.3',
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'packageA/pages/foo.js': {
        type: 'chunk',
        fileName: 'packageA/pages/foo.js',
        code: 'let dialog = require("../node_modules/tdesign-miniprogram/miniprogram_dist/dialog/index.js");dialog = __toESM(dialog, 1);dialog.default.confirm()',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['packageA/pages/foo.js'].code).toContain('../miniprogram_npm/tdesign-miniprogram/dialog/index')
    expect(bundle['packageA/pages/foo.js'].code).not.toContain('miniprogram_dist/dialog/index.js')
    expect(bundle['packageA/pages/foo.js'].code).toContain('__toESM(dialog)')
    expect(bundle['packageA/pages/foo.js'].code).not.toContain('__toESM(dialog, 1)')
  })

  it('drops node-mode interop for localized subpackage npm alias chains', async () => {
    const state = createState({
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['packageA', {
              subPackage: {
                root: 'packageA',
                dependencies: [/^tdesign-miniprogram$/],
              },
            }],
          ]),
        },
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              'tdesign-miniprogram': '^1.12.3',
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'packageA/pages/foo.js': {
        type: 'chunk',
        fileName: 'packageA/pages/foo.js',
        code: 'const dialogModule = require("tdesign-miniprogram/dialog/index");const dialog = dialogModule;const wrapped = __toESM(dialog, 1);wrapped.default.confirm()',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['packageA/pages/foo.js'].code).toContain('../miniprogram_npm/tdesign-miniprogram/dialog/index')
    expect(bundle['packageA/pages/foo.js'].code).toContain('__toESM(dialog)')
    expect(bundle['packageA/pages/foo.js'].code).not.toContain('__toESM(dialog, 1)')
  })

  it('handles non-logging shared chunk duplicates and empty watch files gracefully', async () => {
    applySharedChunkStrategyMock.mockImplementationOnce((_bundle, options) => {
      options.onDuplicate?.({
        sharedFileName: 'shared/common.js',
        retainedInMain: false,
        ignoredMainImporters: [],
        chunkBytes: 32,
        duplicates: [
          {
            fileName: 'pkg-a/pages/a.js',
            importers: ['pkg-a/pages/a.js'],
          },
        ],
        requiresRuntimeLocalization: true,
      })
    })

    applyRuntimeChunkLocalizationMock.mockImplementationOnce((_bundle, options) => {
      expect([...options.forceRoots]).toEqual(['pkg-a'])
      expect(options.onDuplicate).toBeUndefined()
    })

    const watchFiles = vi.fn()
    const state = createState({
      subPackageMeta: null,
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['pkg-a', {}],
          ]),
        },
        watcherService: {
          getRollupWatcher: vi.fn(() => ({
            getWatchFiles: vi.fn(async () => []),
          })),
        },
        configService: {
          isDev: false,
          weappViteConfig: {
            chunks: {
              logOptimization: false,
              duplicateWarningBytes: 1,
            },
            debug: {
              watchFiles,
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)

    await hook.call({}, {}, {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'module.exports = 1',
        imports: [],
        dynamicImports: [],
      },
    } as any)

    expect(loggerInfoMock).not.toHaveBeenCalled()
    expect(loggerWarnMock).not.toHaveBeenCalled()
    expect(watchFiles).not.toHaveBeenCalled()
    expect(state.watchFilesSnapshot).toEqual([])
  })

  it('keeps localized vendor chunks discoverable for later analysis reads', async () => {
    const localizedFileName = 'pkg/weapp-vendors/acme-runtime.js'
    const sourceFileName = 'weapp-vendors/acme-runtime.js'
    applyVendorChunkLocalizationMock.mockImplementationOnce((_bundle, options) => {
      options.onEmitChunk?.(localizedFileName, {
        type: 'chunk',
        fileName: localizedFileName,
        code: 'export const acmeProbe = 1',
        imports: [],
        dynamicImports: [],
      })
      options.onLocalize?.({
        sourceFileName,
        targetFileName: localizedFileName,
        subPackageRoot: 'pkg',
        importers: [],
      })
    })

    const state = createState({
      subPackageMeta: null,
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['pkg', {}],
          ]),
        },
      },
    })
    const analysisChunks = new Map<string, any>()
    state.ctx.runtimeState.build.output.analysisChunks = analysisChunks

    await createGenerateBundleHook(state, false).call({}, {}, {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'module.exports = 1',
        imports: [],
        dynamicImports: [],
      },
    } as any)

    // 搬迁块以 emitFile 落盘后不再出现在 bundle 中，分析阶段只能依赖这里登记的产物。
    expect([...analysisChunks.keys()]).toEqual([localizedFileName])
    expect(applyVendorChunkLocalizationMock).toHaveBeenCalledTimes(1)
  })

  it('ignores non-chunk outputs while rewriting alipay imports and platform api access', async () => {
    const state = createState({
      ctx: {
        configService: {
          platform: 'alipay',
          packageJson: {
            dependencies: {
              foo: '^1.0.0',
            },
          },
          weappViteConfig: {
            npm: {
              include: ['foo'],
            },
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        },
      },
    })

    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'asset.txt': {
        type: 'asset',
        fileName: 'asset.txt',
        source: 'plain text asset',
      },
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: 'const n = require("foo/path");wx.showToast({ title: "ok" })',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['asset.txt'].source).toBe('plain text asset')
    expect(bundle['main.js'].code).toContain('/node_modules/foo/path')
    expect(bundle['main.js'].code).toContain('__weappViteInjectedApi__')
  })

  it('drops duplicate preprocessor style assets before final output', async () => {
    const state = createState({
      ctx: {
        configService: {
          outputExtensions: {
            wxss: 'wxss',
          },
          platform: 'weapp',
          packageJson: {
            dependencies: {},
          },
          weappViteConfig: {},
        },
      },
    })

    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.scss': {
        type: 'asset',
        fileName: 'app.scss',
        source: '.app{color:red}',
      },
      'app.wxss': {
        type: 'asset',
        fileName: 'app.wxss',
        source: '.app{color:red}',
      },
      'asset.txt': {
        type: 'asset',
        fileName: 'asset.txt',
        source: 'plain text asset',
      },
    } as any

    await hook.call({ emitFile: createBundleAssetEmitter(bundle) }, {}, bundle)

    expect(bundle['app.scss']).toBeUndefined()
    expect(bundle['app.wxss']).toMatchObject({
      type: 'asset',
      fileName: 'app.wxss',
      source: '.app{color:red}',
    })
    expect(bundle['asset.txt'].source).toBe('plain text asset')
  })

  it('renames remaining preprocessor style assets to the current platform style extension', async () => {
    const state = createState({
      ctx: {
        configService: {
          outputExtensions: {
            wxss: 'acss',
          },
          platform: 'alipay',
          packageJson: {
            dependencies: {},
          },
          weappViteConfig: {},
        },
      },
    })

    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'pages/index/index.scss': {
        type: 'asset',
        fileName: 'pages/index/index.scss',
        source: '.page{color:red}',
      },
    } as any

    await hook.call({ emitFile: createBundleAssetEmitter(bundle) }, {}, bundle)

    expect(bundle['pages/index/index.scss']).toBeUndefined()
    expect(bundle['pages/index/index.acss']).toMatchObject({
      type: 'asset',
      fileName: 'pages/index/index.acss',
      source: '.page{color:red}',
    })
  })

  it('normalizes preprocessor style assets before plugin build output returns', async () => {
    const state = createState({
      ctx: {
        configService: {
          outputExtensions: {
            wxss: 'wxss',
          },
          platform: 'weapp',
          packageJson: {
            dependencies: {},
          },
          weappViteConfig: {},
        },
      },
    })

    const hook = createGenerateBundleHook(state, true)
    const bundle = {
      'components/card/index.scss': {
        type: 'asset',
        fileName: 'components/card/index.scss',
        source: '.card{color:red}',
      },
    } as any

    await hook.call({ emitFile: createBundleAssetEmitter(bundle) }, {}, bundle)

    expect(bundle['components/card/index.scss']).toBeUndefined()
    expect(bundle['components/card/index.wxss']).toMatchObject({
      type: 'asset',
      fileName: 'components/card/index.wxss',
      source: '.card{color:red}',
    })
  })

  it('resolves fallback shared chunk label via scan or raw final file name', async () => {
    applySharedChunkStrategyMock.mockImplementationOnce((_bundle, options) => {
      options.onFallback?.({
        reason: 'main-package',
        importers: ['pkg-a/pages/index.js'],
        sharedFileName: 'shared/missing-a.js',
        finalFileName: 'pkg-a/ghost-common.js',
      })
      options.onFallback?.({
        reason: 'main-package',
        importers: ['pkg-a/pages/index.js'],
        sharedFileName: 'shared/missing-b.js',
        finalFileName: 'pkg-a/scanned-common.js',
      })
      options.onFallback?.({
        reason: 'main-package',
        importers: ['pkg-a/pages/index.js'],
        sharedFileName: 'shared/missing-c.js',
        finalFileName: 'pkg-a/multi-common.js',
      })
    })

    const state = createState({
      subPackageMeta: null,
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['pkg-a', {}],
          ]),
        },
        configService: {
          weappViteConfig: {
            chunks: {
              logOptimization: true,
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'entry.js': {
        type: 'chunk',
        fileName: 'entry.js',
        code: 'module.exports = 1',
        imports: [],
        dynamicImports: [],
        modules: {},
      },
      'virtual-key.js': {
        type: 'chunk',
        fileName: 'pkg-a/scanned-common.js',
        code: 'module.exports = 2',
        imports: [],
        dynamicImports: [],
        modules: {
          '/project/node_modules/.pnpm/pkg-b@1.0.0/node_modules/pkg-b/index.js': {},
        },
      },
      'multi-key.js': {
        type: 'chunk',
        fileName: 'pkg-a/multi-common.js',
        code: 'module.exports = 3',
        imports: [],
        dynamicImports: [],
        modules: {
          '/project/src/shared/a.ts': {},
          '/project/src/shared/b.ts': {},
          '/project/src/shared/c.ts': {},
          '/project/src/shared/d.ts': {},
          '/project/src/shared/a.ts?duplicate': {},
          '\0virtual:skip': {},
        },
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(
      loggerInfoMock.mock.calls.some(args => String(args[0]).includes('pkg-a/ghost-common.js')),
    ).toBe(true)
    expect(
      loggerInfoMock.mock.calls.some(args => String(args[0]).includes('pkg-b/index.js')),
    ).toBe(true)
    expect(
      loggerInfoMock.mock.calls.some(args => String(args[0]).includes('shared/a.ts、shared/b.ts、shared/c.ts 等 5 个模块')),
    ).toBe(true)
  })

  it('skips platform api injection when replaceWx is disabled', async () => {
    const state = createState({
      ctx: {
        configService: {
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: false,
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: 'wx.showToast({ title: "ok" })',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['main.js'].code).toContain('wx.showToast')
    expect(bundle['main.js'].code).not.toContain('__weappViteInjectedApi__')
  })

  it('appends request globals installation to bundled runtime chunks', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'const __keep__ = [XMLHttpRequest, WebSocket];',
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return t}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: 'const e=require("../../common.js");const response = fetch("/api");const socket = WebSocket;Page({ response, socket })',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['common.js'].code).toContain(REQUEST_GLOBAL_BUNDLE_MARKER)
    expect(bundle['common.js'].code).toContain(`const ${REQUEST_GLOBAL_ACTUALS_KEY} = globalThis["${REQUEST_GLOBAL_ACTUALS_KEY}"] || (globalThis["${REQUEST_GLOBAL_ACTUALS_KEY}"] = Object.create(null))`)
    expect(bundle['common.js'].code).toContain(`function ${REQUEST_GLOBAL_EXPOSE_HELPER}(name,value)`)
    expect(bundle['common.js'].code).toContain(`var XMLHttpRequest = ${REQUEST_GLOBAL_EXPOSE_HELPER}("XMLHttpRequest",typeof ${REQUEST_GLOBAL_ACTUALS_KEY}["XMLHttpRequest"]==="function"`)
    expect(bundle['common.js'].code).toContain(`var WebSocket = ${REQUEST_GLOBAL_EXPOSE_HELPER}("WebSocket",typeof ${REQUEST_GLOBAL_ACTUALS_KEY}["WebSocket"]==="function"`)
    expect(bundle['common.js'].code).not.toContain(`${REQUEST_GLOBAL_USABLE_CONSTRUCTOR_HELPER}(${REQUEST_GLOBAL_ACTUALS_KEY}["WebSocket"]`)
    expect(bundle['common.js'].code).toContain(`const ${REQUEST_GLOBAL_BUNDLE_HOST_REF} = vn({ targets: ["fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest","WebSocket","ReadableStream","WritableStream","TransformStream"] }) || globalThis`)
    expect(bundle['common.js'].code).toContain(`${REQUEST_GLOBAL_ACTUALS_KEY}["WebSocket"] = ${REQUEST_GLOBAL_BUNDLE_HOST_REF}.WebSocket`)
    expect(bundle['common.js'].code).toContain(`try{globalThis["WebSocket"]=${REQUEST_GLOBAL_BUNDLE_HOST_REF}.WebSocket}catch{}`)
    expect(bundle['common.js'].code).not.toContain(`WebSocket = ${REQUEST_GLOBAL_BUNDLE_HOST_REF}.WebSocket`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`const ${REQUEST_GLOBAL_CHUNK_MODULE_REF} = require("../../common.js")`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`const ${REQUEST_GLOBAL_CHUNK_HOST_REF} = ${REQUEST_GLOBAL_CHUNK_MODULE_REF}["At"]({ targets: ["fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest","WebSocket","ReadableStream","WritableStream","TransformStream"] }) || globalThis`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`var fetch = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.fetch`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`var URL = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.URL`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`var WebSocket = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.WebSocket`)
  })

  it.each([false, true])('separates installer implementation from consumer usage in the same chunk (%s)', async (hasConsumerUsage) => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
        ['pkg/pages/socket', { type: 'page', path: 'pkg/pages/socket' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map([['pkg', { subPackage: { root: 'pkg' } }]]),
          appEntry: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const installerFile = 'weapp-vendors/request-globals-web-apis-shared.js'
    const bundle = {
      [installerFile]: {
        type: 'chunk',
        fileName: installerFile,
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, WebSocket: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
          ...(hasConsumerUsage ? ['new WebSocket("wss://consumer.invalid/socket")'] : []),
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: `const e=require("../../${installerFile}");const response = fetch("/api");Page({ response })`,
        imports: [installerFile],
        dynamicImports: [],
      },
      'pkg/pages/socket.js': {
        type: 'chunk',
        fileName: 'pkg/pages/socket.js',
        isEntry: true,
        code: `const e = require("../../${installerFile}"); Page({ socket: new WebSocket("wss://subpackage.invalid") })`,
        imports: [installerFile],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: `const e=require("./${installerFile}");App({})`,
        imports: [installerFile],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    const installerCode = bundle[installerFile].code
    expect(installerCode).toContain('targets: ["TextEncoder","TextDecoder","WebSocket"]')
    expect(bundle['pages/request-globals/fetch.js'].code).toContain('var fetch =')
    expect(bundle['pages/request-globals/fetch.js'].code).not.toContain('"WebSocket"')
    const preludeSource = String((bundle['app.prelude.js'] as any).source)
    expect(preludeSource).toContain('"fetch"')
    expect(preludeSource.includes('"WebSocket"')).toBe(hasConsumerUsage)
    const packagePrelude = String(bundle['pkg/app.prelude.js'].source)
    expect(packagePrelude).toContain('"WebSocket"')
    const installed: string[][] = []
    const runtime = createContext({
      require: () => ({
        At: ({ targets }: { targets: string[] }) => {
          installed.push(targets)
          return {}
        },
      }),
    })
    runInContext(preludeSource, runtime)
    runInContext(packagePrelude, runtime)
    runInContext(packagePrelude, runtime)
    expect(installed).toHaveLength(2)
    expect(installed[0]?.includes('WebSocket')).toBe(hasConsumerUsage)
    expect(installed[1]).toContain('WebSocket')
  })

  it('limits eager usage to main-reachable chunks and ignores dependency error-text hints', () => {
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'App({})',
        imports: ['weapp-vendors/socket.js'],
        dynamicImports: [],
      },
      'weapp-vendors/socket.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/socket.js',
        code: 'exports.error = new Error("WebSocket is not supported")',
        imports: [],
        dynamicImports: [],
      },
      'pkg/pages/socket.js': {
        type: 'chunk',
        fileName: 'pkg/pages/socket.js',
        isEntry: true,
        code: 'new WebSocket("wss://subpackage.invalid")',
        imports: [],
        dynamicImports: [],
      },
    } as any

    expect(resolveRequestGlobalsEagerTargets(bundle, ['WebSocket'], 'auto', [], ['pkg'])).toEqual([])
    bundle['weapp-vendors/socket.js'].code = 'exports.socket = new WebSocket("wss://main.invalid")'
    expect(resolveRequestGlobalsEagerTargets(bundle, ['WebSocket'], 'auto', [], ['pkg'])).toEqual(['WebSocket'])
  })

  it('eagerly installs WebSocket used by an auto-mode app prelude', async () => {
    readFileMock.mockResolvedValueOnce('new WebSocket("wss://request-globals.invalid/socket")')
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const installerFile = 'weapp-vendors/request-globals-web-apis-shared.js'
    const bundle = {
      [installerFile]: {
        type: 'chunk',
        fileName: installerFile,
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, WebSocket: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: `const e=require("./${installerFile}");App({})`,
        imports: [installerFile],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    const installerCode = bundle[installerFile].code
    expect(installerCode).toContain('"WebSocket"')
    expect(String((bundle['app.prelude.js'] as any).source)).toContain('"WebSocket"')
  })

  it('eagerly installs WebSocket used by an auto-mode vendor chunk', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const installerFile = 'weapp-vendors/request-globals-web-apis-shared.js'
    const vendorFile = 'weapp-vendors/socket-startup.js'
    const bundle = {
      [installerFile]: {
        type: 'chunk',
        fileName: installerFile,
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, WebSocket: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      [vendorFile]: {
        type: 'chunk',
        fileName: vendorFile,
        code: `const runtime=require("./${installerFile}");exports.socket=new WebSocket("wss://request-globals.invalid/socket")`,
        imports: [installerFile],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: `const e=require("./${vendorFile}");App({})`,
        imports: [vendorFile],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    const installerCode = bundle[installerFile].code
    expect(installerCode).toContain('"WebSocket"')
    expect(String((bundle['app.prelude.js'] as any).source)).toContain('"WebSocket"')
  })

  it('preserves native page sourcemaps through the complete request globals hook', async () => {
    const source = 'src/pages/request-globals/fetch.ts'
    const pageSource = [
      'const baseUrl = getBaseUrl()',
      'async function runCase() {',
      '  if (!baseUrl) throw new Error("missing baseUrl")',
      '  const response = await fetch(baseUrl + "/get")',
      '  return response.status',
      '}',
      'Page({',
      '  async _runE2E() {',
      '    return runCase()',
      '  },',
      '})',
    ].join('\n')
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: `const common = require("../../common.js")\n${pageSource}`,
        map: new MagicString(`const common = require("../../common.js")\n${pageSource}`).generateMap({
          hires: true,
          includeContent: true,
          source,
        }),
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const pageChunk = bundle['pages/request-globals/fetch.js']
    const traceMap = new TraceMap(pageChunk.map)
    const sourceLines = (`const common = require("../../common.js")\n${pageSource}`).split('\n')
    const markers = [
      'const baseUrl',
      'async function runCase',
      'missing baseUrl',
      'await fetch',
      'Page({',
      'async _runE2E',
    ]
    for (const marker of markers) {
      const generatedIndex = pageChunk.code.indexOf(marker)
      const generatedPrefix = pageChunk.code.slice(0, generatedIndex).split('\n')
      const expectedLine = sourceLines.findIndex(line => line.includes(marker)) + 1
      const originalPosition = originalPositionFor(traceMap, {
        column: generatedPrefix[generatedPrefix.length - 1]?.length ?? 0,
        line: generatedPrefix.length,
      })
      expect(generatedIndex).toBeGreaterThanOrEqual(0)
      expect(expectedLine).toBeGreaterThan(0)
      expect(originalPosition.source).toBe(source)
      expect(originalPosition.line).toBe(expectedLine)
    }

    eachMapping(traceMap, (mapping) => {
      if (mapping.source === source && mapping.originalLine != null) {
        expect(mapping.originalLine).toBeLessThanOrEqual(sourceLines.length)
      }
    })
  })

  it('creates a private installer export for bundled runtime chunks when the installer is not publicly exported', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'const __keep__ = [XMLHttpRequest, WebSocket];',
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { URL: Date, URLSearchParams: Map, Blob: Array, FormData: Map, fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`noop`,{enumerable:!0,get:function(){return __keep__}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: 'const e=require("../../common.js");const response = fetch("/api");Page({ response })',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['common.js'].code).toContain(REQUEST_GLOBAL_BUNDLE_MARKER)
    expect(bundle['common.js'].code).toContain(`Object.defineProperty(exports,${JSON.stringify(REQUEST_GLOBAL_SYNTHETIC_EXPORT_NAME)},{enumerable:false,get:function(){return vn}});`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`const ${REQUEST_GLOBAL_CHUNK_MODULE_REF} = require("../../common.js")`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`const ${REQUEST_GLOBAL_CHUNK_HOST_REF} = ${REQUEST_GLOBAL_CHUNK_MODULE_REF}[${JSON.stringify(REQUEST_GLOBAL_SYNTHETIC_EXPORT_NAME)}]({ targets: ["fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest","ReadableStream","WritableStream","TransformStream"] }) || globalThis`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`var fetch = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.fetch`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`var URL = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.URL`)
  })

  it('does not shadow installer chunk top-level request globals declarations with passive bindings', async () => {
    const state = createState({
      subPackageMeta: null,
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'weapp-vendors/request-globals-web-apis-shared.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-globals-web-apis-shared.js',
        code: [
          'function fetch(input){return input}',
          'function installSingleTarget(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(installSingleTarget,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`installSingleTarget`,{enumerable:!0,get:function(){return installSingleTarget}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['weapp-vendors/request-globals-web-apis-shared.js'].code
    expect(code).toContain(REQUEST_GLOBAL_BUNDLE_MARKER)
    expect(code).toContain('function fetch(input){return input}')
    expect(code).not.toContain('var fetch =')
    expect(code).not.toContain('var XMLHttpRequest =')
  })

  it('still injects top-level local bindings when chunk already contains setup-scoped request globals host bindings', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'Object.defineProperty(exports,`noop`,{enumerable:!0,get:function(){return function(){}}})',
        imports: [],
        dynamicImports: [],
      },
      'dist.js': {
        type: 'chunk',
        fileName: 'dist.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return t}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: [
          'const e=require("../../common.js"),t=require("../../dist.js");',
          'console.log(fetch);',
          'Page({ setup(){',
          `const ${REQUEST_GLOBAL_INSTALLER_HOST_REF} = t["At"]({ targets: ["fetch"] }) || globalThis;`,
          `var fetch = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.fetch;`,
          '} })',
        ].join(''),
        imports: ['common.js', 'dist.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['pages/request-globals/fetch.js'].code).toContain(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`const ${REQUEST_GLOBAL_CHUNK_MODULE_REF} = require("../../dist.js")`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`const ${REQUEST_GLOBAL_CHUNK_HOST_REF} = ${REQUEST_GLOBAL_CHUNK_MODULE_REF}["At"]({ targets: ["fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest","ReadableStream","WritableStream","TransformStream"] }) || globalThis`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`const ${REQUEST_GLOBAL_INSTALLER_HOST_REF} = t["At"]({ targets: ["fetch"] }) || globalThis;`)
    expect(bundle['pages/request-globals/fetch.js'].code).toContain(`var fetch = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.fetch`)
  })

  it('injects top-level local bindings when installer is inlined into the same entry chunk', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: [
          'const e=require("../../common.js");',
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { URL: Date, fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'console.log(fetch, URL);',
          'Page({});',
        ].join(''),
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['pages/request-globals/fetch.js'].code
    expect(code).toContain(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
    const commonRequireIndex = code.indexOf('const e=require("../../common.js");')
    const chunkHostIndex = code.indexOf(`const ${REQUEST_GLOBAL_CHUNK_HOST_REF} = vn(`)
    expect(commonRequireIndex).toBeGreaterThanOrEqual(0)
    expect(chunkHostIndex).toBeGreaterThan(commonRequireIndex)
    expect(code).toContain(REQUEST_GLOBAL_BUNDLE_MARKER)
    expect(code).toContain(`var WebSocket = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.WebSocket`)
    expect(code).toContain('console.log(fetch, URL);')
  })

  it('prepends installer require before earlier shared chunk requires in page chunks', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'dist.js': {
        type: 'chunk',
        fileName: 'dist.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return t}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: 'const e=require("../../common.js"),t=require("../../dist.js");Page({})',
        imports: ['common.js', 'dist.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['pages/request-globals/fetch.js'].code
    expect(code.indexOf(`const ${REQUEST_GLOBAL_CHUNK_MODULE_REF} = require("../../dist.js")`)).toBeLessThan(code.indexOf('const e=require("../../common.js")'))
  })

  it('injects local bindings into app chunks and skips passive app bindings', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { URL: Date, fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'const e=require("./common.js");const response = fetch("/api");const socket = WebSocket;App({ response, socket })',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const appCode = bundle['app.js'].code
    expect(appCode).toContain(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
    expect(appCode).toContain(`const ${REQUEST_GLOBAL_CHUNK_MODULE_REF} = require("./common.js")`)
    expect(appCode).toContain(`var fetch = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.fetch`)
    expect(appCode).toContain(`var URL = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.URL`)
    expect(appCode).toContain(`var WebSocket = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.WebSocket`)
    expect(appCode).not.toContain(REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER)
  })

  it('skips duplicate passive bindings when a shared runtime chunk already declares request globals locally', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'const __keep__ = [XMLHttpRequest, WebSocket];',
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return t}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/web-apis-shared.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/web-apis-shared.js',
        code: [
          'function fetch(input, init){return input ?? init}',
          'function buildRequestUrl(input){return new URL(input, "https://request-globals.invalid").href}',
          'Object.defineProperty(exports,`fetch`,{enumerable:true,get:function(){return fetch}})',
          'Object.defineProperty(exports,`buildRequestUrl`,{enumerable:true,get:function(){return buildRequestUrl}})',
        ].join(';'),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'const e=require("./common.js");App({})',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const sharedCode = bundle['weapp-vendors/web-apis-shared.js'].code
    expect(sharedCode).not.toContain(REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER)
    expect(sharedCode).not.toContain('var fetch =')
    expect(sharedCode).not.toContain('var URL =')
    expect(sharedCode).toContain('function fetch(input, init)')
    expect(sharedCode).toContain('new URL(input, "https://request-globals.invalid")')
  })

  it.each([false, true])('keeps request globals consumers loadable after a page update (isDev=%s)', async (isDev) => {
    const runtime = 'weapp-vendors/request-globals-runtime.js'
    const support = 'weapp-vendors/request-globals-web-apis-shared.js'
    const page = 'pages/index/index.js'
    const appEntry = '/project/src/app.ts'
    const pageEntry = '/project/src/pages/index/index.ts'
    const state = createState({
      subPackageMeta: null,
      resolvedEntryMap: new Map([[appEntry, {}], [pageEntry, {}]]),
      entriesMap: new Map([['app', { type: 'app', path: 'app' }]]),
      hmrSharedChunksMode: 'off',
      hmrSharedChunkImporters: new Map([
        [runtime, new Set([appEntry, pageEntry])],
        [support, new Set([appEntry, pageEntry])],
      ]),
      ctx: {
        configService: {
          isDev,
          weappViteConfig: { appPrelude: { webRuntime: true } },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const published = new Map<string, string>()
    const createChunk = (fileName: string, code: string, imports: string[] = [], facadeModuleId: string | null = null): OutputChunk => ({
      type: 'chunk',
      fileName,
      code,
      imports,
      dynamicImports: [],
      facadeModuleId,
    } as unknown as OutputChunk)

    for (const marker of ['initial', 'updated']) {
      state.hmrState.didEmitAllEntries = !isDev || marker === 'initial'
      state.hmrState.hasBuiltOnce = marker !== 'initial'
      state.hmrState.lastEmittedEntryIds = new Set(marker === 'initial' ? [appEntry, pageEntry] : [pageEntry])
      state.ctx.runtimeState.build.hmr.lastEmittedChunkFileNames = new Set([page])
      state.ctx.runtimeState.build.hmr.profile = marker === 'initial' ? {} : { event: 'update' }
      const bundle: OutputBundle = {
        [runtime]: createChunk(runtime, [
          'const shared = require("./request-globals-web-apis-shared.js");',
          'function installWebRuntimeGlobals(){return {fetch:()=>shared.marker}}',
          'Object.defineProperty(exports,"installWebRuntimeGlobals",{enumerable:true,get:()=>installWebRuntimeGlobals});',
        ].join('\n'), [support]),
        [support]: createChunk(support, 'exports.marker = "ready";'),
        'app.js': createChunk('app.js', 'require("./weapp-vendors/request-globals-runtime.js");', [runtime], appEntry),
        [page]: createChunk(page, [
          'const runtime = require("../../weapp-vendors/request-globals-runtime.js");',
          `exports.value = runtime.installWebRuntimeGlobals().fetch() + ":${marker}";`,
        ].join('\n'), [runtime], pageEntry),
      }
      await hook.call({}, {}, bundle)
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') {
          published.set(output.fileName, output.code)
        }
      }

      const context = createContext({})
      const modules = new Map<string, { exports: Record<string, unknown> }>()
      const load = (fileName: string): Record<string, unknown> => {
        const cached = modules.get(fileName)
        if (cached) {
          return cached.exports
        }
        const code = published.get(fileName)
        if (code === undefined) {
          throw new Error(`Missing emitted module: ${fileName}`)
        }
        const module = { exports: {} }
        modules.set(fileName, module)
        runInContext(`(function(module,exports,require){${code}\n})`, context)(
          module,
          module.exports,
          (request: string) => load(path.posix.join(path.posix.dirname(fileName), request)),
        )
        return module.exports
      }
      load('app.js')
      expect(load(page).value).toBe(`ready:${marker}`)
    }
  })

  it('keeps legacy web-apis support as a separate dependency of its consumers', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'weapp-vendors/request-globals-runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-globals-runtime.js',
        code: 'const require_fetch = require("./request-globals-wevu-web-apis-fetch.js"); function installWebRuntimeGlobals(){return require_fetch} Object.defineProperty(exports,"installWebRuntimeGlobals",{get:function(){return installWebRuntimeGlobals}})',
        imports: ['weapp-vendors/request-globals-wevu-web-apis-fetch.js'],
        dynamicImports: [],
      },
      'weapp-vendors/request-globals-wevu-web-apis-fetch.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-globals-wevu-web-apis-fetch.js',
        code: 'function resolveMiniProgramPlatform(){return "weapp"} Object.defineProperty(exports,"resolveMiniProgramPlatform",{get:function(){return resolveMiniProgramPlatform}})',
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/wevu-reactivity.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/wevu-reactivity.js',
        code: 'const require_fetch = require("./request-globals-wevu-web-apis-fetch.js"); require_fetch.resolveMiniProgramPlatform()',
        imports: ['weapp-vendors/request-globals-wevu-web-apis-fetch.js'],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['weapp-vendors/request-globals-wevu-web-apis-fetch.js'].code).toContain('resolveMiniProgramPlatform')
    expect(bundle['weapp-vendors/request-globals-runtime.js'].code).toContain('require("./request-globals-wevu-web-apis-fetch.js")')
    expect(bundle['weapp-vendors/wevu-reactivity.js'].code).toContain('require("./request-globals-wevu-web-apis-fetch.js")')
  })

  it('registers request globals installer chunks from app.js for page-only usage', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: [
          'const runtime = require("../../weapp-vendors/request-globals-web-apis-shared.js");',
          'Page({ onLoad(){ runtime.installWebRuntimeGlobals({ targets: ["fetch"] }) } })',
        ].join(''),
        imports: ['weapp-vendors/request-globals-web-apis-shared.js'],
        dynamicImports: [],
      },
      'weapp-vendors/request-globals-web-apis-shared.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-globals-web-apis-shared.js',
        code: [
          `function installWebRuntimeGlobals(){return ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL}&&globalThis}`,
          'Object.defineProperty(exports,`installWebRuntimeGlobals`,{enumerable:true,get:function(){return installWebRuntimeGlobals}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['weapp-vendors/request-globals-web-apis-shared.js']).toBeUndefined()
    expect(bundle['app.js'].code).toContain('const __wvRGA0__ = (() => {')
    expect(bundle['app.js'].code).toContain('globalThis["__weappViteRequestGlobalsModule:weapp-vendors/request-globals-web-apis-shared.js"]')
    expect(bundle['app.js'].code).not.toContain('require("./weapp-vendors/request-globals-web-apis-shared.js")')
    expect(bundle['pages/request-globals/fetch.js'].code).toContain('globalThis["__weappViteRequestGlobalsModule:weapp-vendors/request-globals-web-apis-shared.js"]')
    expect(bundle['pages/request-globals/fetch.js'].code).not.toContain('require("../../weapp-vendors/request-globals-web-apis-shared.js")')
  })

  it('rewrites esm imports when request globals installer chunks are registered through app.js', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
      'pages/request-globals/fetch.js': {
        type: 'chunk',
        fileName: 'pages/request-globals/fetch.js',
        code: [
          'import { t as installWebRuntimeGlobals } from "../../weapp-vendors/request-globals-web-apis-shared.js";',
          'Page({ onLoad(){ installWebRuntimeGlobals({ targets: ["fetch"] }) } })',
        ].join('\n'),
        imports: ['weapp-vendors/request-globals-web-apis-shared.js'],
        dynamicImports: [],
      },
      'weapp-vendors/request-globals-web-apis-shared.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-globals-web-apis-shared.js',
        code: [
          `function installWebRuntimeGlobals(){return ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL}&&globalThis}`,
          `Object.defineProperty(installWebRuntimeGlobals,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`t`,{enumerable:true,get:function(){return installWebRuntimeGlobals}})',
          'export { installWebRuntimeGlobals as t }',
        ].join('\n'),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const pageCode = bundle['pages/request-globals/fetch.js'].code
    expect(bundle['weapp-vendors/request-globals-web-apis-shared.js']).toBeUndefined()
    expect(bundle['app.js'].code).toContain('const __wvRGA0__ = (() => {')
    expect(pageCode).toContain('const { t: installWebRuntimeGlobals } = globalThis["__weappViteRequestGlobalsModule:weapp-vendors/request-globals-web-apis-shared.js"];')
    expect(pageCode).not.toContain('from "../../weapp-vendors/request-globals-web-apis-shared.js"')
    expect(bundle['pages/request-globals/fetch.js'].imports).toEqual([])
  })

  it('keeps app-level bare registration when app already imports request globals installer chunk', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'const runtime = require("./weapp-vendors/request-globals-web-apis-shared.js");App({ runtime })',
        imports: ['weapp-vendors/request-globals-web-apis-shared.js'],
        dynamicImports: [],
      },
      'weapp-vendors/request-globals-web-apis-shared.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-globals-web-apis-shared.js',
        code: [
          `function installWebRuntimeGlobals(){return ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL}&&globalThis}`,
          'Object.defineProperty(exports,`installWebRuntimeGlobals`,{enumerable:true,get:function(){return installWebRuntimeGlobals}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['app.js'].code
    expect(bundle['weapp-vendors/request-globals-web-apis-shared.js']).toBeUndefined()
    expect(code).toContain('const __wvRGA0__ = (() => {')
    expect(code).toContain('const runtime = globalThis["__weappViteRequestGlobalsModule:weapp-vendors/request-globals-web-apis-shared.js"]')
    expect(code).not.toContain('require("./weapp-vendors/request-globals-web-apis-shared.js")')
  })

  it('injects bundled runtime installation after installer chunk initialization', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {},
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'dist.js': {
        type: 'chunk',
        fileName: 'dist.js',
        code: [
          'const e=require("./common.js");',
          'const __keep__ = [Request, WebSocket];',
          'const hosts = [globalThis];',
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return hosts[0] || { URL: Date, fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(''),
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['dist.js'].code
    expect(code).toContain(REQUEST_GLOBAL_BUNDLE_MARKER)
    expect(code).toContain(`const ${REQUEST_GLOBAL_BUNDLE_HOST_REF} = vn({ targets: ["fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest","WebSocket","ReadableStream","WritableStream","TransformStream"] }) || globalThis`)
    expect(code).not.toContain(`Request = ${REQUEST_GLOBAL_BUNDLE_HOST_REF}.Request`)
    expect(code.indexOf(`const ${REQUEST_GLOBAL_BUNDLE_HOST_REF} = vn`)).toBeGreaterThan(code.indexOf('const hosts = [globalThis]'))
    expect(code.indexOf(`const ${REQUEST_GLOBAL_BUNDLE_HOST_REF} = vn`)).toBeGreaterThan(code.indexOf('Object.defineProperty(exports,`At`'))
  })

  it('does not overwrite same-named module locals when ESM runtime installation is appended', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['weapp-vendors/request-runtime', { type: 'chunk', path: 'weapp-vendors/request-runtime' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              'socket.io-client': '^4.8.3',
            },
          },
          weappViteConfig: { injectRequestGlobals: { enabled: true, targets: ['Request', 'WebSocket'] } },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'weapp-vendors/request-runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/request-runtime.js',
        code: [
          'import { helper } from "../rolldown-runtime.js";',
          'function installSingleTarget(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { URL: Date, fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(installSingleTarget,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return installSingleTarget}});',
          'var Request = class Request { on() {} };',
          'function createPollingRequest(){ return new Request() }',
          'export { createPollingRequest, helper };',
        ].join(''),
        imports: ['rolldown-runtime.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['weapp-vendors/request-runtime.js'].code
    expect(code).toContain(REQUEST_GLOBAL_BUNDLE_MARKER)
    expect(code).toContain('var Request = class Request { on() {} };')
    expect(code).toContain(`${REQUEST_GLOBAL_ACTUALS_KEY}["Request"] = ${REQUEST_GLOBAL_BUNDLE_HOST_REF}.Request`)
    expect(code).not.toContain(`Request = ${REQUEST_GLOBAL_BUNDLE_HOST_REF}.Request`)
    expect(code.indexOf('var Request = class Request')).toBeLessThan(code.indexOf(`const ${REQUEST_GLOBAL_BUNDLE_HOST_REF} = installSingleTarget`))
  })

  it('runs request globals installer through app prelude before entry execution when enabled', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            appPrelude: {
              mode: 'entry',
              requestRuntime: {
                enabled: true,
                prelude: true,
              },
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'const e=require("./common.js");App({})',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const appCode = bundle['app.js'].code
    expect(appCode).toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(appCode).toContain(`require("./common.js")["At"]({ targets: ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL} }) || globalThis`)
    expect(appCode.indexOf(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)).toBeLessThan(appCode.indexOf(`/* ${APP_PRELUDE_CHUNK_MARKER} */`))
  })

  it('serializes web runtime network defaults into app prelude installer options', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            appPrelude: {
              mode: 'entry',
              webRuntime: {
                enabled: true,
                networkDefaults: {
                  request: {
                    enableHttp2: true,
                    timeout: 5_000,
                  },
                  socket: {
                    timeout: 6_000,
                    forceCellularNetwork: true,
                  },
                },
              },
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'const e=require("./common.js");App({})',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['app.js'].code).toContain('networkDefaults: {"request":{"enableHttp2":true,"timeout":5000},"socket":{"timeout":6000,"forceCellularNetwork":true}}')
  })

  it('runs request globals installer through app prelude before entry execution for esm chunks', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            appPrelude: {
              mode: 'entry',
              requestRuntime: {
                enabled: true,
                prelude: true,
              },
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
          'export { vn as t }',
        ].join('\n'),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'import { t as installWebRuntimeGlobals } from "./common.js";App({})',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const appCode = bundle['app.js'].code
    expect(appCode).toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(appCode).toContain(`require("./common.js")["At"]({ targets: ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL} }) || globalThis`)
    expect(appCode.indexOf(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)).toBeLessThan(appCode.indexOf(`/* ${APP_PRELUDE_CHUNK_MARKER} */`))
  })

  it.each([
    { containsShim: true, prelude: true },
    { containsShim: false, prelude: true },
    { containsShim: true, prelude: false },
    { containsShim: false, prelude: false },
  ])('keeps the session native strategy when the partial bundle contains the shim=$containsShim and prelude=$prelude', async ({ containsShim, prelude }) => {
    const state = createState({
      nativeWebRuntimeInjectEnabled: true,
      subPackageMeta: undefined,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: { dependencies: {} },
          weappViteConfig: {
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: { enabled: true, targets: ['fetch'], prelude },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: { preludePath: '/project/src/app.prelude.ts' },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const sharedFileName = 'weapp-vendors/request-globals-web-apis-shared.js'
    const sharedCode = 'module.exports = {}'
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: `require("./${sharedFileName}");App({})`,
        imports: [sharedFileName],
        dynamicImports: [],
      },
      [sharedFileName]: {
        type: 'chunk',
        fileName: sharedFileName,
        code: sharedCode,
        moduleIds: containsShim ? [WEB_RUNTIME_INJECT_RESOLVED_ID] : [],
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({ emitFile: createBundleAssetEmitter(bundle) }, {}, bundle)

    expect(bundle[sharedFileName].code).toContain(sharedCode)
    expect(bundle[sharedFileName].imports).toEqual([])
    expect(bundle['app.js'].imports).toEqual([sharedFileName])
    expect(bundle['app.js'].code).toBe(`require("./${sharedFileName}");App({})`)
    expect(bundle['app.js'].code).not.toContain(APP_PRELUDE_REQUIRE_MARKER)
    expect(bundle['app.js'].code).not.toContain(REQUEST_GLOBAL_PRELUDE_MARKER)
    expect(bundle['app.js'].code).not.toContain(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
    expect(bundle['app.js'].code).not.toContain(REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER)
    expect(bundle['app.prelude.js']).toBeUndefined()
  })

  it('emits request globals prelude into app.prelude.js when mode is require', async () => {
    const state = createState({
      subPackageMeta: undefined,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            appPrelude: {
              mode: 'require',
              requestRuntime: {
                enabled: true,
                prelude: true,
              },
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'const e=require("./common.js");App({})',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    expect(bundle['app.js'].code).toContain('require("./app.prelude.js")')
    expect(bundle['app.js'].code).not.toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(String(bundle['app.prelude.js'].source)).toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(String(bundle['app.prelude.js'].source)).toContain(`require("./common.js")["At"]({ targets: ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL} }) || globalThis`)
    expect(String(bundle['app.prelude.js'].source).indexOf(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)).toBeLessThan(String(bundle['app.prelude.js'].source).indexOf(`/* ${APP_PRELUDE_CHUNK_MARKER} */`))
  })

  it('preserves an app prelude installer chunk that would otherwise be registered through app.js', async () => {
    const state = createState({
      subPackageMeta: undefined,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            appPrelude: {
              mode: 'require',
              requestRuntime: {
                enabled: true,
                prelude: true,
              },
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: undefined,
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const installerChunkFileName = 'weapp-vendors/request-globals-web-apis-shared.js'
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
      [installerChunkFileName]: {
        type: 'chunk',
        fileName: installerChunkFileName,
        code: [
          `function installWebRuntimeGlobals(){return ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL}&&globalThis}`,
          'Object.defineProperty(exports,`installWebRuntimeGlobals`,{enumerable:true,get:function(){return installWebRuntimeGlobals}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    expect(bundle[installerChunkFileName]).toBeDefined()
    expect(String(bundle['app.prelude.js'].source)).toContain(`require("./${installerChunkFileName}")`)
    expect(bundle['app.js'].code).toContain('require("./app.prelude.js")')
  })

  it('emits request globals prelude into app.prelude.js for esm entry chunks when mode is require', async () => {
    const state = createState({
      subPackageMeta: undefined,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            appPrelude: {
              mode: 'require',
              requestRuntime: {
                enabled: true,
                prelude: true,
              },
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
          'export { vn as t }',
        ].join('\n'),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'import { t as installWebRuntimeGlobals } from "./common.js";App({})',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    expect(bundle['app.js'].code).toContain('require("./app.prelude.js")')
    expect(bundle['app.js'].code).not.toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(String(bundle['app.prelude.js'].source)).toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(String(bundle['app.prelude.js'].source)).toContain(`require("./common.js")["At"]({ targets: ${FULL_REQUEST_GLOBAL_TARGETS_LITERAL} }) || globalThis`)
    expect(String(bundle['app.prelude.js'].source).indexOf(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)).toBeLessThan(String(bundle['app.prelude.js'].source).indexOf(`/* ${APP_PRELUDE_CHUNK_MARKER} */`))
  })

  it('injects synthetic request globals prelude even without user app.prelude file', async () => {
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            injectRequestGlobals: {
              enabled: true,
              prelude: true,
            },
            appPrelude: {
              mode: 'entry',
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: undefined,
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'const e=require("./common.js");App({})',
        imports: ['common.js'],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const appCode = bundle['app.js'].code
    expect(appCode).toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(appCode).not.toContain(APP_PRELUDE_CHUNK_MARKER)
  })

  it('emits synthetic request globals prelude in default require mode without user app.prelude file', async () => {
    const emittedAssets: Array<{ fileName: string, source: string, type: 'asset' }> = []
    const source = 'src/pages/issue-764/sourcemap.ts'
    const pageSource = [
      `/* ${REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER} */ const before = 1`,
      'const issue764SourcemapMarker = "issue 764 sourcemap marker"',
      'Page({ data: { before, issue764SourcemapMarker } })',
    ].join('\n')
    const state = createState({
      subPackageMeta: null,
      entriesMap: new Map([
        ['app', { type: 'app', path: 'app' }],
      ]),
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            injectWebRuntimeGlobals: {
              prelude: true,
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: undefined,
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: [
          'function vn(e={}){const t=e.targets??[`fetch`,`Headers`,`Request`,`Response`,`TextEncoder`,`TextDecoder`,`AbortController`,`AbortSignal`,`XMLHttpRequest`,`WebSocket`];return { fetch: Promise.resolve, Headers: Object, Request: Object, Response: Object, AbortController: Object, AbortSignal: Object, XMLHttpRequest: Object, WebSocket: Object, URL: Object, URLSearchParams: Object, Blob: Object, FormData: Object }}',
          `Object.defineProperty(vn,${JSON.stringify(REQUEST_GLOBAL_INSTALLER_MARKER)},{value:true});`,
          'Object.defineProperty(exports,`At`,{enumerable:!0,get:function(){return vn}})',
        ].join(''),
        imports: [],
        dynamicImports: [],
      },
      'axios.js': {
        type: 'chunk',
        fileName: 'axios.js',
        code: 'const common = require("./common.js");const supportsXhr = typeof XMLHttpRequest !== "undefined"',
        imports: ['common.js'],
        dynamicImports: [],
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        isEntry: true,
        code: 'require("./axios.js");App({})',
        imports: ['axios.js'],
        dynamicImports: [],
      },
      'pages/issue-764/sourcemap.js': {
        type: 'chunk',
        fileName: 'pages/issue-764/sourcemap.js',
        isEntry: true,
        code: pageSource,
        map: new MagicString(pageSource).generateMap({
          hires: 'boundary',
          includeContent: true,
          source,
        }),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({ emitFile: (asset: any) => emittedAssets.push(asset) }, {}, bundle)

    const axiosCode = bundle['axios.js'].code
    const pageChunk = bundle['pages/issue-764/sourcemap.js']
    const appPreludeAsset = emittedAssets.find(asset => asset.fileName === 'app.prelude.js')
    const generatedIndex = pageChunk.code.indexOf('issue 764 sourcemap marker')
    const generatedBeforeMarker = pageChunk.code.slice(0, generatedIndex).split('\n')
    const generatedMarkerLinePrefix = generatedBeforeMarker[generatedBeforeMarker.length - 1]
    const originalPosition = originalPositionFor(new TraceMap(pageChunk.map), {
      line: generatedBeforeMarker.length,
      column: generatedMarkerLinePrefix?.length ?? 0,
    })
    expect(axiosCode).toContain(`/* ${APP_PRELUDE_REQUIRE_MARKER} */require("./app.prelude.js")`)
    expect(pageChunk.code).toContain(`/* ${APP_PRELUDE_REQUIRE_MARKER} */require("../../app.prelude.js")`)
    expect(originalPosition.source).toBe(source)
    expect(originalPosition.line).toBe(2)
    expect(appPreludeAsset?.source).toContain(`/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`)
    expect(appPreludeAsset?.source).toContain('"XMLHttpRequest"')
    expect(appPreludeAsset?.source).not.toContain(APP_PRELUDE_CHUNK_MARKER)
  })

  it('patches axios chunk defaults env through emit injection', async () => {
    const state = createState({
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              axios: '^1.8.0',
            },
          },
          weappViteConfig: {
            injectRequestGlobals: true,
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'axios.js': {
        type: 'chunk',
        fileName: 'axios.js',
        moduleIds: [
          '/project/node_modules/.pnpm/axios@1.15.0/node_modules/axios/index.js',
        ],
        code: [
          `/* ${REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER} */ var fetch = globalThis.fetch; var Request = globalThis.Request; var Response = globalThis.Response;`,
          'function axios(){}',
          'axios.Axios = function Axios(){}',
          'axios.defaults = { env: {} }',
          'Object.defineProperty(exports,`t`,{enumerable:true,get:function(){return axios}})',
        ].join('\n'),
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const code = bundle['axios.js'].code
    expect(code).toContain('__wvAXFE__')
    expect(code).toContain('__wvAX__.defaults.env = {')
    expect(code).toContain('Request,')
    expect(code).toContain('Response,')
    expect(code).toContain('fetch,')
  })

  it.each(['fetch', 'AbortController'])('does not patch axios or install eager state in native mode for %s', async (target) => {
    const state = createState({
      nativeWebRuntimeInjectEnabled: true,
      nativeWebRuntimeInjectPlan: {
        inject: { [target]: ['virtual:bindings', target] },
        code: '',
        bindingTargets: [target],
        globalTargets: [],
      },
      ctx: {
        configService: {
          packageJson: { dependencies: { axios: '^1.8.0' } },
          weappViteConfig: {
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: {
              enabled: true,
              targets: [target],
            },
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'axios.js': {
        type: 'chunk',
        fileName: 'axios.js',
        moduleIds: ['/project/node_modules/.pnpm/axios@1.15.0/node_modules/axios/index.js'],
        code: 'export const value = 1',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['axios.js'].code).toBe('export const value = 1')
  })

  it('emits scoped app prelude modules and injects require calls by default', async () => {
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        scanService: {
          subPackageMap: new Map([
            ['subpackages/normal', {
              entries: [],
              subPackage: {
                root: 'subpackages/normal',
                pages: [],
              },
            }],
          ]),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
      'pages/home/index.js': {
        type: 'chunk',
        fileName: 'pages/home/index.js',
        code: 'Page({})',
        imports: [],
        dynamicImports: [],
      },
      'subpackages/normal/pages/home/index.js': {
        type: 'chunk',
        fileName: 'subpackages/normal/pages/home/index.js',
        code: 'Page({})',
        imports: [],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    expect(bundle['app.js'].code).toContain('require("./app.prelude.js")')
    expect(bundle['app.js'].code).not.toContain(APP_PRELUDE_CHUNK_MARKER)
    expect(bundle['pages/home/index.js'].code).toContain('require("../../app.prelude.js")')
    expect(bundle['subpackages/normal/pages/home/index.js'].code).toContain('require("../../app.prelude.js")')
    expect(bundle['app.prelude.js']).toMatchObject({
      type: 'asset',
      fileName: 'app.prelude.js',
    })
    expect(bundle['subpackages/normal/app.prelude.js']).toMatchObject({
      type: 'asset',
      fileName: 'subpackages/normal/app.prelude.js',
    })
    expect(String(bundle['app.prelude.js'].source)).toContain(APP_PRELUDE_CHUNK_MARKER)
    expect(String(bundle['subpackages/normal/app.prelude.js'].source)).toContain(APP_PRELUDE_CHUNK_MARKER)
    expect(emitFile).toHaveBeenCalledTimes(2)
  })

  it('injects app prelude code into every chunk when mode is inline while preserving directives', async () => {
    const state = createState({
      ctx: {
        configService: {
          weappViteConfig: {
            appPrelude: {
              mode: 'inline',
            },
          },
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: '"use strict";const common = 1;',
        imports: [],
        dynamicImports: [],
      },
      'pkg/pages/home.js': {
        type: 'chunk',
        fileName: 'pkg/pages/home.js',
        code: '"use strict";const page = 1;',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['common.js'].code.startsWith(`"use strict";/* ${APP_PRELUDE_CHUNK_MARKER} */`)).toBe(true)
    expect(bundle['common.js'].code).toContain(APP_PRELUDE_GUARD_KEY)
    expect(bundle['common.js'].code).toContain('globalThis.__probe =')
    expect(bundle['pkg/pages/home.js'].code).toContain(APP_PRELUDE_GUARD_KEY)
  })

  it('injects app prelude code into entry chunks only when mode is entry', async () => {
    const state = createState({
      entriesMap: new Map([
        ['/project/src/app.ts', {
          path: '/project/src/app.ts',
          type: 'app',
        }],
        ['/project/src/pages/home/index.ts', {
          path: '/project/src/pages/home/index.ts',
          type: 'page',
        }],
        ['/project/src/components/card/index.ts', {
          path: '/project/src/components/card/index.ts',
          type: 'component',
        }],
      ]),
      ctx: {
        configService: {
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          weappViteConfig: {
            appPrelude: {
              mode: 'entry',
            },
          },
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
      'pages/home/index.js': {
        type: 'chunk',
        fileName: 'pages/home/index.js',
        code: 'Page({})',
        imports: [],
        dynamicImports: [],
      },
      'components/card/index.js': {
        type: 'chunk',
        fileName: 'components/card/index.js',
        code: 'Component({})',
        imports: [],
        dynamicImports: [],
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        code: 'const shared = 1;',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['app.js'].code).toContain(APP_PRELUDE_CHUNK_MARKER)
    expect(bundle['pages/home/index.js'].code).toContain(APP_PRELUDE_CHUNK_MARKER)
    expect(bundle['components/card/index.js'].code).toContain(APP_PRELUDE_CHUNK_MARKER)
    expect(bundle['common.js'].code).not.toContain(APP_PRELUDE_CHUNK_MARKER)
  })

  it('injects app prelude code into independent subpackage chunks', async () => {
    const state = createState({
      ctx: {
        configService: {
          weappViteConfig: {
            appPrelude: {
              mode: 'inline',
            },
          },
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'pkg-indep/common.js': {
        type: 'chunk',
        fileName: 'pkg-indep/common.js',
        code: 'const value = 1;',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['pkg-indep/common.js'].code.startsWith(`/* ${APP_PRELUDE_CHUNK_MARKER} */`)).toBe(true)
    expect(bundle['pkg-indep/common.js'].code).toContain('globalThis.__probe =')
  })

  it('replaces import.meta.filename inside app prelude before injecting runtime guard', async () => {
    readFileMock.mockResolvedValueOnce([
      'const entry = import.meta.filename',
      'globalThis.__probe = entry',
    ].join('\n'))

    const state = createState({
      ctx: {
        configService: {
          weappViteConfig: {
            appPrelude: {
              mode: 'inline',
            },
          },
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['app.js'].code).toContain('"/app.prelude.ts"')
    expect(bundle['app.js'].code).not.toContain('import.meta.filename')
    expect(bundle['app.js'].code).toContain(APP_PRELUDE_GUARD_KEY)
  })

  it('emits scoped app prelude modules and injects require calls when mode is require', async () => {
    const state = createState({
      subPackageMeta: undefined,
      ctx: {
        configService: {
          weappViteConfig: {
            appPrelude: {
              mode: 'require',
            },
          },
        },
        scanService: {
          subPackageMap: new Map([
            ['subpackages/normal', {
              entries: [],
              subPackage: {
                root: 'subpackages/normal',
                pages: [],
              },
            }],
          ]),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
      'subpackages/normal/pages/home/index.js': {
        type: 'chunk',
        fileName: 'subpackages/normal/pages/home/index.js',
        code: 'Page({})',
        imports: [],
        dynamicImports: [],
      },
    } as any

    const emitFile = vi.fn((asset: any) => {
      bundle[asset.fileName] = {
        type: 'asset',
        fileName: asset.fileName,
        source: asset.source,
      }
    })

    await hook.call({ emitFile }, {}, bundle)

    expect(bundle['app.js'].code).toContain(APP_PRELUDE_REQUIRE_MARKER)
    expect(bundle['app.js'].code).toContain('require("./app.prelude.js")')
    expect(bundle['subpackages/normal/pages/home/index.js'].code).toContain(APP_PRELUDE_REQUIRE_MARKER)
    expect(bundle['subpackages/normal/pages/home/index.js'].code).toContain('require("../../app.prelude.js")')

    expect(bundle['app.prelude.js']).toMatchObject({
      type: 'asset',
      fileName: 'app.prelude.js',
    })
    expect(String(bundle['app.prelude.js'].source)).toContain(APP_PRELUDE_CHUNK_MARKER)
    expect(String(bundle['app.prelude.js'].source)).toContain(APP_PRELUDE_GUARD_KEY)
    expect(bundle['subpackages/normal/app.prelude.js']).toMatchObject({
      type: 'asset',
      fileName: 'subpackages/normal/app.prelude.js',
    })
    expect(emitFile).toHaveBeenCalledTimes(2)
  })

  it('skips app prelude injection when disabled explicitly', async () => {
    const state = createState({
      ctx: {
        configService: {
          weappViteConfig: {
            appPrelude: false,
          },
        },
        scanService: {
          subPackageMap: new Map(),
          appEntry: {
            preludePath: '/project/src/app.prelude.ts',
          },
        },
      },
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'App({})',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['app.js'].code).not.toContain(APP_PRELUDE_CHUNK_MARKER)
  })
})
