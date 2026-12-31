import type * as ResolvedIdModule from '../../../../utils/resolvedId'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createModuleGraphService } from '../../../../moduleGraph'
import { createSidecarSourceSpecifier } from '../../../../moduleGraph/protocol'
import { resolveAppShellForCompilation } from '../appShell'

const preloadNativeLayoutEntriesMock = vi.hoisted(() => vi.fn(async () => {}))
const loadTransformStyleBlockMock = vi.hoisted(() => vi.fn(async () => null))
const handleTransformLayoutInvalidationMock = vi.hoisted(() => vi.fn((_file: string) => false))
const handleTransformVueFileInvalidationMock = vi.hoisted(() => vi.fn((_file: string) => false))
const isVueLikeIdMock = vi.hoisted(() => vi.fn(() => true))
const transformVueLikeFileMock = vi.hoisted(() => vi.fn(async () => ({ code: 'transformed', map: null })))
const emitVueBundleAssetsMock = vi.hoisted(() => vi.fn(async () => {}))
const resolveScopedSlotVirtualIdMock = vi.hoisted(() => vi.fn((id: string) => `resolved:${id}`))
const fsPathExistsMock = vi.hoisted(() => vi.fn(async () => true))
const fsReadFileMock = vi.hoisted(() => vi.fn(async () => '<template />'))
const fsExistsSyncMock = vi.hoisted(() => vi.fn(() => true))
const normalizeFsResolvedIdMock = vi.hoisted(() => vi.fn((id: string) => id))

vi.mock('./shared', () => ({
  preloadNativeLayoutEntries: preloadNativeLayoutEntriesMock,
  loadTransformStyleBlock: loadTransformStyleBlockMock,
  handleTransformLayoutInvalidation: handleTransformLayoutInvalidationMock,
  handleTransformVueFileInvalidation: handleTransformVueFileInvalidationMock,
  invalidatePageLayoutCaches: vi.fn(),
  isVueLikeId: isVueLikeIdMock,
}))

vi.mock('./transformFile', () => ({
  transformVueLikeFile: transformVueLikeFileMock,
}))

vi.mock('../bundle', () => ({
  emitVueBundleAssets: emitVueBundleAssetsMock,
}))

vi.mock('../scopedSlot', () => ({
  loadScopedSlotModule: vi.fn(),
  resolveScopedSlotVirtualId: resolveScopedSlotVirtualIdMock,
}))

vi.mock('@weapp-core/shared/fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@weapp-core/shared/fs')>()
  return {
    ...actual,
    fs: {
      ...actual.fs,
      pathExists: fsPathExistsMock,
      readFile: fsReadFileMock,
      existsSync: fsExistsSyncMock,
    },
  }
})

vi.mock('../../../../utils/resolvedId', async (importOriginal) => {
  const actual = await importOriginal<typeof ResolvedIdModule>()
  return { ...actual, normalizeFsResolvedId: normalizeFsResolvedIdMock }
})

vi.mock('../../index', () => ({
  VUE_PLUGIN_NAME: 'weapp-vite:vue',
}))

vi.mock('../fallbackEntries', () => ({
  collectFallbackPageEntryIds: vi.fn(),
}))

vi.mock('../shared', () => ({
  findFirstResolvedVueLikeEntry: vi.fn(),
}))

vi.mock('../pageLayout', () => ({
  invalidateResolvedPageLayoutsCache: vi.fn(),
  isLayoutFile: vi.fn(),
}))

vi.mock('../styleRequest', () => ({
  parseWeappVueStyleRequest: vi.fn(),
}))

vi.mock('../../../utils/vueSfc', () => ({
  createReadAndParseSfcOptions: vi.fn(),
  readAndParseSfc: vi.fn(),
}))

function getHookHandler<T extends (...args: any[]) => any>(hook: T | { handler: T } | undefined): T {
  return typeof hook === 'function' ? hook : hook!.handler
}

