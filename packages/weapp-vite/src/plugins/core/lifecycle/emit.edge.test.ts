import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRuntimeState } from '../../../runtime/runtimeState'

const parseJsLikeMock = vi.hoisted(() => vi.fn(() => ({ type: 'Program' })))
const traverseMock = vi.hoisted(() => vi.fn())
const generateMock = vi.hoisted(() => vi.fn(() => ({ code: 'generated' })))
const mayContainPlatformApiAccessMock = vi.hoisted(() => vi.fn(() => true))
const mayContainStaticRequireLiteralMock = vi.hoisted(() => vi.fn(() => true))
const resolveAstEngineMock = vi.hoisted(() => vi.fn(() => 'babel'))

const createBundleChunkSnapshotMock = vi.hoisted(() => vi.fn((bundle: Record<string, any>) => ({
  chunksByFileName: new Map(Object.entries(bundle).filter(([, output]) => (output as any).type === 'chunk')),
})))
const removeImplicitPagePreloadsMock = vi.hoisted(() => vi.fn())
const rewriteWevuInternalRuntimeImportsMock = vi.hoisted(() => vi.fn())
const stabilizeWevuRuntimeChunkAccessMock = vi.hoisted(() => vi.fn())
const syncChunkImportsFromRequireCallsMock = vi.hoisted(() => vi.fn())

vi.mock('../../../runtime/chunkStrategy', () => ({
  DEFAULT_SHARED_CHUNK_STRATEGY: 'copy',
  applySharedChunkStrategy: vi.fn(),
  applyRuntimeChunkLocalization: vi.fn(),
  applyVendorChunkLocalization: vi.fn(),
}))

vi.mock('../../../ast', () => ({
  analyzeScript: () => ({
    featureFlags: new Set(),
    hasPlatformApiAccess: mayContainPlatformApiAccessMock(),
    hasStaticRequireLiteral: mayContainStaticRequireLiteralMock(),
  }),
  mayContainPlatformApiAccess: mayContainPlatformApiAccessMock,
  mayContainStaticRequireLiteral: mayContainStaticRequireLiteralMock,
  platformApiIdentifiers: ['wx', 'my'],
  resolveAstEngine: resolveAstEngineMock,
}))

vi.mock('../../../utils/babel', () => ({
  parseJsLike: parseJsLikeMock,
  traverse: traverseMock,
  generate: generateMock,
}))

vi.mock('../../utils/wxmlEmit', () => ({
  emitWxmlAssetsWithCache: vi.fn(),
}))

vi.mock('../helpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../helpers')>()
  return {
    createBundleChunkSnapshot: createBundleChunkSnapshotMock,
    emitJsonAssets: vi.fn(),
    filterPluginBundleOutputs: vi.fn(),
    formatBytes: vi.fn(() => '0B'),
    refreshSharedChunkImporters: actual.refreshSharedChunkImporters,
    refreshPartialSharedChunkImporters: actual.refreshPartialSharedChunkImporters,
    removeImplicitPagePreloads: removeImplicitPagePreloadsMock,
    rewriteWevuInternalRuntimeImports: rewriteWevuInternalRuntimeImportsMock,
    stabilizeWevuRuntimeChunkAccess: stabilizeWevuRuntimeChunkAccessMock,
    syncChunkImportsFromRequireCalls: syncChunkImportsFromRequireCallsMock,
  }
})

vi.mock('../../../logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
  },
}))

