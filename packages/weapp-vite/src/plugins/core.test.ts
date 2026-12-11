import { describe, expect, it, vi } from 'vitest'
import { createModuleGraphService } from '../moduleGraph'
import { createRuntimeState } from '../runtime/runtimeState'
import { weappVite } from './core'

const mocked = vi.hoisted(() => {
  const loadEntry = vi.fn(async () => ({ code: 'ok' }))
  const loadedEntrySet = new Set<string>()
  const resolvedEntryMap = new Map<string, any>()
  const markEntryDirty = vi.fn()
  const emitDirtyEntries = vi.fn()
  let sharedChunkImporters: Map<string, Set<string>> | undefined
  let setDidEmitAllEntries: ((value: boolean) => void) | undefined
  let setLastEmittedEntries: ((value: Set<string>) => void) | undefined
  let setLastHmrEntries: ((value: Set<string>) => void) | undefined
  let setSkipSharedChunkRefresh: ((value: boolean) => void) | undefined
  return {
    loadEntry,
    loadedEntrySet,
    resolvedEntryMap,
    markEntryDirty,
    emitDirtyEntries,
    get sharedChunkImporters() {
      return sharedChunkImporters
    },
    set sharedChunkImporters(value: Map<string, Set<string>> | undefined) {
      sharedChunkImporters = value
    },
    get setDidEmitAllEntries() {
      return setDidEmitAllEntries
    },
    set setDidEmitAllEntries(value: ((value: boolean) => void) | undefined) {
      setDidEmitAllEntries = value
    },
    get setLastEmittedEntries() {
      return setLastEmittedEntries
    },
    set setLastEmittedEntries(value: ((value: Set<string>) => void) | undefined) {
      setLastEmittedEntries = value
    },
    get setLastHmrEntries() {
      return setLastHmrEntries
    },
    set setLastHmrEntries(value: ((value: Set<string>) => void) | undefined) {
      setLastHmrEntries = value
    },
    get setSkipSharedChunkRefresh() {
      return setSkipSharedChunkRefresh
    },
    set setSkipSharedChunkRefresh(value: ((value: boolean) => void) | undefined) {
      setSkipSharedChunkRefresh = value
    },
  }
})

vi.mock('./hooks/useLoadEntry', () => {
  return {
    __esModule: true,
    useLoadEntry: (_ctx: any, options?: { hmr?: { sharedChunkImporters?: Map<string, Set<string>>, setDidEmitAllEntries?: (value: boolean) => void, setLastEmittedEntries?: (value: Set<string>) => void, setLastHmrEntries?: (value: Set<string>) => void, setSkipSharedChunkRefresh?: (value: boolean) => void } }) => {
      mocked.sharedChunkImporters = options?.hmr?.sharedChunkImporters
      mocked.setDidEmitAllEntries = options?.hmr?.setDidEmitAllEntries
      mocked.setLastEmittedEntries = options?.hmr?.setLastEmittedEntries
      mocked.setLastHmrEntries = options?.hmr?.setLastHmrEntries
      mocked.setSkipSharedChunkRefresh = options?.hmr?.setSkipSharedChunkRefresh
      return {
        loadEntry: mocked.loadEntry,
        loadedEntrySet: mocked.loadedEntrySet,
        resolvedEntryMap: mocked.resolvedEntryMap,
        markEntryDirty: mocked.markEntryDirty,
        emitDirtyEntries: mocked.emitDirtyEntries,
        entriesMap: new Map(),
        jsonEmitFilesMap: new Map(),
        pendingJsonEmitFilesMap: new Map(),
      }
    },
  }
})