describe('createVueTransformPlugin lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    preloadNativeLayoutEntriesMock.mockResolvedValue(undefined)
    loadTransformStyleBlockMock.mockResolvedValue(null)
    handleTransformLayoutInvalidationMock.mockReturnValue(false)
    handleTransformVueFileInvalidationMock.mockReturnValue(false)
    isVueLikeIdMock.mockReturnValue(true)
    transformVueLikeFileMock.mockResolvedValue({ code: 'transformed', map: null })
    emitVueBundleAssetsMock.mockResolvedValue(undefined)
    resolveScopedSlotVirtualIdMock.mockImplementation((id: string) => `resolved:${id}`)
    normalizeFsResolvedIdMock.mockImplementation((id: string) => id)
  })

  it.each(['closeBundle', 'closeWatcher'] as const)('releases hook-bound compile options on %s and accepts the next build', async (closeHook) => {
    const { createVueTransformPlugin } = await import('./index')
    const plugin = createVueTransformPlugin({ configService: {} } as any)
    let cache: Map<string, unknown> | undefined
    const scopes: unknown[] = []
    transformVueLikeFileMock.mockImplementation(async (options: any) => {
      cache = options.compileOptionsCache
      scopes.push(options.pluginCtx)
      cache!.set('current', { warn: () => options.pluginCtx.warn('compile warning') })
      return { code: 'transformed', map: null }
    })
    const first = { warn: vi.fn() }
    await getHookHandler(plugin.transform as any).call(first, '<template/>', 'component.vue')
    expect(cache?.size).toBe(1)
    await getHookHandler(plugin[closeHook] as any).call({})
    expect(cache?.size).toBe(0)
    const next = { warn: vi.fn() }
    await getHookHandler(plugin.transform as any).call(next, '<template/>', 'component.vue')
    expect(scopes).toEqual([first, next])
    expect(cache?.size).toBe(1)
    await getHookHandler(plugin[closeHook] as any).call({})
    expect(cache?.size).toBe(0)
  })

  it('invalidates cached compiled vue entries marked dirty by HMR', async () => {
    const { invalidateDirtyVueEntryCaches } = await import('./index')
    const compilationCache = new Map<string, any>([
      ['/project/src/app.vue', {
        source: '<template />',
        refreshToken: 1,
      }],
      ['/project/src/pages/index.vue', {
        source: '<template />',
        refreshToken: 0,
      }],
    ])

    invalidateDirtyVueEntryCaches(new Set(['/project/src/app.vue']), compilationCache)

    expect(compilationCache.get('/project/src/app.vue')).toEqual({
      source: '<template />',
      refreshToken: 2,
    })
    expect(compilationCache.get('/project/src/pages/index.vue')).toEqual({
      source: '<template />',
      refreshToken: 0,
    })
  })

  it('prefers exact dirty entry keys even after falling back to normalized paths', async () => {
    normalizeFsResolvedIdMock.mockImplementation((id: string) => id.replace(/\\/g, '/'))
    const { invalidateDirtyVueEntryCaches } = await import('./index')
    const compilationCache = new Map<string, any>([
      ['D:\\project\\src\\app.vue', {
        source: '<script setup />',
        refreshToken: 0,
      }],
      ['D:/project/src/page.tsx', { refreshToken: 1 }],
      ['D:\\project\\src\\page.tsx', { refreshToken: 0 }],
    ])

    invalidateDirtyVueEntryCaches(new Set(['D:/project/src/app.vue', 'D:/project/src/page.tsx']), compilationCache)

    expect(compilationCache.get('D:/project/src/page.tsx').refreshToken).toBe(2)
    expect(compilationCache.get('D:\\project\\src\\page.tsx').refreshToken).toBe(0)

    expect(compilationCache.get('D:\\project\\src\\app.vue')).toEqual({
      source: '<script setup />',
      refreshToken: 1,
    })
  })

  it('invalidates component metadata cache with raw and normalized path keys', async () => {
    normalizeFsResolvedIdMock.mockImplementation((id: string) => id.replace(/\\/g, '/'))
    const { invalidateComponentMetaCache } = await import('./index')
    const cache = new Map<string, any>([
      ['D:\\project\\src\\components\\card.vue', Promise.resolve({ isMiniProgramComponent: false })],
      ['D:/project/src/components/card.vue', Promise.resolve({ isMiniProgramComponent: true })],
      ['D:/project/src/components/other.vue', Promise.resolve({ isMiniProgramComponent: true })],
    ])

    invalidateComponentMetaCache(cache, 'D:\\project\\src\\components\\card.vue')

    expect(cache.has('D:\\project\\src\\components\\card.vue')).toBe(false)
    expect(cache.has('D:/project/src/components/card.vue')).toBe(false)
    expect(cache.has('D:/project/src/components/other.vue')).toBe(true)
  })

  it.each(['snapshot', 'watch'] as const)('invalidates external compilation input through %s lifecycle', async (lifecycle) => {
    const { createVueTransformPlugin } = await import('./index')
    const cached = {
      source: '<template src="./external.html"/>',
      styleIndependentSignature: 'previous',
      isPage: false,
      result: { meta: { sfcSrcCompilationDeps: ['/project/src/external.html'] } },
    }
    transformVueLikeFileMock.mockImplementationOnce(async (options: any) => {
      options.compilationCache.set('/project/src/card.vue', cached)
      return { code: 'transformed', map: null }
    })
    const moduleGraphService = createModuleGraphService()
    moduleGraphService.replaceEntryDependencies('/project/src/card.vue', 'script', ['/project/src/external.html'])
    moduleGraphService.recordChangedFile('/project/src/external.html', 'update')
    const plugin = createVueTransformPlugin({
      configService: { cwd: '/project', weappLibConfig: { enabled: true } },
      moduleGraphService,
    } as any)
    await getHookHandler(plugin.transform as any).call({}, cached.source, '/project/src/card.vue')
    if (lifecycle === 'snapshot') {
      await plugin.buildStart!.call({} as any)
    }
    else {
      plugin.watchChange!('/project/src/external.html', { event: 'update' })
    }
    expect(cached.source).toBeUndefined()
    expect(cached.styleIndependentSignature).toBeUndefined()
  })

  it('preloads native layout entries during buildStart', async () => {
    const { createVueTransformPlugin } = await import('./index')
    const scanService = {
      loadAppEntry: vi.fn(async () => ({ path: '/project/src/app.json' })),
    }
    const plugin = createVueTransformPlugin({
      configService: { cwd: '/project' },
      scanService,
    } as any)

    await plugin.buildStart!.call({ meta: 'plugin-ctx' } as any)

    expect(preloadNativeLayoutEntriesMock).toHaveBeenCalledTimes(1)
    expect(preloadNativeLayoutEntriesMock).toHaveBeenCalledWith(expect.objectContaining({
      pluginCtx: { meta: 'plugin-ctx' },
      ctx: expect.any(Object),
      configService: { cwd: '/project' },
      scanService,
      pathExists: fsPathExistsMock,
      readFile: fsReadFileMock,
    }))
  })

  it('skips app shell discovery when building a component library', async () => {
    const loadAppEntry = vi.fn()

    await expect(resolveAppShellForCompilation({
      configService: {
        weappLibConfig: { enabled: true },
      },
      scanService: { loadAppEntry },
    } as any, {} as any)).resolves.toBeUndefined()
    expect(loadAppEntry).not.toHaveBeenCalled()
  })

  it('delegates load flow to shared style block loader', async () => {
    loadTransformStyleBlockMock.mockResolvedValueOnce({ code: '.card{}', map: null })

    const { createVueTransformPlugin } = await import('./index')
    const plugin = createVueTransformPlugin({
      configService: { cwd: '/project' },
    } as any)

    const load = getHookHandler(plugin.load as any)
    const result = await load.call(
      { loader: true } as any,
      '/project/src/demo.vue?weapp-vite-vue&type=style&index=0&lang.css',
    )

    expect(loadTransformStyleBlockMock).toHaveBeenCalledTimes(1)
    expect(loadTransformStyleBlockMock).toHaveBeenCalledWith(expect.objectContaining({
      id: '/project/src/demo.vue?weapp-vite-vue&type=style&index=0&lang.css',
      pluginCtx: { loader: true },
      configService: { cwd: '/project' },
    }))
    expect(result).toEqual({ code: '.card{}', map: null })
  })

  it('returns null from transform for non-vue-like ids and delegates vue-like ids', async () => {
    isVueLikeIdMock.mockReturnValueOnce(false)

    const { createVueTransformPlugin } = await import('./index')
    const plugin = createVueTransformPlugin({
      configService: { cwd: '/project' },
    } as any)

    const transform = getHookHandler(plugin.transform as any)
    await expect(transform.call({ addWatchFile: vi.fn() } as any, 'code', '/project/src/demo.jsx')).resolves.toBeNull()
    await expect(transform.call(
      { addWatchFile: vi.fn() } as any,
      'export default "<template />"',
      createSidecarSourceSpecifier('/project/src/demo.vue', '/project/src/demo.vue', 'script'),
    )).resolves.toBeNull()
    await expect(transform.call({ addWatchFile: vi.fn() } as any, 'code', '/project/src/demo.vue')).resolves.toEqual({
      code: 'transformed',
      map: null,
    })

    expect(transformVueLikeFileMock).toHaveBeenCalledTimes(1)
    expect(transformVueLikeFileMock).toHaveBeenCalledWith(expect.objectContaining({
      code: 'code',
      id: '/project/src/demo.vue',
      styleRefreshTokens: expect.any(Map),
    }))
  })

  it.each([
    ['build', false, false],
    ['build', true, false],
    ['serve', false, false],
    ['serve', true, true],
  ] as const)('delegates output ownership for %s with bundled dev %s', async (command, bundledDev, expected) => {
    const { createVueTransformPlugin } = await import('./index')
    const plugin = createVueTransformPlugin({
      configService: { cwd: '/project' },
    } as any)

    await plugin.configResolved!.call({} as any, { command, experimental: { bundledDev } } as any)
    await plugin.generateBundle!.call({ bundleCtx: true } as any, {}, { 'app.js': {} } as any)

    expect(emitVueBundleAssetsMock).toHaveBeenCalledTimes(1)
    expect(emitVueBundleAssetsMock).toHaveBeenCalledWith({ 'app.js': {} }, expect.objectContaining({
      pluginCtx: { bundleCtx: true },
      ctx: expect.any(Object),
      isBundledDev: expected,
    }))
  })

  it.each([
    [false, 'absent'],
    [true, 'present'],
  ] as const)('marks the App script with the current App shell template state in development (%s)', async (hasTemplate, presence) => {
    const { createVueTransformPlugin } = await import('./index')
    const appId = '/project/src/app.vue'
    const shell = {
      file: '/project/src/__weapp_vite_app_shell',
      importPath: '/__weapp_vite_app_shell',
      tagName: 'weapp-app-shell',
    }
    const plugin = createVueTransformPlugin({
      configService: { cwd: '/project', isDev: true },
      scanService: { appEntry: { path: appId } },
    } as any)
    await plugin.configResolved!.call({} as any, { command: 'build', experimental: { bundledDev: false } } as any)
    if (hasTemplate) {
      transformVueLikeFileMock.mockImplementationOnce(async (options: any) => {
        options.setAppShell(shell)
        return { code: 'App({})', map: null }
      })
      await getHookHandler(plugin.transform as any).call({}, '<template />', appId)
    }

    const appScript = { type: 'chunk', fileName: 'app.js', code: 'App({})' }
    await getHookHandler(plugin.generateBundle as any).call({}, {}, { 'app.js': appScript })

    expect(appScript.code).toContain(`/* weapp-vite app-shell-template:${presence} */`)
  })

  it('handles watchChange through shared invalidation helpers', async () => {
    const { createVueTransformPlugin } = await import('./index')
    const profile = {}
    const plugin = createVueTransformPlugin({
      configService: { absoluteSrcRoot: '/project/src' },
      moduleGraphService: createModuleGraphService(),
      runtimeState: {
        build: {
          hmr: {
            profile,
          },
        },
      },
    } as any)

    plugin.watchChange!('/project/src/pages/home/index.vue', { event: 'update' })

    expect(normalizeFsResolvedIdMock).toHaveBeenCalledWith('/project/src/pages/home/index.vue')
    expect(handleTransformLayoutInvalidationMock).toHaveBeenCalledTimes(1)
    expect(handleTransformVueFileInvalidationMock).toHaveBeenCalledTimes(1)
    expect(handleTransformVueFileInvalidationMock).toHaveBeenCalledWith('/project/src/pages/home/index.vue', expect.objectContaining({
      existsSync: fsExistsSyncMock,
    }))
    expect(profile).toEqual(expect.objectContaining({
      event: 'update',
      eventId: expect.any(String),
      file: '/project/src/pages/home/index.vue',
      watchToDirtyMs: expect.any(Number),
    }))
  })

  it('handles hot updates for layout files, vue files, and ignored files', async () => {
    handleTransformLayoutInvalidationMock.mockImplementation(file => file.includes('/layouts/'))
    handleTransformVueFileInvalidationMock.mockImplementation(file => file.endsWith('.vue'))

    const { createVueTransformPlugin } = await import('./index')
    const plugin = createVueTransformPlugin({
      configService: { absoluteSrcRoot: '/project/src' },
      moduleGraphService: createModuleGraphService(),
    } as any)

    await expect(plugin.handleHotUpdate!({ file: '/project/src/layouts/default.vue' } as any)).resolves.toEqual([])
    await expect(plugin.handleHotUpdate!({ file: '/project/src/pages/home/index.vue' } as any)).resolves.toEqual([])
    await expect(plugin.handleHotUpdate!({ file: '/project/src/pages/home/index.ts' } as any)).resolves.toBeUndefined()
  })

  it('delegates resolveId to scoped slot resolution', async () => {
    const { createVueTransformPlugin } = await import('./index')
    const profile = {}
    const plugin = createVueTransformPlugin({
      runtimeState: {
        build: {
          hmr: {
            profile,
          },
        },
      },
    } as any)

    const resolveId = getHookHandler(plugin.resolveId as any)
    const scopedSlotId = '\0weapp-vite:scoped-slot:pages/home.__scoped-slot-0'
    expect(resolveId(scopedSlotId)).toBe(`resolved:${scopedSlotId}`)
    expect(resolveScopedSlotVirtualIdMock).toHaveBeenCalledWith(scopedSlotId)
    expect(profile).toEqual(expect.objectContaining({
      pluginResolveMs: expect.any(Number),
      resolveCount: 1,
    }))
  })

  it('keeps SFC routing on deterministic hooks with local fast guards', async () => {
    const { createVueTransformPlugin } = await import('./index')
    const plugin = createVueTransformPlugin({} as any)

    expect(plugin.transform).toEqual(expect.any(Function))
    expect(plugin.load).toEqual(expect.any(Function))
    expect(plugin.resolveId).toEqual(expect.any(Function))

    const transform = getHookHandler(plugin.transform as any)
    const load = getHookHandler(plugin.load as any)
    const resolveId = getHookHandler(plugin.resolveId as any)

    await expect(transform.call({}, 'const value = 1', '/project/src/utils/plain.ts')).resolves.toBeNull()
    await expect(load.call({}, '/project/src/utils/plain.ts')).resolves.toBeNull()
    expect(resolveId.call({}, '/project/src/utils/plain.ts')).toBeNull()

    expect(isVueLikeIdMock).not.toHaveBeenCalled()
    expect(transformVueLikeFileMock).not.toHaveBeenCalled()
    expect(loadTransformStyleBlockMock).not.toHaveBeenCalled()
    expect(resolveScopedSlotVirtualIdMock).not.toHaveBeenCalled()
  })
})