function createState(overrides: Record<string, any> = {}) {
  const defaultConfigService = {
    isDev: false,
    platform: 'alipay',
    packageJson: {
      dependencies: undefined,
    },
    weappViteConfig: {
      injectWeapi: {
        enabled: true,
        replaceWx: true,
      },
    },
    relativeAbsoluteSrcRoot: (id: string) => id,
  }

  const mergedCtx = {
    runtimeState: createRuntimeState(),
    scanService: {
      subPackageMap: new Map(),
      ...((overrides.ctx?.scanService as any) ?? {}),
    },
    configService: {
      ...defaultConfigService,
      ...((overrides.ctx?.configService as any) ?? {}),
    },
  }

  const baseState = {
    ctx: mergedCtx,
    subPackageMeta: null,
    entriesMap: new Map(),
    watchFilesSnapshot: [],
    hmrState: {
      didEmitAllEntries: false,
      hasBuiltOnce: false,
    },
    hmrSharedChunksMode: 'auto',
    hmrSharedChunkImporters: new Map(),
    hmrSharedChunksByEntry: new Map(),
    hmrSharedChunkDependencies: new Map(),
    outputChunksByModule: new Map(),
    hmrSourceSharedChunks: new Set(),
    jsonEmitFilesMap: new Map(),
    pendingJsonEmitFilesMap: new Map(),
  }

  return Object.assign(baseState, overrides, { ctx: mergedCtx }) as any
}

