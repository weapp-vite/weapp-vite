import type { ViteDevServer } from 'vite'
import type { CorePluginState } from '../helpers'
import { fs } from '@weapp-core/shared/fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'vue/compiler-sfc'
import { resolveVueSfcHmrSignatures } from 'wevu/compiler'
import { attachDevModuleGraphHost } from '../../../moduleGraph/host'
import { createModuleGraphService } from '../../../moduleGraph/service'
import { createRuntimeState } from '../../../runtime/runtimeState'
import { storeVueSfcHmrSignatures } from '../../../runtime/storeVueSfcHmrSignatures'
import { registerManagedTailwindcssEntries } from '../../tailwindcssMarker'
import { invalidateEntryForSidecar as invalidateSidecarOwnership } from '../../utils/invalidateEntry/sidecar'
import * as vueSfcReader from '../../utils/vueSfc'
import { createBuildStartHook, createWatchChangeHook } from './watch'

const invalidateFileCacheMock = vi.hoisted(() => vi.fn())
const invalidateEntryForSidecarMock = vi.hoisted(() => vi.fn(async () => {}))
const collectAffectedScriptsAndImportersMock = vi.hoisted(() => vi.fn(async () => ({
  importers: new Set<string>(),
  scripts: new Set<string>(),
})))
const extractCssImportDependenciesMock = vi.hoisted(() => vi.fn(async () => {}))
const findCssEntryMock = vi.hoisted(() => vi.fn(async () => ({ path: null })))
const findJsEntryMock = vi.hoisted(() => vi.fn(async () => ({ path: null })))
const findVueEntryMock = vi.hoisted(() => vi.fn(async () => undefined))
const invalidateSharedStyleCacheMock = vi.hoisted(() => vi.fn())
const isTemplateMock = vi.hoisted(() => vi.fn(() => false))
const collectAffectedEntriesMock = vi.hoisted(() => vi.fn(() => new Set<string>()))
const collectAffectedEntriesFromSharedChunksMock = vi.hoisted(() => vi.fn(() => new Set<string>()))
const collectAffectedSharedChunksMock = vi.hoisted(() => vi.fn(() => new Set<string>()))
const collectAffectedSharedChunkEntriesAndChunksMock = vi.hoisted(() => vi.fn(() => ({
  affectedChunks: new Set<string>(),
  affectedEntries: new Set<string>(),
})))
const loggerSuccessMock = vi.hoisted(() => vi.fn())

vi.mock('../../utils/cache', () => ({
  invalidateFileCache: invalidateFileCacheMock,
}))

vi.mock('../../utils/invalidateEntry', () => ({
  ensureSidecarWatcher: vi.fn(),
  invalidateEntryForSidecar: invalidateEntryForSidecarMock,
}))

vi.mock('../../utils/invalidateEntry/cssGraph', () => ({
  collectAffectedScriptsAndImporters: collectAffectedScriptsAndImportersMock,
  extractCssImportDependencies: extractCssImportDependenciesMock,
}))

vi.mock('../../css/shared/preprocessor', () => ({
  invalidateSharedStyleCache: invalidateSharedStyleCacheMock,
}))

vi.mock('../../../utils/file', () => ({
  findCssEntry: findCssEntryMock,
  findJsEntry: findJsEntryMock,
  findVueEntry: findVueEntryMock,
  isTemplate: isTemplateMock,
}))

vi.mock('../helpers', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('../helpers')
  return {
    ...actual,
    collectAffectedEntries: collectAffectedEntriesMock,
    collectAffectedEntriesFromSharedChunks: collectAffectedEntriesFromSharedChunksMock,
    collectAffectedSharedChunkEntriesAndChunks: collectAffectedSharedChunkEntriesAndChunksMock,
    collectAffectedSharedChunks: collectAffectedSharedChunksMock,
  }
})

vi.mock('../../../logger', () => ({
  default: {
    success: loggerSuccessMock,
  },
}))

function createState(overrides: Record<string, any> = {}) {
  return {
    ctx: {
      scanService: {
        markDirty: vi.fn(),
        loadAppEntry: vi.fn(async () => undefined),
        appEntry: undefined,
        independentSubPackageMap: new Map(),
        markIndependentDirty: vi.fn(),
      },
      buildService: {
        invalidateIndependentOutput: vi.fn(),
        requestConfigRestart: vi.fn(),
      },
      moduleGraphService: {
        bindBuildContext: vi.fn(),
        bindPluginContext: vi.fn(),
        collectAffectedEntries: collectAffectedEntriesMock,
        getPendingChanges: vi.fn(() => []),
        hasModule: (id: string) => collectAffectedEntriesMock(id).size > 0,
        invalidate: collectAffectedEntriesMock,
        requestTopologyRescan: vi.fn(),
        consumeTopologyRescan: vi.fn(() => undefined),
        removeEntryDependencies: vi.fn(),
      },
      configService: {
        platform: 'weapp',
        multiPlatform: {
          enabled: false,
          projectConfigRoot: 'config',
          targets: ['weapp'],
        },
        absoluteSrcRoot: '/project/src',
        outDir: '/project/dist',
        relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
        relativeCwd: (id: string) => id.replace('/project/', ''),
        weappViteConfig: {},
        cwd: '/project',
        packageJson: {},
        isDev: true,
        configFileDependencies: [],
      },
      wxmlService: {
        scan: vi.fn(async () => null),
        getImporters: vi.fn(() => new Set<string>()),
        getImporterDependencyKind: vi.fn(() => undefined),
      },
      autoRoutesService: {
        isRouteFile: vi.fn(() => false),
        handleFileChange: vi.fn(async () => false),
      },
      runtimeState: {
        css: createRuntimeState().css,
        glassEasel: {
          analysisByOwner: new Map(),
          warnedDiagnostics: new Set(),
          silent: false,
        },
        wxml: {
          tokenMap: new Map(),
        },
        build: {
          hmr: {
            profile: {},
            vueEntryHasTemplate: new Map(),
            vueEntrySfcSignatures: new Map(),
            vueEntryStyleBindings: new Map(),
            vueEntryContentSignatures: new Map(),
            vueEntryTemplateContentSignatures: new Map(),
            vueEntryScriptContentSignatures: new Map(),
            vueEntryTailwindContentSignatures: new Map(),
            vueEntryTailwindTemplateContentSignatures: new Map(),
            vueEntryTailwindScriptContentSignatures: new Map(),
            dirtyVueEntryIds: new Set(),
          },
        },
      },
    },
    subPackageMeta: null,
    loadEntry: {
      invalidateResolveCache: vi.fn(),
    },
    emitDirtyEntries: vi.fn(async () => {}),
    buildTarget: 'app',
    loadedEntrySet: new Set<string>(),
    entriesMap: new Map<string, { type: string }>(),
    jsonEmitFilesMap: new Map(),
    pendingJsonEmitFilesMap: new Map(),
    markEntryDirty: vi.fn(),
    hmrState: {
      didEmitAllEntries: false,
      hasBuiltOnce: true,
      affectedSharedChunkIds: new Set<string>(),
      lastHmrEntryIds: new Set<string>(),
      lastEmittedEntryIds: new Set<string>(),
      skipSharedChunkRefresh: false,
    },
    outputChunksByModule: new Map(),
    hmrSharedChunkImporters: new Map(),
    hmrSharedChunksByEntry: new Map(),
    resolvedEntryMap: new Map(),
    ...overrides,
  } as any
}

function setVueEntrySfcSignatures(state: CorePluginState, filename: string, source: string) {
  storeVueSfcHmrSignatures(
    state.ctx.runtimeState.build.hmr,
    filename,
    resolveVueSfcHmrSignatures(source, filename),
  )
}