describe('weapp-vite:pre load', () => {
  it('unwraps \\0vue: ids for app entry detection', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()

    const plugins = weappVite({
      currentBuildTarget: 'app',
      moduleGraphService: createModuleGraphService(),
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: false,
        weappViteConfig: {},
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {} as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    await core.load!.call({} as any, '\0vue:/project/src/app.vue')

    expect(mocked.loadEntry).toHaveBeenCalledWith('/project/src/app.vue', 'app')
  })

  it('matches loadedEntrySet against unwrapped vue ids', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()
    mocked.loadedEntrySet.add('/project/src/pages/a.vue')

    const plugins = weappVite({
      currentBuildTarget: 'app',
      moduleGraphService: createModuleGraphService(),
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: false,
        weappViteConfig: {},
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {} as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    await core.load!.call({} as any, '\0vue:/project/src/pages/a.vue')

    expect(mocked.loadEntry).toHaveBeenCalledWith('/project/src/pages/a.vue', 'component')
  })

  it('tracks shared chunk importers in auto hmr mode', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()

    const dataEntry = '/project/src/pages/data/index.ts'
    const indexEntry = '/project/src/pages/index/index.ts'
    mocked.resolvedEntryMap.set(dataEntry, { id: dataEntry })
    mocked.resolvedEntryMap.set(indexEntry, { id: indexEntry })

    const plugins = weappVite({
      currentBuildTarget: 'app',
      runtimeState: createRuntimeState(),
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: true,
        weappViteConfig: {
          hmr: { sharedChunks: 'auto' },
          chunks: { sharedStrategy: 'hoist' },
        },
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {
        subPackageMap: new Map(),
      } as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    const bundle = {
      'pages/data/index.js': {
        type: 'chunk',
        fileName: 'pages/data/index.js',
        isEntry: true,
        facadeModuleId: dataEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        isEntry: true,
        facadeModuleId: indexEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        isEntry: false,
        facadeModuleId: '/project/src/common.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, bundle)

    const importers = mocked.sharedChunkImporters?.get('common.js')
    expect(importers).toBeTruthy()
    expect(Array.from(importers ?? []).sort()).toEqual([dataEntry, indexEntry].sort())
  })

  it('mirrors emitted hmr entries into runtime state', () => {
    const runtimeState = {
      build: {
        hmr: {
          didEmitAllEntries: false,
          lastHmrEntryIds: new Set<string>(),
          lastEmittedEntryIds: new Set<string>(),
        },
      },
    }
    const plugins = weappVite({
      currentBuildTarget: 'app',
      runtimeState,
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: true,
        weappViteConfig: {
          hmr: { sharedChunks: 'auto' },
        },
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {
        subPackageMap: new Map(),
      } as any,
      buildService: {} as any,
    } as any)

    expect(plugins.length).toBeGreaterThan(0)

    const emittedEntryIds = new Set(['/project/src/pages/index.vue'])
    const hmrEntryIds = new Set(['/project/src/pages/index.vue', '/project/src/pages/index.json'])
    mocked.setDidEmitAllEntries?.(false)
    mocked.setLastEmittedEntries?.(emittedEntryIds)
    mocked.setLastHmrEntries?.(hmrEntryIds)

    expect(runtimeState.build.hmr.didEmitAllEntries).toBe(false)
    expect(runtimeState.build.hmr.lastEmittedEntryIds).toEqual(emittedEntryIds)
    expect(runtimeState.build.hmr.lastEmittedEntryIds).not.toBe(emittedEntryIds)
    expect(runtimeState.build.hmr.lastHmrEntryIds).toEqual(hmrEntryIds)
    expect(runtimeState.build.hmr.lastHmrEntryIds).not.toBe(hmrEntryIds)
  })

  it('refreshes shared chunk importers on full rebuilds', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()

    const dataEntry = '/project/src/pages/data/index.ts'
    const indexEntry = '/project/src/pages/index/index.ts'
    mocked.resolvedEntryMap.set(dataEntry, { id: dataEntry })
    mocked.resolvedEntryMap.set(indexEntry, { id: indexEntry })

    const plugins = weappVite({
      currentBuildTarget: 'app',
      runtimeState: createRuntimeState(),
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: true,
        weappViteConfig: {
          hmr: { sharedChunks: 'auto' },
          chunks: { sharedStrategy: 'hoist' },
        },
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {
        subPackageMap: new Map(),
      } as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    const firstBundle = {
      'pages/data/index.js': {
        type: 'chunk',
        fileName: 'pages/data/index.js',
        isEntry: true,
        facadeModuleId: dataEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        isEntry: true,
        facadeModuleId: indexEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        isEntry: false,
        facadeModuleId: '/project/src/common.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, firstBundle)

    let importers = mocked.sharedChunkImporters?.get('common.js')
    expect(importers).toBeTruthy()
    expect(Array.from(importers ?? []).sort()).toEqual([dataEntry, indexEntry].sort())

    mocked.setDidEmitAllEntries?.(true)
    const secondBundle = {
      'pages/data/index.js': {
        type: 'chunk',
        fileName: 'pages/data/index.js',
        isEntry: true,
        facadeModuleId: dataEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        isEntry: false,
        facadeModuleId: '/project/src/common.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, secondBundle)

    importers = mocked.sharedChunkImporters?.get('common.js')
    expect(importers).toBeTruthy()
    expect(Array.from(importers ?? [])).toEqual([dataEntry])
  })

  it('refreshes shared chunk importers incrementally on partial rebuilds', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()

    const dataEntry = '/project/src/pages/data/index.ts'
    const indexEntry = '/project/src/pages/index/index.ts'
    mocked.resolvedEntryMap.set(dataEntry, { id: dataEntry })
    mocked.resolvedEntryMap.set(indexEntry, { id: indexEntry })

    const plugins = weappVite({
      currentBuildTarget: 'app',
      runtimeState: createRuntimeState(),
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: true,
        weappViteConfig: {
          hmr: { sharedChunks: 'auto' },
          chunks: { sharedStrategy: 'hoist' },
        },
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {
        subPackageMap: new Map(),
      } as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    const firstBundle = {
      'pages/data/index.js': {
        type: 'chunk',
        fileName: 'pages/data/index.js',
        isEntry: true,
        facadeModuleId: dataEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        isEntry: true,
        facadeModuleId: indexEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        isEntry: false,
        facadeModuleId: '/project/src/common.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, firstBundle)

    mocked.setLastEmittedEntries?.(new Set([dataEntry]))
    const secondBundle = {
      'pages/data/index.js': {
        type: 'chunk',
        fileName: 'pages/data/index.js',
        isEntry: true,
        facadeModuleId: dataEntry,
        imports: ['common-next.js'],
        dynamicImports: [],
        code: '',
      },
      'common-next.js': {
        type: 'chunk',
        fileName: 'common-next.js',
        isEntry: false,
        facadeModuleId: '/project/src/common-next.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, secondBundle)

    expect(Array.from(mocked.sharedChunkImporters?.get('common.js') ?? [])).toEqual([indexEntry])
    expect(Array.from(mocked.sharedChunkImporters?.get('common-next.js') ?? [])).toEqual([dataEntry])
  })

  it('prunes chunks outside the current hmr event before post plugins', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()

    const dataEntry = '/project/src/pages/data/index.ts'
    const indexEntry = '/project/src/pages/index/index.ts'
    mocked.resolvedEntryMap.set(dataEntry, { id: dataEntry })
    mocked.resolvedEntryMap.set(indexEntry, { id: indexEntry })

    const runtimeState = {
      build: {
        hmr: {
          isRebuild: true,
          profile: {
            event: 'update',
          },
          lastEmittedChunkFileNames: new Set(['pages/data/index.js']),
        },
      },
    }
    const plugins = weappVite({
      currentBuildTarget: 'app',
      runtimeState,
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: true,
        weappViteConfig: {
          hmr: { sharedChunks: 'auto' },
          chunks: { sharedStrategy: 'hoist' },
        },
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {
        subPackageMap: new Map(),
      } as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    mocked.setLastEmittedEntries?.(new Set([dataEntry]))
    mocked.setLastHmrEntries?.(new Set([dataEntry]))
    const bundle = {
      'pages/data/index.js': {
        type: 'chunk',
        isEntry: true,
        fileName: 'pages/data/index.js',
        facadeModuleId: dataEntry,
        imports: [],
        dynamicImports: [],
        code: '',
      },
      'pages/index/index.js': {
        type: 'chunk',
        isEntry: true,
        fileName: 'pages/index/index.js',
        facadeModuleId: indexEntry,
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, bundle)

    expect(bundle['pages/data/index.js']).toBeDefined()
    expect(bundle['pages/index/index.js']).toBeUndefined()
  })

  it('skips shared chunk importer refresh when hmr emitted no js chunks', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()

    const dataEntry = '/project/src/pages/data/index.ts'
    const indexEntry = '/project/src/pages/index/index.ts'
    mocked.resolvedEntryMap.set(dataEntry, { id: dataEntry })
    mocked.resolvedEntryMap.set(indexEntry, { id: indexEntry })

    const plugins = weappVite({
      currentBuildTarget: 'app',
      runtimeState: createRuntimeState(),
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: true,
        weappViteConfig: {
          hmr: { sharedChunks: 'auto' },
          chunks: { sharedStrategy: 'hoist' },
        },
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {
        subPackageMap: new Map(),
      } as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    const firstBundle = {
      'pages/data/index.js': {
        type: 'chunk',
        fileName: 'pages/data/index.js',
        isEntry: true,
        facadeModuleId: dataEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        isEntry: true,
        facadeModuleId: indexEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        isEntry: false,
        facadeModuleId: '/project/src/common.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, firstBundle)
    expect(Array.from(mocked.sharedChunkImporters?.get('common.js') ?? []).sort()).toEqual([dataEntry, indexEntry].sort())

    mocked.setSkipSharedChunkRefresh?.(true)
    mocked.setLastEmittedEntries?.(new Set())
    const secondBundle = {
      'common-next.js': {
        type: 'chunk',
        fileName: 'common-next.js',
        isEntry: false,
        facadeModuleId: '/project/src/common-next.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, secondBundle)

    expect(Array.from(mocked.sharedChunkImporters?.get('common.js') ?? []).sort()).toEqual([dataEntry, indexEntry].sort())
    expect(mocked.sharedChunkImporters?.has('common-next.js')).toBe(false)
  })

  it('tracks shared chunk importers for vue layout chunks', async () => {
    mocked.loadEntry.mockClear()
    mocked.loadedEntrySet.clear()
    mocked.resolvedEntryMap.clear()

    const pageEntry = '/project/src/pages/index/index.vue'
    const layoutEntry = '/project/src/layouts/default.vue'
    mocked.resolvedEntryMap.set(pageEntry, { id: pageEntry })
    mocked.resolvedEntryMap.set(layoutEntry, { id: layoutEntry })

    const plugins = weappVite({
      currentBuildTarget: 'app',
      runtimeState: createRuntimeState(),
      configService: {
        absoluteSrcRoot: '/project/src',
        isDev: true,
        weappViteConfig: {
          hmr: { sharedChunks: 'auto' },
          chunks: { sharedStrategy: 'hoist' },
        },
        relativeAbsoluteSrcRoot(id: string) {
          return id.replace('/project/src/', '')
        },
      },
      scanService: {
        subPackageMap: new Map(),
      } as any,
      buildService: {} as any,
    } as any)

    const core = plugins.find(p => p.name === 'weapp-vite:pre')!
    const bundle = {
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        isEntry: true,
        facadeModuleId: pageEntry,
        imports: ['layouts/default.js'],
        dynamicImports: [],
        code: '',
      },
      'layouts/default.js': {
        type: 'chunk',
        fileName: 'layouts/default.js',
        isEntry: true,
        facadeModuleId: layoutEntry,
        imports: ['common.js'],
        dynamicImports: [],
        code: '',
      },
      'common.js': {
        type: 'chunk',
        fileName: 'common.js',
        isEntry: false,
        facadeModuleId: '/project/src/shared/layout.ts',
        imports: [],
        dynamicImports: [],
        code: '',
      },
    } as any

    await core.generateBundle!.handler.call({} as any, {}, bundle)

    expect(Array.from(mocked.sharedChunkImporters?.get('common.js') ?? [])).toEqual([layoutEntry])
  })
})