describe('core lifecycle emit edge branches', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mayContainPlatformApiAccessMock.mockReturnValue(true)
    mayContainStaticRequireLiteralMock.mockReturnValue(true)
    resolveAstEngineMock.mockReturnValue('babel')
  })

  it('covers guarded call/member branches when dependencies are undefined', async () => {
    traverseMock.mockImplementation((_: any, visitors: Record<string, (path: any) => void>) => {
      if (visitors.CallExpression) {
        visitors.CallExpression({
          node: {
            callee: { type: 'Identifier', name: 'require' },
            arguments: [undefined],
          },
          scope: { hasBinding: () => false },
        })
        visitors.CallExpression({
          node: {
            callee: { type: 'Identifier', name: 'require' },
            arguments: [{ type: 'Literal', value: 123 }],
          },
          scope: { hasBinding: () => false },
        })
        visitors.CallExpression({
          node: {
            callee: { type: 'Identifier', name: 'require' },
            arguments: [{ type: 'StringLiteral', value: 'foo/path' }],
          },
          scope: { hasBinding: () => false },
        })
      }
      if (visitors.MemberExpression) {
        visitors.MemberExpression({
          node: { object: null },
          scope: { hasBinding: () => false },
        })
        visitors.MemberExpression({
          node: { object: { type: 'Identifier', name: 'console' } },
          scope: { hasBinding: () => false },
        })
      }
    })

    const { createGenerateBundleHook } = await import('./emit')
    const state = createState()
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: 'const x = 1',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['main.js'].code).toBe('const x = 1')
    expect(removeImplicitPagePreloadsMock).toHaveBeenCalledTimes(1)
  })

  it('covers hasDependencyPrefix edge cases for empty and overlong dependency tokens', async () => {
    traverseMock.mockImplementation((_: any, visitors: Record<string, (path: any) => void>) => {
      if (!visitors.CallExpression) {
        return
      }
      visitors.CallExpression({
        node: {
          callee: { type: 'Identifier', name: 'require' },
          arguments: [{ type: 'StringLiteral', value: 'npm:' }],
        },
        scope: { hasBinding: () => false },
      })
      visitors.CallExpression({
        node: {
          callee: { type: 'Identifier', name: 'require' },
          arguments: [{ type: 'StringLiteral', value: 'foo/bar' }],
        },
        scope: { hasBinding: () => false },
      })
    })

    const { createGenerateBundleHook } = await import('./emit')
    const state = createState({
      ctx: {
        configService: {
          packageJson: {
            dependencies: {
              'foo/bar/baz': '^1.0.0',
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
        code: 'const y = 2',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['main.js'].code).toBe('const y = 2')
  })

  it('skips babel rewrite when oxc fast path finds no platform api access', async () => {
    const { createGenerateBundleHook } = await import('./emit')
    const state = createState({
      ctx: {
        configService: {
          weappViteConfig: {
            ast: {
              engine: 'oxc',
            },
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        },
      },
    })
    resolveAstEngineMock.mockReturnValue('oxc')
    mayContainPlatformApiAccessMock.mockReturnValue(false)
    mayContainStaticRequireLiteralMock.mockReturnValue(false)

    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: 'const answer = 42',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['main.js'].code).toBe('const answer = 42')
    expect(parseJsLikeMock).not.toHaveBeenCalled()
    expect(traverseMock).not.toHaveBeenCalled()
    expect(generateMock).not.toHaveBeenCalled()
  })

  it('skips babel require rewrite when oxc fast path finds no static require literal', async () => {
    const { createGenerateBundleHook } = await import('./emit')
    const state = createState({
      ctx: {
        configService: {
          platform: 'alipay',
          packageJson: {
            dependencies: {
              dayjs: '^1.0.0',
            },
          },
          weappViteConfig: {
            ast: {
              engine: 'oxc',
            },
          },
        },
      },
    })
    resolveAstEngineMock.mockReturnValue('oxc')
    mayContainPlatformApiAccessMock.mockReturnValue(false)
    mayContainStaticRequireLiteralMock.mockReturnValue(false)

    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'main.js': {
        type: 'chunk',
        fileName: 'main.js',
        code: 'const value = getLoader()',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    expect(bundle['main.js'].code).toBe('const value = getLoader()')
    expect(parseJsLikeMock).not.toHaveBeenCalled()
    expect(traverseMock).not.toHaveBeenCalled()
    expect(generateMock).not.toHaveBeenCalled()
  })

  it('limits Wevu runtime rewrite to active dev hmr chunks and their runtime dependencies', async () => {
    const activeEntry = '/project/src/pages/index/index.ts'
    const { createGenerateBundleHook } = await import('./emit')
    const state = createState({
      ctx: {
        configService: {
          isDev: true,
          platform: 'weapp',
          packageJson: {
            dependencies: {},
          },
          weappViteConfig: {},
        },
      },
      resolvedEntryMap: new Map([[activeEntry, {}]]),
      hmrState: {
        didEmitAllEntries: false,
        hasBuiltOnce: true,
        lastEmittedEntryIds: new Set([activeEntry]),
      },
      hmrSharedChunksMode: 'off',
    })
    const hook = createGenerateBundleHook(state, false)
    const bundle = {
      'pages/index/index.js': {
        type: 'chunk',
        fileName: 'pages/index/index.js',
        facadeModuleId: activeEntry,
        code: 'import { ref } from "wevu";',
        imports: ['../../weapp-vendors/runtime.js'],
        dynamicImports: [],
      },
      'pages/other/index.js': {
        type: 'chunk',
        fileName: 'pages/other/index.js',
        facadeModuleId: '/project/src/pages/other/index.ts',
        code: 'import { ref } from "wevu";',
        imports: ['../../weapp-vendors/inactive-runtime.js'],
        dynamicImports: [],
      },
      'weapp-vendors/runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/runtime.js',
        code: 'exports.ref = function ref() {}',
        imports: [],
        dynamicImports: [],
      },
      'weapp-vendors/inactive-runtime.js': {
        type: 'chunk',
        fileName: 'weapp-vendors/inactive-runtime.js',
        code: 'exports.computed = function computed() {}',
        imports: [],
        dynamicImports: [],
      },
    } as any

    await hook.call({}, {}, bundle)

    const rewriteCall = rewriteWevuInternalRuntimeImportsMock.mock.calls[rewriteWevuInternalRuntimeImportsMock.mock.calls.length - 1]
    const rewriteBundle = rewriteCall?.[0]
    expect(Object.keys(rewriteBundle)).toEqual(['pages/index/index.js', 'weapp-vendors/runtime.js'])
    expect(bundle['weapp-vendors/runtime.js']).toBeDefined()
    expect(rewriteBundle['weapp-vendors/runtime.js']).toBe(bundle['weapp-vendors/runtime.js'])
    expect(rewriteBundle['pages/other/index.js']).toBeUndefined()
    expect(rewriteBundle['weapp-vendors/inactive-runtime.js']).toBeUndefined()
  })
})