describe('core lifecycle watch hook', () => {
  it('stores provider-neutral Vue SFC content signatures', () => {
    const state = createState()
    const filename = '/project/src/pages/index.vue'
    const source = '<template><view class="page" /></template>'

    setVueEntrySfcSignatures(state, filename, source)

    const signatures = resolveVueSfcHmrSignatures(source, filename)
    expect(state.ctx.runtimeState.build.hmr.vueEntryContentSignatures?.get(filename)).toEqual(signatures.contentSignatures)
    expect(state.ctx.runtimeState.build.hmr.vueEntryTemplateContentSignatures?.get(filename)).toEqual(signatures.templateContentSignatures)
    expect(state.ctx.runtimeState.build.hmr.vueEntryScriptContentSignatures?.get(filename)).toEqual(signatures.scriptContentSignatures)
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(fs, 'pathExists').mockResolvedValue(false)
    findCssEntryMock.mockResolvedValue({ path: null })
    findJsEntryMock.mockResolvedValue({ path: null })
    findVueEntryMock.mockResolvedValue(undefined)
    collectAffectedScriptsAndImportersMock.mockResolvedValue({
      importers: new Set<string>(),
      scripts: new Set<string>(),
    })
    isTemplateMock.mockReturnValue(false)
    collectAffectedEntriesMock.mockReturnValue(new Set())
    collectAffectedEntriesFromSharedChunksMock.mockReturnValue(new Set())
    collectAffectedSharedChunksMock.mockReturnValue(new Set())
    collectAffectedSharedChunkEntriesAndChunksMock.mockImplementation(() => ({
      affectedChunks: collectAffectedSharedChunksMock(),
      affectedEntries: collectAffectedEntriesFromSharedChunksMock(),
    }))
  })

  it.each([false, true])('invalidates missing optional style reads and leaves registration to its next owner scan: exists=%s', async (exists) => {
    const state = createState()
    const style = '/project/src/pages/index/index.wxss'
    const otherStyle = '/project/src/components/counter/index.wxss'
    const css = state.ctx.runtimeState.css
    css.sidecarImports.add(style)
    css.sidecarImports.add(otherStyle)
    css.transformedSidecarSource.set(style, { code: '.compiled {}', diskSource: '.original {}' })
    vi.mocked(fs.pathExists).mockResolvedValue(exists)
    if (!exists) {
      invalidateEntryForSidecarMock.mockImplementationOnce(() => invalidateSidecarOwnership(state.ctx, style, 'delete'))
    }

    await createWatchChangeHook(state)(style, { event: 'delete' })

    if (exists) {
      expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
    }
    else {
      expect(invalidateEntryForSidecarMock).toHaveBeenCalledWith(state.ctx, style, 'delete')
    }
    expect(css.sidecarImports.has(style)).toBe(true)
    expect(css.transformedSidecarSource.has(style)).toBe(exists)
    expect(css.sidecarImports.has(otherStyle)).toBe(true)
  })

  it('adds loaded config dependencies to dev build watch files', async () => {
    const state = createState()
    state.ctx.configService.configFileDependencies = [
      '/project/vite.config.mts',
      '/project/config/shared.ts',
    ]
    const addWatchFile = vi.fn()
    const buildStart = createBuildStartHook(state)

    await buildStart.call({ addWatchFile })

    expect(addWatchFile).toHaveBeenCalledWith('/project/vite.config.mts')
    expect(addWatchFile).toHaveBeenCalledWith('/project/config/shared.ts')
    expect(state.ctx.runtimeState.build.hmr.profile.buildStartMs).toBeTypeOf('number')
  })

  it('leaves config dependency watching to the attached host while retaining WXML dependencies', async () => {
    const state = createState()
    state.ctx.configService.configFileDependencies = [
      '/project/vite.config.mts',
      '/project/config/shared.ts',
    ]
    state.ctx.runtimeState.wxmlProcessing = {
      references: new Map([
        ['/project/template-rules.json', 1],
        ['/project/config/shared.ts', 1],
      ]),
    }
    const addWatchFile = vi.fn()
    const buildStart = createBuildStartHook(state)
    const detachHost = attachDevModuleGraphHost(state.ctx, {} as ViteDevServer)
    try {
      await buildStart.call({ addWatchFile })

      expect(addWatchFile.mock.calls).toEqual([['/project/template-rules.json']])
      expect(state.emitDirtyEntries).toHaveBeenCalledOnce()
    }
    finally {
      detachHost()
    }

    addWatchFile.mockClear()
    await buildStart.call({ addWatchFile })
    expect(addWatchFile).toHaveBeenCalledWith('/project/vite.config.mts')
    expect(addWatchFile).toHaveBeenCalledWith('/project/config/shared.ts')
  })

  it.each(['create', 'update', 'delete'] as const)('leaves config dependency %s to the attached host', async (event) => {
    const state = createState()
    state.ctx.configService.configFileDependencies = ['/project/config/shared.ts']
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    const detachHost = attachDevModuleGraphHost(state.ctx, {} as ViteDevServer)
    try {
      await createWatchChangeHook(state)('/project/config/shared.ts', { event })

      expect(state.ctx.buildService.requestConfigRestart).not.toHaveBeenCalled()
      expect(state.ctx.scanService.markDirty).not.toHaveBeenCalled()
      expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
      expect(state.ctx.onStatefulHmrSourceChange).not.toHaveBeenCalled()
      expect(state.ctx.runtimeState.build.hmr.profile).toEqual({})
    }
    finally {
      detachHost()
    }
  })

  it.each([
    ['/project/src/plugin', 'update'],
    ['/project/src/plugin', 'create'],
    ['/project/src/plugin', 'delete'],
    ['/shared/plugin', 'update'],
    ['/shared/plugin', 'create'],
    ['/shared/plugin', 'delete'],
  ] as const)('restarts the plugin manifest at %s after %s', async (pluginRoot, event) => {
    const state = createState({ buildTarget: 'plugin' })
    state.ctx.configService.pluginOnly = true
    state.ctx.configService.absolutePluginRoot = pluginRoot
    state.ctx.scanService.pluginJsonPath = event === 'create' ? undefined : `${pluginRoot}/plugin.json`
    const entry = `${pluginRoot}/main.ts`
    state.resolvedEntryMap.set(entry, {})

    await createWatchChangeHook(state)(`${pluginRoot}/plugin.json`, { event })

    expect(state.ctx.scanService.markDirty).toHaveBeenCalled()
    expect(state.ctx.buildService.requestConfigRestart).toHaveBeenCalledExactlyOnceWith('plugin')
    expect(state.markEntryDirty).toHaveBeenCalledWith(entry, 'direct')
  })

  it('restarts when a plugin manifest switches to another supported config extension', async () => {
    const state = createState({ buildTarget: 'plugin' })
    state.ctx.configService.pluginOnly = true
    state.ctx.configService.absolutePluginRoot = '/shared/plugin'
    state.ctx.scanService.pluginJsonPath = '/shared/plugin/plugin.json'

    await createWatchChangeHook(state)('/shared/plugin/plugin.json.ts', { event: 'create' })

    expect(state.ctx.buildService.requestConfigRestart).toHaveBeenCalledExactlyOnceWith('plugin')
  })

  it.each([
    [true, '/project/src/plugin.json'],
    [true, '/shared/plugin/config.json'],
    [false, '/shared/plugin/plugin.json'],
  ] as const)('does not restart another manifest owner (pluginOnly=%s, %s)', async (pluginOnly, file) => {
    const state = createState({ buildTarget: 'plugin' })
    state.ctx.configService.pluginOnly = pluginOnly
    state.ctx.configService.absolutePluginRoot = '/shared/plugin'
    state.ctx.scanService.pluginJsonPath = '/shared/plugin/plugin.json'

    await createWatchChangeHook(state)(file, { event: 'create' })

    expect(state.ctx.buildService.requestConfigRestart).not.toHaveBeenCalled()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('forwards the ingress event after asynchronous dirty processing without replacing its clock', async () => {
    let now = 10
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({ path: '/project/src/pages/hmr/index.ts' })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/pages/hmr/index.ts']))
    const state = createState()
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    const gate = Promise.withResolvers<void>()
    state.ctx.wxmlService.scan.mockImplementationOnce(() => gate.promise)
    const file = '/project/src/pages/hmr/index.wxml'
    const updating = createWatchChangeHook(state)(file, { event: 'update' })
    await vi.waitFor(() => expect(state.ctx.wxmlService.scan).toHaveBeenCalled())
    expect(state.ctx.onStatefulHmrSourceChange).not.toHaveBeenCalled()
    now = 50
    gate.resolve()
    await updating
    const profile = state.ctx.runtimeState.build.hmr.profile
    expect(profile.watchToDirtyMs).toBe(40)
    expect(profile.sourceEvents).toHaveLength(1)
    expect(profile.sourceEvents[0]).toEqual({ eventId: expect.any(String), event: 'update', file, receivedAtMs: 10 })
    expect(state.ctx.onStatefulHmrSourceChange).toHaveBeenCalledExactlyOnceWith(file, ['sidecar-direct:1'], profile.sourceEvents[0])
  })

  it('marks template sidecar updates as metadata entry dirties', async () => {
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/pages/hmr/index.ts',
    })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/pages/hmr/index.ts']))
    const state = createState()
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/pages/hmr/index.wxml', { event: 'update' })

    expect(state.ctx.wxmlService.scan).toHaveBeenCalledWith('/project/src/pages/hmr/index.wxml')
    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/pages/hmr/index.ts', 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['sidecar-direct:1'])
    expect(state.ctx.onStatefulHmrSourceChange).toHaveBeenCalledWith(
      '/project/src/pages/hmr/index.wxml',
      ['sidecar-direct:1'],
      state.ctx.runtimeState.build.hmr.profile.sourceEvents.at(-1),
    )
  })

  it('does not expand sidecar updates through stale shared chunk importers', async () => {
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/pages/hmr/index.ts',
    })
    collectAffectedEntriesFromSharedChunksMock.mockReturnValue(new Set([
      '/project/src/pages/hmr/index.ts',
      '/project/src/pages/other/index.ts',
    ]))
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/pages/hmr/index.ts']))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/pages/hmr/index.css', { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/pages/hmr/index.ts', 'metadata')
    expect(collectAffectedEntriesFromSharedChunksMock).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['style-sidecar:1'])
  })

  it('queries the source graph without widening a direct style sidecar update', async () => {
    const styleId = '/project/src/pages/hmr/index.scss'
    const entryId = '/project/src/pages/hmr/index.ts'
    findJsEntryMock.mockResolvedValue({
      path: entryId,
    })
    collectAffectedEntriesMock.mockReturnValue(new Set([entryId]))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook(styleId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'metadata')
    expect(collectAffectedEntriesMock).toHaveBeenCalledWith(styleId)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['style-sidecar:1'])
  })

  it('marks style sidecar updates separately for asset-only preloading', async () => {
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/components/x-child/index.ts',
    })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/components/x-child/index.ts']))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/components/x-child/index.wxss', { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/components/x-child/index.ts', 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['style-sidecar:1'])
  })

  it('maps emitted app side json updates back to the app entry', async () => {
    const appEntry = '/project/src/app.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([appEntry]))
    const state = createState({
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
      ]),
      jsonEmitFilesMap: new Map([
        [
          'sitemap.json',
          {
            fileName: 'sitemap.json',
            entry: {
              fileName: 'sitemap.json',
              jsonPath: '/project/src/sitemap.json',
              json: {},
              type: 'page',
            },
          },
        ],
      ]),
    })
    state.ctx.scanService.appEntry = {
      path: appEntry,
    }
    const hook = createWatchChangeHook(state)

    await hook('/project/src/sitemap.json', { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['json-sidecar:1'])
  })

  it('normalizes transient create events on emitted app side json back to updates', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(true)
    const appEntry = '/project/src/app.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([appEntry]))
    const state = createState({
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
      ]),
      jsonEmitFilesMap: new Map([
        [
          'sitemap.json',
          {
            fileName: 'sitemap.json',
            entry: {
              fileName: 'sitemap.json',
              jsonPath: '/project/src/sitemap.json',
              json: {},
              type: 'page',
            },
          },
        ],
      ]),
    })
    state.ctx.scanService.appEntry = {
      path: appEntry,
    }
    const hook = createWatchChangeHook(state)

    await hook('/project/src/sitemap.json', { event: 'create' })

    expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
    expect(state.markEntryDirty).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('update')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['json-sidecar:1'])
  })

  it('marks css importer vue entries from the source graph', async () => {
    const dependencyId = '/project/src/pages/index/hello.css'
    const vueEntry = '/project/src/pages/index/index.vue'
    collectAffectedEntriesMock.mockReturnValue(new Set([vueEntry]))
    collectAffectedEntriesFromSharedChunksMock.mockReturnValue(new Set([
      '/project/src/pages/other/index.vue',
    ]))
    const state = createState({
      loadedEntrySet: new Set([vueEntry]),
      resolvedEntryMap: new Map([
        [vueEntry, { id: vueEntry }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'update' })

    expect(extractCssImportDependenciesMock).toHaveBeenCalledWith(state.ctx, dependencyId)
    expect(state.markEntryDirty).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(vueEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds).toEqual(new Set([vueEntry]))
    expect(collectAffectedEntriesFromSharedChunksMock).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['style-sidecar:1'])
  })

  it('propagates shared css updates through the css importer graph', async () => {
    const dependencyId = '/project/src/shared/theme.wxss'
    const importerStyle = '/project/src/components/card/index.wxss'
    const importerEntry = '/project/src/components/card/index.js'
    collectAffectedScriptsAndImportersMock.mockResolvedValue({
      importers: new Set([importerStyle]),
      scripts: new Set([importerEntry]),
    })
    const state = createState({
      resolvedEntryMap: new Map([[importerEntry, { id: importerEntry }]]),
    })
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'update' })

    expect(collectAffectedScriptsAndImportersMock).toHaveBeenCalledWith(state.ctx, dependencyId)
    expect(state.markEntryDirty).toHaveBeenCalledWith(importerEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['css-importer:1'])
  })

  it.each(['jsx', 'tsx'] as const)('tracks %s entry cache invalidation for direct HMR', async (extension) => {
    const entry = `/project/src/pages/index/index.${extension}`
    collectAffectedEntriesMock.mockReturnValue(new Set([entry]))
    const state = createState({
      loadedEntrySet: new Set([entry]),
      resolvedEntryMap: new Map([[entry, { id: entry }]]),
    })
    const hook = createWatchChangeHook(state)

    await hook(entry, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entry, 'direct')
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds).toEqual(new Set([entry]))
  })

  it('does not force vue recompilation for dependency-only shared chunk updates', async () => {
    const sharedModuleId = '/project/src/shared/tokens.ts'
    const vueEntry = '/project/src/pages/index/index.vue'
    collectAffectedEntriesFromSharedChunksMock.mockReturnValue(new Set([vueEntry]))
    collectAffectedSharedChunksMock.mockReturnValue(new Set(['common.js']))
    const state = createState({
      resolvedEntryMap: new Map([
        [vueEntry, { id: vueEntry }],
      ]),
      outputChunksByModule: new Map([
        [sharedModuleId, new Set(['common.js'])],
      ]),
      hmrSharedChunkImporters: new Map([
        ['common.js', new Set([vueEntry])],
      ]),
    })
    state.ctx.moduleGraphService.getPendingChanges.mockReturnValue([
      { event: 'update', file: sharedModuleId },
    ])
    const hook = createWatchChangeHook(state)

    await hook(sharedModuleId, { event: 'update' })
    await createBuildStartHook(state).call({ addWatchFile: vi.fn() })

    expect(state.markEntryDirty).toHaveBeenCalledWith(vueEntry, 'dependency')
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds).toEqual(new Set())
    expect(state.hmrState.affectedSharedChunkIds).toEqual(new Set(['common.js']))
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['shared-chunk-source:1'])
  })

  it('treats atomic-save style creates as graph-backed sidecar updates', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(false)
    const dependencyId = '/project/src/pages/index/hello.css'
    const vueEntry = '/project/src/pages/index/index.vue'
    collectAffectedEntriesMock.mockReturnValue(new Set([vueEntry]))
    const state = createState({
      loadedEntrySet: new Set([vueEntry]),
      resolvedEntryMap: new Map([
        [vueEntry, { id: vueEntry }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'create' })

    expect(extractCssImportDependenciesMock).toHaveBeenCalledWith(state.ctx, dependencyId)
    expect(state.markEntryDirty).toHaveBeenCalledWith(vueEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds).toEqual(new Set([vueEntry]))
    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('create')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['style-sidecar:1'])
  })

  it('marks same-name vue entry dirty for external style sidecars', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(false)
    const styleId = '/project/src/pages/index/index.css'
    const vueEntry = '/project/src/pages/index/index.vue'
    findVueEntryMock.mockResolvedValue(vueEntry)
    const state = createState({
      resolvedEntryMap: new Map([
        [vueEntry, { id: vueEntry }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(styleId, { event: 'create' })

    expect(findJsEntryMock).toHaveBeenCalledWith('/project/src/pages/index/index')
    expect(findVueEntryMock).toHaveBeenCalledWith('/project/src/pages/index/index')
    expect(collectAffectedScriptsAndImportersMock).not.toHaveBeenCalled()
    expect(state.markEntryDirty).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(vueEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds).toEqual(new Set([vueEntry]))
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['style-sidecar:1'])
  })

  it('funnels an untracked style create through controlled topology rescan', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(false)
    const dependencyId = '/project/src/shared/styles/shared.scss'
    const pageEntry = '/project/src/pages/native/index.ts'
    const componentEntry = '/project/src/components/probe-card/index.ts'
    const state = createState({
      resolvedEntryMap: new Map([
        [pageEntry, { id: pageEntry }],
        [componentEntry, { id: componentEntry }],
      ]),
    })
    state.ctx.moduleGraphService.consumeTopologyRescan.mockReturnValue({
      files: new Set([dependencyId]),
      reasons: new Set(['sidecar-create']),
    })
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'create' })

    expect(extractCssImportDependenciesMock).toHaveBeenCalledWith(state.ctx, dependencyId)
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(componentEntry, 'dependency')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['topology-full-rescan:2'])
  })

  it('treats created existing shared templates as graph-backed updates after atomic saves', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(true)
    isTemplateMock.mockReturnValue(true)
    const sharedTemplate = '/project/src/shared/templates/card.wxml'
    const importerTemplate = '/project/src/pages/native/index.wxml'
    const importerEntry = '/project/src/pages/native/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([importerEntry]))
    findJsEntryMock.mockImplementation(async (basePath: string) => {
      if (basePath === '/project/src/pages/native/index') {
        return { path: importerEntry }
      }
      return { path: null }
    })
    const state = createState()
    state.ctx.wxmlService.getImporters.mockImplementation((value: string) => {
      return value === sharedTemplate ? new Set([importerTemplate]) : new Set()
    })
    state.ctx.wxmlService.getImporterDependencyKind.mockImplementation((dep: string, importer: string) => {
      return dep === sharedTemplate && importer === importerTemplate ? 'template-import' : undefined
    })
    const hook = createWatchChangeHook(state)

    await hook(sharedTemplate, { event: 'create' })

    expect(state.ctx.wxmlService.scan).toHaveBeenCalledWith(sharedTemplate)
    expect(state.markEntryDirty).toHaveBeenCalledWith(importerEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['sidecar-direct:1'])
  })

  it('uses the bundler graph for transitive wxml importer updates', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(true)
    isTemplateMock.mockReturnValue(true)
    const sharedTemplate = '/project/src/shared/templates/root.wxml'
    const intermediateTemplate = '/project/src/shared/templates/intermediate.wxml'
    const importerTemplate = '/project/src/pages/native/index.wxml'
    const importerEntry = '/project/src/pages/native/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([importerEntry]))
    findJsEntryMock.mockImplementation(async (basePath: string) => {
      if (basePath === '/project/src/pages/native/index') {
        return { path: importerEntry }
      }
      return { path: null }
    })
    const state = createState()
    state.ctx.wxmlService.getImporters.mockImplementation((value: string) => {
      if (value === sharedTemplate) {
        return new Set([intermediateTemplate])
      }
      if (value === intermediateTemplate) {
        return new Set([importerTemplate])
      }
      return new Set()
    })
    state.ctx.wxmlService.getImporterDependencyKind.mockImplementation((dep: string, importer: string) => {
      if (dep === sharedTemplate && importer === intermediateTemplate) {
        return 'template-import'
      }
      if (dep === intermediateTemplate && importer === importerTemplate) {
        return 'template-import'
      }
      return undefined
    })
    const hook = createWatchChangeHook(state)

    await hook(sharedTemplate, { event: 'create' })

    expect(collectAffectedEntriesMock).toHaveBeenCalledWith(sharedTemplate)
    expect(state.markEntryDirty).toHaveBeenCalledWith(importerEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['sidecar-direct:1'])
  })

  it('keeps include-driven wxml importer updates on the module graph path', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(true)
    isTemplateMock.mockReturnValue(true)
    const sharedTemplate = '/project/src/shared/templates/partial.wxml'
    const importerTemplate = '/project/src/pages/native/index.wxml'
    const importerEntry = '/project/src/pages/native/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([importerEntry]))
    findJsEntryMock.mockImplementation(async (basePath: string) => {
      if (basePath === '/project/src/pages/native/index') {
        return { path: importerEntry }
      }
      return { path: null }
    })
    const state = createState()
    state.ctx.wxmlService.getImporters.mockImplementation((value: string) => {
      return value === sharedTemplate ? new Set([importerTemplate]) : new Set()
    })
    state.ctx.wxmlService.getImporterDependencyKind.mockImplementation((dep: string, importer: string) => {
      return dep === sharedTemplate && importer === importerTemplate ? 'template-include' : undefined
    })
    const hook = createWatchChangeHook(state)

    await hook(sharedTemplate, { event: 'create' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(importerEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['sidecar-direct:1'])
  })

  it('treats created existing shared wxs files as graph-backed updates after atomic saves', async () => {
    vi.mocked(fs.pathExists).mockResolvedValue(true)
    const sharedWxs = '/project/src/shared/wxs/format.wxs'
    const importerTemplate = '/project/src/pages/native/index.wxml'
    const importerEntry = '/project/src/pages/native/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([importerEntry]))
    findJsEntryMock.mockImplementation(async (basePath: string) => {
      if (basePath === '/project/src/pages/native/index') {
        return { path: importerEntry }
      }
      return { path: null }
    })
    const state = createState()
    state.ctx.wxmlService.getImporters.mockImplementation((value: string) => {
      return value === sharedWxs ? new Set([importerTemplate]) : new Set()
    })
    const hook = createWatchChangeHook(state)

    await hook(sharedWxs, { event: 'create' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(importerEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['sidecar-direct:1'])
  })

  it('marks html template updates as metadata entry dirties', async () => {
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/pages/hmr-html/index.ts',
    })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/pages/hmr-html/index.ts']))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/pages/hmr-html/index.html', { event: 'update' })

    expect(state.ctx.wxmlService.scan).toHaveBeenCalledWith('/project/src/pages/hmr-html/index.html')
    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/pages/hmr-html/index.ts', 'metadata')
  })

  it('marks json sidecar updates separately for asset-only preloading', async () => {
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/components/x-child/index.ts',
    })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/components/x-child/index.ts']))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/components/x-child/index.json', { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/components/x-child/index.ts', 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['json-sidecar:1'])
  })

  it('records watch-to-dirty profile for the latest hmr file event', async () => {
    const entryId = '/project/src/pages/hmr/index.ts'
    const state = createState({
      loadedEntrySet: new Set([entryId]),
    })
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'update' })

    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('update')
    expect(state.ctx.runtimeState.build.hmr.profile.eventId).toBeTypeOf('string')
    expect(state.ctx.runtimeState.build.hmr.profile.file).toBe(entryId)
    expect(state.ctx.runtimeState.build.hmr.profile.watchToDirtyMs).toBeTypeOf('number')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-direct:1'])
  })

  it.each([false, true, 'auto'] as const)('compiles Tailwind content regardless of the global refresh option %s', async (touchAppWxss) => {
    const appEntryId = '/project/src/app.ts'
    const pageEntryId = '/project/src/pages/hmr/index.vue'
    findCssEntryMock.mockResolvedValue({ path: '/project/src/app.css' })
    vi.spyOn(fs, 'readFile').mockResolvedValue('@import "tailwindcss";')
    const state = createState({
      loadedEntrySet: new Set([pageEntryId]),
      resolvedEntryMap: new Map([
        [appEntryId, { id: appEntryId }],
        [pageEntryId, { id: pageEntryId }],
      ]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    state.ctx.configService.weappViteConfig = { hmr: { touchAppWxss } }
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event: 'update' })

    expect(findCssEntryMock).toHaveBeenCalledWith(appEntryId, 'weapp')
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntryId, 'direct')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(invalidateSharedStyleCacheMock).toHaveBeenCalledTimes(1)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([
      'entry-direct:1',
      'tailwind-content:2',
    ])
  })

  it('keeps Tailwind content invalidation when the native app entry is outside the resolved entry map', async () => {
    const appEntryId = '/project/src/app.js'
    const pageEntryId = '/project/src/pages/hmr/index.js'
    findCssEntryMock.mockResolvedValue({ path: '/project/src/app.css' })
    vi.spyOn(fs, 'readFile').mockResolvedValue('@import "tailwindcss/utilities" source(none);')
    const state = createState({
      loadedEntrySet: new Set([pageEntryId]),
      resolvedEntryMap: new Map([[pageEntryId, { id: pageEntryId }]]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    registerManagedTailwindcssEntries(state.ctx, ['/project/src/app.css'])
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntryId, 'direct')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([
      'entry-direct:1',
      'tailwind-content:2',
    ])
  })

  it('reloads the app entry after a config change clears the scan cache', async () => {
    const appEntryId = '/project/src/app.js'
    const pageEntryId = '/project/src/pages/hmr/index.js'
    findCssEntryMock.mockResolvedValue({ path: '/project/src/app.css' })
    vi.spyOn(fs, 'readFile').mockResolvedValue('@import "tailwindcss";')
    const state = createState({
      loadedEntrySet: new Set([pageEntryId]),
      resolvedEntryMap: new Map([[pageEntryId, { id: pageEntryId }]]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    state.ctx.scanService.markDirty = vi.fn(() => {
      state.ctx.scanService.appEntry = undefined
    })
    state.ctx.scanService.loadAppEntry = vi.fn(async () => ({ path: appEntryId }))
    state.ctx.scanService.markDirty()
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event: 'update' })

    expect(state.ctx.scanService.loadAppEntry).toHaveBeenCalledTimes(1)
    expect(findCssEntryMock).toHaveBeenCalledWith(appEntryId, 'weapp')
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntryId, 'direct')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([
      'entry-direct:1',
      'tailwind-content:2',
    ])
  })

  it.each(['create', 'delete'] as const)('marks %s Tailwind content so the compiler can refresh utilities', async (event) => {
    const appEntryId = '/project/src/app.ts'
    const pageEntryId = '/project/src/pages/hmr/index.ts'
    findCssEntryMock.mockResolvedValue({ path: '/project/src/app.css' })
    vi.spyOn(fs, 'readFile').mockResolvedValue('@import "tailwindcss";')
    const state = createState({
      resolvedEntryMap: new Map([
        [appEntryId, { id: appEntryId }],
        [pageEntryId, { id: pageEntryId }],
      ]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event })

    expect(findCssEntryMock).toHaveBeenCalledWith(appEntryId, 'weapp')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(invalidateSharedStyleCacheMock).toHaveBeenCalledTimes(1)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(event === 'create'
      ? ['entry-direct:1', 'tailwind-content:2']
      : ['tailwind-content:1'])
  })

  it('uses standalone configured Tailwind CSS entries when the app has no style sidecar', async () => {
    const appEntryId = '/project/src/app.ts'
    const contentId = '/project/src/pages/hmr/index.ts'
    const standaloneStyle = '/project/styles/theme.css'
    findCssEntryMock.mockResolvedValue({ path: null })
    vi.spyOn(fs, 'readFile').mockResolvedValue('@import "tailwindcss";')
    const state = createState({
      resolvedEntryMap: new Map([[appEntryId, { id: appEntryId }]]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    registerManagedTailwindcssEntries(state.ctx, [standaloneStyle])
    const hook = createWatchChangeHook(state)

    await hook(contentId, { event: 'update' })

    expect(findCssEntryMock).toHaveBeenCalledWith(appEntryId, 'weapp')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(invalidateSharedStyleCacheMock).toHaveBeenCalledTimes(1)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['tailwind-content:1'])
    expect(fs.readFile).toHaveBeenCalledWith(standaloneStyle, 'utf8')
  })

  it('skips Tailwind content hmr when app style is not a Tailwind source', async () => {
    const appEntryId = '/project/src/app.ts'
    const pageEntryId = '/project/src/pages/hmr/index.vue'
    findCssEntryMock.mockResolvedValue({ path: '/project/src/app.scss' })
    vi.spyOn(fs, 'readFile').mockResolvedValue('.app { color: red; }')
    const state = createState({
      loadedEntrySet: new Set([pageEntryId]),
      resolvedEntryMap: new Map([
        [appEntryId, { id: appEntryId }],
        [pageEntryId, { id: pageEntryId }],
      ]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event: 'update' })

    expect(findCssEntryMock).toHaveBeenCalledWith(appEntryId, 'weapp')
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntryId, 'direct')
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(invalidateSharedStyleCacheMock).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-direct:1'])
  })

  it('skips Tailwind content hmr for vue script updates without content signature changes', async () => {
    const appEntryId = '/project/src/app.ts'
    const pageEntryId = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
const count = 1
const klass = 'text-red-500'
</script>

<template><view :class="klass">{{ count }}</view></template>`
    const nextSource = previousSource.replace('const count = 1', 'const count = 2')
    findCssEntryMock.mockResolvedValue({ path: '/project/src/app.css' })
    const state = createState({
      loadedEntrySet: new Set([pageEntryId]),
      resolvedEntryMap: new Map([
        [appEntryId, { id: appEntryId }],
        [pageEntryId, { id: pageEntryId }],
      ]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    setVueEntrySfcSignatures(state, pageEntryId, previousSource)
    vi.spyOn(fs, 'readFile').mockImplementation(async (file) => {
      return file === '/project/src/app.css' ? '@import "tailwindcss";' : nextSource
    })
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event: 'update' })

    expect(findCssEntryMock).not.toHaveBeenCalled()
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntryId, 'direct')
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(invalidateSharedStyleCacheMock).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-direct:1'])
  })

  it('keeps Tailwind content hmr for vue template class changes', async () => {
    const appEntryId = '/project/src/app.ts'
    const pageEntryId = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
const count = 1
</script>

<template><view class="text-red-500">{{ count }}</view></template>`
    const nextSource = previousSource.replace('text-red-500', 'text-blue-500')
    findCssEntryMock.mockResolvedValue({ path: '/project/src/app.css' })
    const state = createState({
      loadedEntrySet: new Set([pageEntryId]),
      resolvedEntryMap: new Map([
        [appEntryId, { id: appEntryId }],
        [pageEntryId, { id: pageEntryId }],
      ]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    setVueEntrySfcSignatures(state, pageEntryId, previousSource)
    vi.spyOn(fs, 'readFile').mockImplementation(async (file) => {
      return file === '/project/src/app.css' ? '@import "tailwindcss";' : nextSource
    })
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event: 'update' })

    expect(findCssEntryMock).toHaveBeenCalledWith(appEntryId, 'weapp')
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntryId, 'direct')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(invalidateSharedStyleCacheMock).toHaveBeenCalledTimes(1)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([
      'entry-mixed-asset:1',
      'tailwind-content:2',
    ])
  })

  it('does not mark app entry dirty for Tailwind content hmr without app style', async () => {
    const appEntryId = '/project/src/app.ts'
    const pageEntryId = '/project/src/pages/hmr/index.vue'
    findCssEntryMock.mockResolvedValue({ path: null })
    const state = createState({
      loadedEntrySet: new Set([pageEntryId]),
      resolvedEntryMap: new Map([
        [appEntryId, { id: appEntryId }],
        [pageEntryId, { id: pageEntryId }],
      ]),
    })
    state.ctx.scanService.appEntry = { path: appEntryId }
    const hook = createWatchChangeHook(state)

    await hook(pageEntryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntryId, 'direct')
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(appEntryId, 'metadata')
    expect(invalidateSharedStyleCacheMock).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-direct:1'])
  })

  it('skips emitted json path collection for update events', async () => {
    const entryId = '/project/src/pages/hmr/index.ts'
    const state = createState({
      loadedEntrySet: new Set([entryId]),
      jsonEmitFilesMap: new Map([
        ['app.json', {
          entry: {
            get jsonPath() {
              throw new Error('should not read emitted json paths on update')
            },
          },
        }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await expect(hook(entryId, { event: 'update' })).resolves.toBeUndefined()

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'direct')
  })

  it('treats config dependency updates as full dev rebuild triggers', async () => {
    const entryA = '/project/src/pages/a/index.ts'
    const entryB = '/project/src/components/card/index.ts'
    const state = createState({
      resolvedEntryMap: new Map([
        [entryA, { id: entryA }],
        [entryB, { id: entryB }],
      ]),
    })
    state.ctx.configService.configFileDependencies = [
      '/project/vite.config.mts',
      '/project/config/shared.ts',
    ]
    const hook = createWatchChangeHook(state)

    await hook('/project/vite.config.mts', { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(state.ctx.scanService.markDirty).toHaveBeenCalledTimes(1)
    expect(state.ctx.buildService.requestConfigRestart).toHaveBeenCalledWith('app')
    expect(state.markEntryDirty).toHaveBeenCalledWith(entryA, 'direct')
    expect(state.markEntryDirty).toHaveBeenCalledWith(entryB, 'direct')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['config-restart:2'])
  })

  it('ignores generated output changes inside outDir', async () => {
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/dist/pages/hmr/index.wxml', { event: 'update' })

    expect(state.markEntryDirty).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile).toEqual({})
  })

  it('ignores auto-routes generated file changes under src roots', async () => {
    const state = createState()
    state.ctx.configService.weappViteConfig = {
      autoRoutes: {
        persistentCache: 'src/pages/hmr/auto-routes.cache.json',
      },
    }
    const hook = createWatchChangeHook(state)

    await hook('/project/src/pages/hmr/.app.json.auto-routes-inline.ts', { event: 'create' })
    await hook('/project/src/pages/hmr/auto-routes.cache.json', { event: 'update' })

    expect(invalidateFileCacheMock).not.toHaveBeenCalled()
    expect(state.markEntryDirty).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile).toEqual({})
  })

  it('marks loaded script updates as direct entry dirties', async () => {
    const entryId = '/project/src/pages/hmr/index.ts'
    const state = createState({
      loadedEntrySet: new Set([entryId]),
    })
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'direct')
  })

  it('ignores main package entry changes in independent subpackage builds', async () => {
    const mainEntry = '/project/src/pages/index/index.vue'
    const state = createState({
      subPackageMeta: {
        subPackage: {
          root: 'subpackages/independent-a',
        },
      },
      loadedEntrySet: new Set([mainEntry]),
    })
    const hook = createWatchChangeHook(state)

    await hook(mainEntry, { event: 'update' })

    expect(state.markEntryDirty).not.toHaveBeenCalled()
    expect(loggerSuccessMock).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([])
  })

  it('marks declared page source updates as direct entry dirties even before they enter loadedEntrySet', async () => {
    const entryId = '/project/src/pages/logs/index.vue'
    const state = createState({
      entriesMap: new Map([
        ['pages/logs/index', { type: 'page' }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'direct')
  })

  it.each(['pages/logs/index.vue', 'app.vue', 'layouts/default.vue'])('does not invalidate an unchanged %s after its script update was compiled', async (relativeEntry) => {
    const state = createState()
    const entryId = `${state.ctx.configService.absoluteSrcRoot}/${relativeEntry}`
    const otherEntry = `${state.ctx.configService.absoluteSrcRoot}/pages/other/index.vue`
    const source = '<script setup>const count = 1</script><template><view>{{ count }}</view></template><style>view { color: red }</style>'
    const next = source.replace('count = 1', 'count = 2')
    state.loadedEntrySet.add(entryId)
    state.resolvedEntryMap.set(entryId, { id: entryId })
    state.resolvedEntryMap.set(otherEntry, { id: otherEntry })
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    state.ctx.moduleGraphService.recordChangedFile = vi.fn()
    collectAffectedEntriesMock.mockReturnValue(new Set([entryId, otherEntry]))
    setVueEntrySfcSignatures(state, entryId, source)
    vi.spyOn(fs, 'readFile').mockResolvedValue(next)
    const hook = createWatchChangeHook(state)
    await hook(entryId, { event: 'update' })
    expect(state.markEntryDirty).toHaveBeenCalled()

    setVueEntrySfcSignatures(state, entryId, next)
    vi.clearAllMocks()
    const profileBefore = structuredClone(state.ctx.runtimeState.build.hmr.profile)
    await hook(entryId, { event: 'update' })
    await hook(entryId, { event: 'update' })

    expect(state.markEntryDirty).not.toHaveBeenCalled()
    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(collectAffectedEntriesMock).not.toHaveBeenCalled()
    expect(invalidateFileCacheMock).not.toHaveBeenCalled()
    expect(state.ctx.moduleGraphService.recordChangedFile).not.toHaveBeenCalled()
    expect(state.ctx.onStatefulHmrSourceChange).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile).toEqual(profileBefore)
  })

  it.each(['style-sidecar', 'json-sidecar', 'sidecar-direct'])('preserves explicit %s invalidation when Vue source blocks are unchanged', async (cause) => {
    const state = createState()
    const entryId = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/index.vue`
    const source = '<template><view /></template><style src="./external.scss" />'
    state.loadedEntrySet.add(entryId)
    state.ctx.runtimeState.watcher = { sidecarDirtyFiles: new Map([[entryId, cause]]) }
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    setVueEntrySfcSignatures(state, entryId, source)
    vi.spyOn(fs, 'readFile').mockResolvedValue(source)

    await createWatchChangeHook(state)(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledExactlyOnceWith(entryId, 'metadata')
    expect(state.ctx.onStatefulHmrSourceChange).toHaveBeenCalledExactlyOnceWith(entryId, [`${cause}:1`], state.ctx.runtimeState.build.hmr.profile.sourceEvents.at(-1))
    expect(state.ctx.runtimeState.watcher.sidecarDirtyFiles.size).toBe(0)
  })

  it('preserves external stylesheet changes when the owning Vue source is unchanged', async () => {
    const state = createState()
    const entryId = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/index.vue`
    const stylesheet = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/external.scss`
    const source = '<template><view /></template><style src="./external.scss" />'
    state.loadedEntrySet.add(entryId)
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    setVueEntrySfcSignatures(state, entryId, source)
    collectAffectedEntriesMock.mockReturnValue(new Set([entryId]))
    vi.spyOn(fs, 'readFile').mockResolvedValue(source)

    await createWatchChangeHook(state)(stylesheet, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'metadata')
    expect(state.ctx.onStatefulHmrSourceChange).toHaveBeenCalledWith(stylesheet, ['style-sidecar:1'], state.ctx.runtimeState.build.hmr.profile.sourceEvents.at(-1))
  })

  it('classifies changed bindings from the active external stylesheet after a src switch', async () => {
    const state = createState()
    const entryId = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/index.vue`
    const previousStyle = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/index.css`
    const stylesheet = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/alternate.css`
    const source = '<template><view /></template><style>.page { color: v-bind(accentColor) }</style>'
    const parsed = parse(source, { filename: entryId })
    const read = vi.spyOn(vueSfcReader, 'readAndParseSfc').mockResolvedValue({ source, ...parsed })
    state.loadedEntrySet.add(entryId)
    state.ctx.runtimeState.build.hmr.vueEntryStyleBindings.set(entryId, { sources: [stylesheet], expressions: ['themeColor'] })
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    const hook = createWatchChangeHook(state)

    await hook(previousStyle, { event: 'update' })
    expect(read).not.toHaveBeenCalled()
    expect(state.markEntryDirty).not.toHaveBeenCalled()

    await hook(stylesheet, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledExactlyOnceWith(entryId, 'direct')
    expect(state.ctx.onStatefulHmrSourceChange).toHaveBeenLastCalledWith(stylesheet, ['entry-style-bindings:1'], state.ctx.runtimeState.build.hmr.profile.sourceEvents.at(-1))
  })

  it('retains ordinary style delivery when external CSS bindings are unchanged', async () => {
    const state = createState()
    const entryId = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/index.vue`
    const stylesheet = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/external.css`
    const source = '<template><view /></template><style>.page { color: v-bind(themeColor); background: pink }</style>'
    vi.spyOn(vueSfcReader, 'readAndParseSfc').mockResolvedValue({ source, ...parse(source, { filename: entryId }) })
    state.loadedEntrySet.add(entryId)
    state.ctx.runtimeState.build.hmr.vueEntryStyleBindings.set(entryId, { sources: [stylesheet], expressions: ['themeColor'] })
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    collectAffectedEntriesMock.mockReturnValue(new Set([entryId]))

    await createWatchChangeHook(state)(stylesheet, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledExactlyOnceWith(entryId, 'metadata')
    expect(state.ctx.onStatefulHmrSourceChange).toHaveBeenCalledExactlyOnceWith(stylesheet, ['style-sidecar:1'], state.ctx.runtimeState.build.hmr.profile.sourceEvents.at(-1))
  })

  it('preserves external style analysis failures instead of classifying them as a supported fallback', async () => {
    const state = createState()
    const entryId = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/index.vue`
    const stylesheet = `${state.ctx.configService.absoluteSrcRoot}/pages/logs/external.css`
    const failure = new SyntaxError('external style could not be parsed')
    vi.spyOn(vueSfcReader, 'readAndParseSfc').mockRejectedValue(failure)
    state.ctx.runtimeState.build.hmr.vueEntryStyleBindings.set(entryId, { sources: [stylesheet], expressions: ['themeColor'] })
    state.ctx.onStatefulHmrSourceChange = vi.fn()

    await expect(createWatchChangeHook(state)(stylesheet, { event: 'update' })).rejects.toBe(failure)

    expect(state.ctx.onStatefulHmrSourceChange).not.toHaveBeenCalled()
  })

  it('marks vue entry updates as metadata when only json macro content changed', async () => {
    const entryId = '/project/src/pages/logs/index.vue'
    const previousSource = `<script setup lang="ts">
definePageJson({ navigationBarTitleText: '首页' })
const count = 1
</script>

<template><view>{{ count }}</view></template>`
    const nextSource = previousSource.replace('首页', '新标题')
    const state = createState({
      loadedEntrySet: new Set([entryId]),
    })
    setVueEntrySfcSignatures(state, entryId, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-json-only:1'])
  })

  it('updates both generated script and assets when only the Vue template block changed', async () => {
    const entryId = '/project/src/pages/logs/index.vue'
    const previousSource = `<script setup lang="ts">
definePageJson({ navigationBarTitleText: '首页' })
const count = 1
</script>

<template><view>{{ count }}</view></template>`
    const nextSource = previousSource.replace('<view>{{ count }}</view>', '<view class="next">{{ count }}</view>')
    const state = createState({
      loadedEntrySet: new Set([entryId]),
    })
    setVueEntrySfcSignatures(state, entryId, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'direct')
    expect(collectAffectedEntriesMock).toHaveBeenCalledWith(entryId)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-mixed-asset:1'])
  })

  it('keeps vue entry updates direct when runtime script content changed', async () => {
    const entryId = '/project/src/pages/logs/index.vue'
    const previousSource = `<script setup lang="ts">
definePageJson({ navigationBarTitleText: '首页' })
const count = 1
</script>

<template><view>{{ count }}</view></template>`
    const nextSource = previousSource.replace('const count = 1', 'const count = 2')
    const state = createState({
      loadedEntrySet: new Set([entryId]),
    })
    setVueEntrySfcSignatures(state, entryId, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'direct')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-direct:1'])
  })

  it.each([
    ['template', '<view>{{ count }}</view>', '<view>changed {{ count }}</view>', 'entry-mixed-asset'],
    ['style', 'color: red', 'color: blue', 'entry-mixed-asset'],
    ['config', 'navigationBarTitleText: \'首页\'', 'navigationBarTitleText: \'新标题\'', 'entry-mixed-config'],
  ])('keeps mixed script and %s updates direct while requesting asset synchronization', async (_block, before, after, cause) => {
    const entryId = '/project/src/pages/logs/index.vue'
    const previousSource = `<script setup>
definePageJson({ navigationBarTitleText: '首页' })
const count = 1
</script><template><view>{{ count }}</view></template><style>view { color: red }</style>`
    const state = createState({ loadedEntrySet: new Set([entryId]) })
    const onSourceChange = vi.fn()
    state.ctx.onStatefulHmrSourceChange = onSourceChange
    setVueEntrySfcSignatures(state, entryId, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(previousSource.replace('const count = 1', 'const count = 2').replace(before, after))

    await createWatchChangeHook(state)(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'direct')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([`${cause}:1`])
    expect(onSourceChange).toHaveBeenCalledWith(entryId, [`${cause}:1`], state.ctx.runtimeState.build.hmr.profile.sourceEvents.at(-1))
  })

  it('normalizes transient create events on loaded vue entries back to metadata updates', async () => {
    const entryId = '/project/src/pages/logs/index.vue'
    const previousSource = `<script setup lang="ts">
definePageJson({ navigationBarTitleText: '首页' })
const count = 1
</script>

<template><view>{{ count }}</view></template>`
    const nextSource = previousSource.replace('首页', '新标题')
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const state = createState({
      loadedEntrySet: new Set([entryId]),
    })
    setVueEntrySfcSignatures(state, entryId, previousSource)
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'create' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'metadata')
    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('update')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-json-only:1'])
  })

  it('normalizes transient create events on resolved vue entries back to metadata updates', async () => {
    const entryId = '/project/src/pages/logs/index.vue'
    const previousSource = `<script setup lang="ts">
definePageJson({ navigationBarTitleText: '首页' })
const count = 1
</script>

<template><view>{{ count }}</view></template>`
    const nextSource = previousSource.replace('首页', '新标题')
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const state = createState({
      resolvedEntryMap: new Map([
        [entryId, { id: entryId }],
      ]),
    })
    setVueEntrySfcSignatures(state, entryId, previousSource)
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'create' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'metadata')
    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('update')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-json-only:1'])
  })

  it('normalizes transient create events on resolved sidecars back to updates', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/pages/hmr/index.ts',
    })
    const entryId = '/project/src/pages/hmr/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([entryId]))
    const state = createState({
      resolvedEntryMap: new Map([
        [entryId, { id: entryId }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook('/project/src/pages/hmr/index.wxml', { event: 'create' })

    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('update')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['sidecar-direct:1'])
  })

  it('normalizes transient delete events on loaded scripts back to updates', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    const entryId = '/project/src/pages/hmr/index.ts'
    const state = createState({
      loadedEntrySet: new Set([entryId]),
    })
    const graph = createModuleGraphService()
    graph.replaceEntryDependencies(entryId, 'template', ['/project/src/pages/hmr/index.wxml'])
    state.ctx.moduleGraphService = graph
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'delete' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'direct')
    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
    expect(loggerSuccessMock).toHaveBeenCalledWith('[update] src/pages/hmr/index.ts')
    expect(graph.collectAffectedEntries('/project/src/pages/hmr/index.wxml')).toEqual(new Set([entryId]))
  })

  it('marks page entries dirty when app.vue shell template changes', async () => {
    const appEntry = '/project/src/app.vue'
    const pageEntry = '/project/src/pages/hmr/index.vue'
    const componentEntry = '/project/src/components/card.vue'
    const state = createState({
      loadedEntrySet: new Set([appEntry]),
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
        [pageEntry, { id: pageEntry }],
        [componentEntry, { id: componentEntry }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(appEntry, { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(componentEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'direct')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([
      'app-shell-dependent:2',
      'entry-direct:1',
    ])
  })

  it('keeps app.vue json-only updates scoped to the app entry', async () => {
    const appEntry = '/project/src/app.vue'
    const pageEntry = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
defineAppJson({ window: { navigationBarTitleText: '首页' } })
</script>`
    const nextSource = previousSource.replace('首页', '新标题')
    const state = createState({
      loadedEntrySet: new Set([appEntry]),
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
        [pageEntry, { id: pageEntry }],
      ]),
    })
    setVueEntrySfcSignatures(state, appEntry, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(appEntry, { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-json-only:1'])
  })

  it('upgrades app.vue json-only updates when inline auto-routes changed', async () => {
    const appEntry = '/project/src/app.vue'
    const pageEntry = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
import routes from 'weapp-vite/auto-routes'

defineAppJson({ pages: routes.pages, window: { navigationBarTitleText: '首页' } })
</script>`
    const nextSource = previousSource.replace('首页', '新标题')
    const state = createState({
      loadedEntrySet: new Set([appEntry]),
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
        [pageEntry, { id: pageEntry }],
      ]),
      ctx: {
        ...createState().ctx,
        autoRoutesService: {
          isRouteFile: vi.fn(() => false),
          handleFileChange: vi.fn(async () => false),
          getSignature: vi.fn(() => 'new-routes'),
        },
      },
    })
    state.ctx.runtimeState.build.hmr.appEntryAutoRoutesSignature = 'old-routes'
    setVueEntrySfcSignatures(state, appEntry, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(appEntry, { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'direct')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-auto-routes:1'])
  })

  it('upgrades app.vue json-only updates when auto-routes signature needs confirmation', async () => {
    const appEntry = '/project/src/app.vue'
    const pageEntry = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
import routes from 'weapp-vite/auto-routes'

defineAppJson({ pages: routes.pages, window: { navigationBarTitleText: '首页' } })
</script>`
    const nextSource = previousSource.replace('首页', '新标题')
    const state = createState({
      loadedEntrySet: new Set([appEntry]),
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
        [pageEntry, { id: pageEntry }],
      ]),
      ctx: {
        ...createState().ctx,
        autoRoutesService: {
          isRouteFile: vi.fn(() => false),
          handleFileChange: vi.fn(async () => false),
          getSignature: vi.fn(() => 'new-routes'),
        },
      },
    })
    state.ctx.runtimeState.build.hmr.appEntryAutoRoutesSignature = undefined
    setVueEntrySfcSignatures(state, appEntry, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(appEntry, { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'direct')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-auto-routes:1'])
  })

  it('keeps app.vue style-only updates scoped to the app entry', async () => {
    const appEntry = '/project/src/app.vue'
    const pageEntry = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
defineAppJson({ window: { navigationBarTitleText: '首页' } })
</script>

<style>
page { color: red; }
</style>`
    const nextSource = previousSource.replace('color: red;', 'color: blue;')
    const state = createState({
      loadedEntrySet: new Set([appEntry]),
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
        [pageEntry, { id: pageEntry }],
      ]),
    })
    setVueEntrySfcSignatures(state, appEntry, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(appEntry, { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'metadata')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-style-only:1'])
  })

  it('invalidates app shell dependents when app.vue gains a template', async () => {
    const appEntry = '/project/src/app.vue'
    const pageEntry = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
defineAppJson({ window: { navigationBarTitleText: '首页' } })
</script>

<style>
page { color: red; }
</style>`
    const nextSource = `${previousSource}

<template>
  <view class="happy"><slot /></view>
</template>`
    const state = createState({
      loadedEntrySet: new Set([appEntry]),
      resolvedEntryMap: new Map([
        [appEntry, { id: appEntry }],
        [pageEntry, { id: pageEntry }],
      ]),
    })
    setVueEntrySfcSignatures(state, appEntry, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(appEntry, { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'direct')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual([
      'app-shell-dependent:1',
      'entry-direct:1',
    ])
  })

  it('maps app.vue shell topology changes to the concrete app script entry', async () => {
    const appVueEntry = '/project/src/app.vue'
    const appScriptEntry = '/project/src/app.ts'
    const pageEntry = '/project/src/pages/hmr/index.vue'
    const previousSource = `<script setup lang="ts">
defineAppJson({ window: { navigationBarTitleText: '首页' } })
</script>`
    const nextSource = `${previousSource}

<template>
  <view class="happy"><slot /></view>
</template>

<style>.happy { min-height: 100vh; }</style>`
    const baseState = createState({
      loadedEntrySet: new Set([appScriptEntry]),
      resolvedEntryMap: new Map([
        [appScriptEntry, { id: appScriptEntry }],
        [pageEntry, { id: pageEntry }],
      ]),
    })
    const state = {
      ...baseState,
      ctx: {
        ...baseState.ctx,
        scanService: {
          ...baseState.ctx.scanService,
          appEntry: {
            path: appScriptEntry,
          },
        },
      },
    }
    setVueEntrySfcSignatures(state, appVueEntry, previousSource)
    vi.spyOn(fs, 'readFile').mockResolvedValue(nextSource)
    const hook = createWatchChangeHook(state)

    await hook(appVueEntry, { event: 'update' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appScriptEntry, 'direct')
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(appVueEntry, 'direct')
  })

  it('does not mark deleted declared page entries as direct dirties after a real delete', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(false)
    const entryId = '/project/src/pages/logs/hmr-added.vue'
    const state = createState({
      entriesMap: new Map([
        ['pages/logs/hmr-added', { type: 'page' }],
      ]),
    })
    const graph = createModuleGraphService()
    const sharedStyle = '/project/src/shared.css'
    const survivingEntry = '/project/src/pages/other.vue'
    graph.replaceEntryDependencies(entryId, 'style', [sharedStyle])
    graph.replaceEntryDependencies(entryId, 'template', ['/project/src/pages/logs/hmr-added.wxml'])
    graph.replaceEntryDependencies(survivingEntry, 'style', [sharedStyle])
    state.ctx.moduleGraphService = graph
    state.ctx.runtimeState.wxml.tokenMap.set(entryId, { code: '', deps: [] })
    state.ctx.runtimeState.glassEasel.analysisByOwner.set('output:main:pages/logs/hmr-added.js', {
      kind: 'output',
      scope: 'main',
      detected: false,
      diagnostics: new Map(),
      sourceIds: new Set([entryId]),
    })
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'delete' })

    expect(state.markEntryDirty).not.toHaveBeenCalledWith(entryId, 'direct')
    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(invalidateEntryForSidecarMock).toHaveBeenCalledWith(state.ctx, entryId, 'delete')
    expect(graph.hasModule(entryId)).toBe(false)
    expect(graph.hasModule('/project/src/pages/logs/hmr-added.wxml')).toBe(false)
    expect(graph.collectAffectedEntries(sharedStyle)).toEqual(new Set([survivingEntry]))
    expect(state.ctx.runtimeState.wxml.tokenMap.has(entryId)).toBe(false)
    expect(state.ctx.runtimeState.glassEasel.analysisByOwner.size).toBe(0)
  })

  it('syncs auto-routes state before rebuilding a truly deleted route file', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(false)
    const entryId = '/project/src/pages/logs/hmr-added.vue'
    const appEntry = '/project/src/app.vue'
    const baseState = createState()
    const onTopologyChange = vi.fn()
    const state = {
      ...baseState,
      resolvedEntryMap: new Map([[appEntry, { id: appEntry }]]),
      ctx: {
        ...baseState.ctx,
        onStatefulHmrSourceChange: onTopologyChange,
        scanService: {
          ...baseState.ctx.scanService,
          appEntry: {
            path: appEntry,
          },
        },
        autoRoutesService: {
          isRouteFile: vi.fn((id: string) => id === entryId),
          handleFileChange: vi.fn(async () => true),
        },
      },
    }
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'delete' })

    expect(state.ctx.autoRoutesService.handleFileChange).toHaveBeenCalledWith(entryId, 'delete')
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'direct')
    expect(onTopologyChange).toHaveBeenCalledWith(appEntry, ['entry-graph-changed'])
    expect(invalidateFileCacheMock).toHaveBeenCalledWith(appEntry)
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('weapp-vite/auto-routes')
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('virtual:weapp-vite-auto-routes')
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('\0weapp-vite:auto-routes')
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('wevu/router/auto-routes')
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('virtual:wevu-auto-routes')
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('\0wevu:auto-routes')
    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds.has(appEntry)).toBe(true)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['auto-routes-topology:1'])
  })

  it.each([
    { event: 'create' as const, routeFile: false, stale: true },
    { event: 'create' as const, routeFile: true, stale: true },
    { event: 'delete' as const, routeFile: false, stale: true },
    { event: 'delete' as const, routeFile: true, stale: true },
    { event: 'create' as const, routeFile: true, stale: false },
    { event: 'delete' as const, routeFile: true, stale: false },
  ])('marks app entry dirty after a prior route observer synced $event (routeFile=$routeFile, stale=$stale)', async ({ event, routeFile, stale }) => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(event !== 'delete')
    const entryId = '/project/src/pages/logs/hmr-added.vue'
    const appEntry = '/project/src/app.vue'
    const baseState = createState()
    const state = {
      ...baseState,
      resolvedEntryMap: new Map([[appEntry, { id: appEntry }]]),
      ctx: {
        ...baseState.ctx,
        scanService: {
          ...baseState.ctx.scanService,
          appEntry: {
            path: appEntry,
          },
        },
        autoRoutesService: {
          isRouteFile: vi.fn(() => routeFile),
          handleFileChange: vi.fn(async () => false),
          getSignature: vi.fn(() => 'synced-routes'),
        },
      },
    }
    state.ctx.runtimeState.build.hmr.appEntryAutoRoutesSignature = stale ? 'old-routes' : 'synced-routes'
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event })

    expect(state.ctx.autoRoutesService.handleFileChange).toHaveBeenCalledWith(entryId, event)
    if (!stale) {
      expect(state.markEntryDirty).not.toHaveBeenCalledWith(appEntry, 'direct')
      expect(state.ctx.runtimeState.build.hmr.appEntryAutoRoutesSignature).toBe('synced-routes')
      return
    }
    expect(state.markEntryDirty).toHaveBeenCalledWith(appEntry, 'direct')
    expect(invalidateFileCacheMock).toHaveBeenCalledWith(appEntry)
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('weapp-vite/auto-routes')
    expect(invalidateFileCacheMock).toHaveBeenCalledWith('wevu/router/auto-routes')
    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalled()
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds.has(appEntry)).toBe(true)
    expect(state.ctx.runtimeState.build.hmr.appEntryAutoRoutesSignature).toBeUndefined()
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['auto-routes-topology:1'])
  })

  it('normalizes transient delete events on template sidecars back to updates', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/pages/hmr/index.ts',
    })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/pages/hmr/index.ts']))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/pages/hmr/index.wxml', { event: 'delete' })

    expect(state.ctx.wxmlService.scan).toHaveBeenCalledWith('/project/src/pages/hmr/index.wxml')
    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/pages/hmr/index.ts', 'metadata')
    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
    expect(loggerSuccessMock).toHaveBeenCalledWith('[update] src/pages/hmr/index.wxml')
  })

  it('marks layout source updates as full dependency dirties across resolved entries', async () => {
    const entryId = '/project/src/layouts/default.vue'
    const pageEntry = '/project/src/pages/layout-store/index.vue'
    const dataEntry = '/project/src/pages/data/index.vue'
    collectAffectedEntriesMock.mockReturnValue(new Set([entryId, pageEntry, dataEntry]))
    const state = createState({
      loadedEntrySet: new Set([entryId]),
      resolvedEntryMap: new Map([
        [entryId, { id: entryId }],
        [pageEntry, { id: pageEntry }],
        [dataEntry, { id: dataEntry }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(entryId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, entryId, 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(3, dataEntry, 'dependency')
  })

  it('narrows layout source updates to tracked dependent entries when layout graph is available', async () => {
    const layoutEntry = '/project/src/layouts/default/index.ts'
    const pageEntry = '/project/src/pages/layout-a/index.ts'
    const dataEntry = '/project/src/pages/layout-b/index.ts'
    const unrelatedEntry = '/project/src/pages/plain/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([layoutEntry, pageEntry, dataEntry]))
    const state = createState({
      resolvedEntryMap: new Map([
        [layoutEntry, { id: layoutEntry }],
        [pageEntry, { id: pageEntry }],
        [dataEntry, { id: dataEntry }],
        [unrelatedEntry, { id: unrelatedEntry }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(layoutEntry, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledTimes(3)
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, layoutEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, pageEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(3, dataEntry, 'dependency')
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(unrelatedEntry, 'dependency')
  })

  it('marks layout template sidecar updates as dependency dirties', async () => {
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/layouts/default/index.ts',
    })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/layouts/default/index.ts']))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/layouts/default/index.wxml', { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/layouts/default/index.ts', 'dependency')
  })

  it('narrows layout sidecar updates to tracked dependent entries when layout graph is available', async () => {
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/layouts/default/index.ts',
    })
    const layoutEntry = '/project/src/layouts/default/index.ts'
    const pageEntry = '/project/src/pages/layout-a/index.ts'
    const unrelatedEntry = '/project/src/pages/plain/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([layoutEntry, pageEntry]))
    const state = createState({
      resolvedEntryMap: new Map([
        [layoutEntry, { id: layoutEntry }],
        [pageEntry, { id: pageEntry }],
        [unrelatedEntry, { id: unrelatedEntry }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook('/project/src/layouts/default/index.wxml', { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledTimes(2)
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, layoutEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, pageEntry, 'dependency')
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(unrelatedEntry, 'dependency')
  })

  it('marks shared layout template importers and dependent entries as dependency dirties', async () => {
    isTemplateMock.mockReturnValue(true)
    const sharedTemplate = '/project/src/shared-layout-hmr/layout-template.wxml'
    const layoutTemplate = '/project/src/layouts/default/index.wxml'
    const layoutEntry = '/project/src/layouts/default/index.ts'
    const pageEntry = '/project/src/pages/layout-a/index.ts'
    const unrelatedEntry = '/project/src/pages/plain/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([layoutEntry, pageEntry]))
    findJsEntryMock.mockImplementation(async (basePath: string) => {
      if (basePath === '/project/src/layouts/default/index') {
        return { path: layoutEntry }
      }
      return { path: null }
    })
    const state = createState({
      resolvedEntryMap: new Map([
        [layoutEntry, { id: layoutEntry }],
        [pageEntry, { id: pageEntry }],
        [unrelatedEntry, { id: unrelatedEntry }],
      ]),
    })
    state.ctx.wxmlService.getImporters.mockReturnValue(new Set([layoutTemplate]))
    const hook = createWatchChangeHook(state)

    await hook(sharedTemplate, { event: 'update' })

    expect(state.ctx.wxmlService.scan).toHaveBeenCalledWith(sharedTemplate)
    expect(state.markEntryDirty).toHaveBeenCalledTimes(2)
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, layoutEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, pageEntry, 'dependency')
    expect(state.markEntryDirty).not.toHaveBeenCalledWith(unrelatedEntry, 'dependency')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['layout-self:1', 'layout-dependent:1'])
  })

  it('marks shared layout wxs importers and dependent entries as dependency dirties', async () => {
    const sharedWxs = '/project/src/shared-layout-hmr/layout-helper.wxs'
    const layoutTemplate = '/project/src/layouts/default/index.wxml'
    const layoutEntry = '/project/src/layouts/default/index.ts'
    const pageEntry = '/project/src/pages/layout-a/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([layoutEntry, pageEntry]))
    findJsEntryMock.mockImplementation(async (basePath: string) => {
      if (basePath === '/project/src/layouts/default/index') {
        return { path: layoutEntry }
      }
      return { path: null }
    })
    const state = createState({
      resolvedEntryMap: new Map([
        [layoutEntry, { id: layoutEntry }],
        [pageEntry, { id: pageEntry }],
      ]),
    })
    state.ctx.wxmlService.getImporters.mockReturnValue(new Set([layoutTemplate]))
    const hook = createWatchChangeHook(state)

    await hook(sharedWxs, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledTimes(2)
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, layoutEntry, 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, pageEntry, 'dependency')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['layout-self:1', 'layout-dependent:1'])
  })

  it('marks html layout template sidecar updates as dependency dirties', async () => {
    isTemplateMock.mockReturnValue(true)
    findJsEntryMock.mockResolvedValue({
      path: '/project/src/layouts/default/index.ts',
    })
    collectAffectedEntriesMock.mockReturnValue(new Set(['/project/src/layouts/default/index.ts']))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/layouts/default/index.html', { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith('/project/src/layouts/default/index.ts', 'dependency')
  })

  it('marks native layout dependency updates as dependency dirties', async () => {
    const entryId = '/project/src/pages/layouts/index.ts'
    const layoutId = '/project/src/layouts/default/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([layoutId, entryId]))
    const state = createState({
      loadedEntrySet: new Set([layoutId]),
      resolvedEntryMap: new Map([
        [layoutId, { id: layoutId }],
        [entryId, { id: entryId }],
      ]),
    })
    const hook = createWatchChangeHook(state)

    await hook(layoutId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(entryId, 'dependency')
  })

  it('marks importer-driven invalidations as dependency dirties', async () => {
    const dependencyId = '/project/src/shared/store.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([
      '/project/src/pages/hmr/index.ts',
      '/project/src/pages/store/index.ts',
    ]))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, '/project/src/pages/hmr/index.ts', 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, '/project/src/pages/store/index.ts', 'dependency')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['importer-graph:2'])
  })

  it('invalidates vue-like compilation caches for JSX dependency updates', async () => {
    const dependencyId = '/project/src/shared/view.tsx'
    const pageEntry = '/project/src/pages/hmr/index.tsx'
    collectAffectedEntriesMock.mockReturnValue(new Set([pageEntry]))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.ctx.runtimeState.build.hmr.dirtyVueEntryIds).toEqual(new Set([pageEntry]))
  })

  it.each(['auto', 'static', 'dynamic'] as const)('marks React %s template owners with the same capability boundary', async (renderMode) => {
    const dependencyId = '/project/src/pages/react/view.tsx'
    const pageEntry = '/project/src/pages/react/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([pageEntry]))
    const state = createState()
    state.ctx.configService.weappViteConfig.react = { renderMode }
    state.ctx.onStatefulHmrSourceChange = vi.fn()
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['react-template:1'])
    expect(state.ctx.onStatefulHmrSourceChange).toHaveBeenCalledWith(
      dependencyId,
      ['react-template:1'],
      state.ctx.runtimeState.build.hmr.profile.sourceEvents.at(-1),
    )
  })

  it.each(['off', 'auto', 'full'] as const)('keeps publication tracking separate from importer expansion in %s mode', async (mode) => {
    const state = createState({ hmrSharedChunksMode: mode })
    const sourceRoot = state.ctx.configService.absoluteSrcRoot
    const pageA = `${sourceRoot}/pages/a/index.ts`
    const pageB = `${sourceRoot}/pages/b/index.ts`
    const dirty = new Set([pageA])
    const emitted: string[] = []
    state.markEntryDirty.mockImplementation((id: string) => dirty.add(id))
    state.emitDirtyEntries.mockImplementation(async () => {
      emitted.push(...dirty)
    })
    state.ctx.moduleGraphService.getPendingChanges.mockReturnValue([{ event: 'update', file: pageA }])
    state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary = ['entry-direct:1']
    collectAffectedSharedChunkEntriesAndChunksMock.mockReturnValue({
      affectedChunks: new Set(['shared.js']),
      affectedEntries: new Set([pageA, pageB]),
    })

    await createBuildStartHook(state).call({ addWatchFile: vi.fn() })

    expect(state.hmrState.affectedSharedChunkIds).toEqual(new Set(['shared.js']))
    expect(emitted).toEqual(mode === 'off' ? [pageA] : [pageA, pageB])
    if (mode === 'off') {
      expect(state.markEntryDirty).not.toHaveBeenCalled()
      expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['entry-direct:1'])
    }
  })

  it('marks shared chunk source updates as dependency dirties', async () => {
    const dependencyId = '/project/src/shared/tokens.ts'
    collectAffectedEntriesFromSharedChunksMock.mockReturnValue(new Set([
      '/project/src/pages/native/index.ts',
      '/project/src/components/probe-card/index.ts',
    ]))
    collectAffectedSharedChunksMock.mockReturnValue(new Set([
      'common.js',
    ]))
    const state = createState()
    state.ctx.moduleGraphService.getPendingChanges.mockReturnValue([
      { event: 'update', file: dependencyId },
    ])
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'update' })
    await createBuildStartHook(state).call({ addWatchFile: vi.fn() })

    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, '/project/src/pages/native/index.ts', 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, '/project/src/components/probe-card/index.ts', 'dependency')
    expect(state.hmrState.affectedSharedChunkIds).toEqual(new Set(['common.js']))
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['shared-chunk-source:2'])
  })

  it('does not double count shared chunk entries already covered by importer graph', async () => {
    const dependencyId = '/project/src/shared/tokens.ts'
    const nativeEntry = '/project/src/pages/native/index.ts'
    const componentEntry = '/project/src/components/probe-card/index.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([nativeEntry, componentEntry]))
    collectAffectedEntriesFromSharedChunksMock.mockReturnValue(new Set([nativeEntry, componentEntry]))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'update' })

    expect(state.markEntryDirty).toHaveBeenCalledTimes(2)
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['importer-graph:2'])
  })

  it('normalizes transient delete events on shared dependencies back to dependency updates', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    const dependencyId = '/project/src/shared/store.ts'
    collectAffectedEntriesMock.mockReturnValue(new Set([
      '/project/src/pages/hmr/index.ts',
      '/project/src/pages/store/index.ts',
    ]))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'delete' })

    expect(state.markEntryDirty).toHaveBeenNthCalledWith(1, '/project/src/pages/hmr/index.ts', 'dependency')
    expect(state.markEntryDirty).toHaveBeenNthCalledWith(2, '/project/src/pages/store/index.ts', 'dependency')
    expect(state.loadEntry.invalidateResolveCache).not.toHaveBeenCalled()
    expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
    expect(loggerSuccessMock).toHaveBeenCalledWith('[update] src/shared/store.ts')
  })

  it('normalizes atomic-save create events on importer graph dependencies back to dependency updates', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    const dependencyId = '/project/src/shared/root-import-hmr.ts'
    const pageEntry = '/project/src/pages/root-import-hmr/index.vue'
    collectAffectedEntriesMock.mockReturnValue(new Set([pageEntry]))
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'create' })

    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('update')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['importer-graph:1'])
    expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
  })

  it('normalizes atomic-save create events on shared chunk source dependencies back to dependency updates', async () => {
    vi.spyOn(fs, 'pathExists').mockResolvedValue(true)
    const dependencyId = '/project/src/shared/tokens.ts'
    const pageEntry = '/project/src/pages/root-import-hmr/index.vue'
    collectAffectedEntriesFromSharedChunksMock.mockReturnValue(new Set([pageEntry]))
    collectAffectedSharedChunksMock.mockReturnValue(new Set(['common.js']))
    const state = createState()
    state.ctx.runtimeState.build.hmr.sharedChunkSourceModuleIds = new Set([dependencyId])
    state.ctx.moduleGraphService.getPendingChanges.mockReturnValue([
      { event: 'update', file: dependencyId },
    ])
    const hook = createWatchChangeHook(state)

    await hook(dependencyId, { event: 'create' })
    await createBuildStartHook(state).call({ addWatchFile: vi.fn() })

    expect(state.markEntryDirty).toHaveBeenCalledWith(pageEntry, 'dependency')
    expect(state.hmrState.affectedSharedChunkIds).toEqual(new Set(['common.js']))
    expect(state.ctx.runtimeState.build.hmr.profile.event).toBe('update')
    expect(state.ctx.runtimeState.build.hmr.profile.dirtyReasonSummary).toEqual(['shared-chunk-source:1'])
    expect(invalidateEntryForSidecarMock).not.toHaveBeenCalled()
  })

  it('invalidates resolve cache and sidecar entries on create', async () => {
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/components/HotCard/index.vue', { event: 'create' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(invalidateEntryForSidecarMock).toHaveBeenCalledWith(
      state.ctx,
      '/project/src/components/HotCard/index.vue',
      'create',
    )
  })

  it('invalidates resolve cache and sidecar entries on delete', async () => {
    const state = createState()
    const hook = createWatchChangeHook(state)

    await hook('/project/src/components/HotCard/index.vue', { event: 'delete' })

    expect(state.loadEntry.invalidateResolveCache).toHaveBeenCalledTimes(1)
    expect(invalidateEntryForSidecarMock).toHaveBeenCalledWith(
      state.ctx,
      '/project/src/components/HotCard/index.vue',
      'delete',
    )
  })
})
