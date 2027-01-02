import type { ConfigService } from './config/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../context/shared'
import { REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME } from '../plugins/core/lifecycle/emit/constants'
import { __clearSharedChunkDiagnosticsForTest } from './chunkStrategy'
import {
  createForceDuplicateTester,
  createSharedBuildConfig,
  createSharedBuildOutput,
  createSharedModeResolver,
  createSharedPathResolver,
  createStringOrRegExpMatcher,
  isRequestGlobalsRuntimeChunk,
  isRequestGlobalsRuntimeModuleId,
  isStableHashedDistChunkModule,
  isWeappViteRuntimeModuleId,
  normalizeSharedPathCandidate,
  resolveNodeModulesSharedPath,
  resolveSharedBuildChunksOptions,
  resolveSharedPathRoot,
  resolveStableHashedDistChunkFileName,
  resolveStableHashedDistChunkName,
  STABLE_VENDOR_CHUNK_PRIORITY,
} from './sharedBuildConfig'

function createConfigService(chunks: Record<string, unknown> = {}): ConfigService {
  return {
    cwd: '/project',
    absoluteSrcRoot: '/project/src',
    relativeAbsoluteSrcRoot: (id: string) => {
      if (id.startsWith('/project/src/')) {
        return id.slice('/project/src/'.length)
      }
      if (id.startsWith('/project/')) {
        return id.slice('/project/'.length)
      }
      return id
    },
    isDev: false,
    weappViteConfig: {
      chunks,
    },
  } as unknown as ConfigService
}

function createTestConfigService(chunks: Record<string, unknown> = {}, config: Partial<ConfigService> = {}) {
  return {
    ...createConfigService(chunks),
    ...config,
  } as ConfigService
}

function createChunkNameResolver(chunks: Record<string, unknown> = {}, config: Partial<ConfigService> = {}) {
  const output = createSharedBuildOutput(createTestConfigService(chunks, config), () => ['packageA', 'packageB'])
  return output.codeSplitting.groups[output.codeSplitting.groups.length - 1]!.name
}

afterEach(() => {
  __clearSharedChunkDiagnosticsForTest()
  vi.restoreAllMocks()
})

describe('sharedBuildConfig', () => {
  it('creates string and regexp matchers with reset lastIndex behavior', () => {
    const stringMatcher = createStringOrRegExpMatcher('shared/**')
    const regexpMatcher = createStringOrRegExpMatcher(/shared\/.+\.ts$/g)

    expect(stringMatcher?.('shared/feature.ts')).toBe(true)
    expect(stringMatcher?.('pages/index.ts')).toBe(false)

    regexpMatcher?.('shared/feature.ts')
    expect(regexpMatcher?.('shared/feature.ts')).toBe(true)
    expect(createStringOrRegExpMatcher({} as never)).toBeUndefined()
  })

  it('returns undefined duplicate tester and shared mode resolver when no valid matchers exist', () => {
    expect(createForceDuplicateTester()).toBeUndefined()
    expect(createForceDuplicateTester([])).toBeUndefined()
    expect(createForceDuplicateTester([{} as never])).toBeUndefined()

    expect(createSharedModeResolver('common')).toBeUndefined()
    expect(createSharedModeResolver('common', [])).toBeUndefined()
    expect(createSharedModeResolver('common', [
      { test: {} as never, mode: 'path' },
    ])).toBeUndefined()
  })

  it('resolves shared path root inside src root and normalizes vite ids', () => {
    expect(resolveSharedPathRoot(
      createConfigService(),
      'src/shared',
    ).resolvedRoot).toBe('/project/src/shared')
    expect(resolveSharedPathRoot(
      createConfigService(),
      '../outside-src',
    ).resolvedRoot).toBe('/project/src')

    expect(normalizeSharedPathCandidate('\0/@fs//project/src/shared/feature.ts?import')).toBe('/@fs//project/src/shared/feature.ts')
  })

  it('returns undefined for non-absolute or outside-root shared path candidates', () => {
    const resolveSharedPath = createSharedPathResolver(createConfigService({
      sharedPathRoot: 'src/shared',
    }), 'src/shared')

    expect(resolveSharedPath('shared/feature.ts')).toBeUndefined()
    expect(resolveSharedPath('/project/src/pages/index.ts')).toBeUndefined()
    expect(resolveSharedPath('/external/workspace/feature.ts')).toBeUndefined()
  })

  it('normalizes node_modules paths without leaking the node_modules segment', () => {
    expect(resolveNodeModulesSharedPath('/project/node_modules/fake-pkg/index.js')).toBe('fake-pkg/index')
    expect(resolveNodeModulesSharedPath('/project/node_modules/.pnpm/@scope+pkg@1.0.0/node_modules/@scope/pkg/dist/index.mjs'))
      .toBe('@scope/pkg/dist/index')
    expect(resolveNodeModulesSharedPath('/project/src/shared/feature.ts')).toBeUndefined()
  })

  it('resolves chunk options with defaults and overrides', () => {
    expect(resolveSharedBuildChunksOptions(createConfigService())).toEqual({
      sharedStrategy: 'hoist',
      forceDuplicatePatterns: undefined,
      sharedMode: 'common',
      sharedOverrides: undefined,
      sharedPathRoot: undefined,
    })

    expect(resolveSharedBuildChunksOptions(createConfigService({
      sharedStrategy: 'duplicate',
      forceDuplicatePatterns: ['shared/**'],
      sharedMode: 'path',
      sharedOverrides: [{ test: 'shared/**', mode: 'inline' }],
      sharedPathRoot: 'src/shared',
    }))).toEqual({
      sharedStrategy: 'duplicate',
      forceDuplicatePatterns: ['shared/**'],
      sharedMode: 'path',
      sharedOverrides: [{ test: 'shared/**', mode: 'inline' }],
      sharedPathRoot: 'src/shared',
    })
  })

  it('renames request globals runtime chunk to a semantic file name', () => {
    expect(isRequestGlobalsRuntimeChunk({
      name: 'dist',
      facadeModuleId: '/project/node_modules/.pnpm/@wevu+web-apis@1.0.0/node_modules/@wevu/web-apis/dist/index.mjs',
    })).toBe(true)

    const output = createSharedBuildOutput(createConfigService(), () => [])
    expect(output.chunkFileNames({
      name: 'dist',
      facadeModuleId: '/project/node_modules/.pnpm/@wevu+web-apis@1.0.0/node_modules/@wevu/web-apis/dist/index.mjs',
    })).toBe(REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME)
  })

  it('keeps shared chunk exports semantic for DevTools incremental rebuilds', () => {
    const output = createSharedBuildOutput(createConfigService(), () => [])

    expect(output.minifyInternalExports).toBe(false)
  })

  it.each([false, true])('labels function-named shared groups in development=%s', (isDev) => {
    const output = createSharedBuildOutput(createTestConfigService({}, { isDev }), () => [])

    expect(output.codeSplitting.groups.map(group => 'debugName' in group ? group.debugName : undefined)).toEqual([
      'weapp-vite:stable-hashed-dist-chunk',
      ...(isDev ? ['weapp-vite:wevu-template'] : []),
      'weapp-vite:cross-package-shared-chunk',
      'weapp-vite:advanced-chunk',
    ])
  })

  it('keeps template helpers in their own mini-program development vendor group', () => {
    const service = createTestConfigService({}, { isDev: true })
    const output = createSharedBuildOutput(service, () => [])
    const group = output.codeSplitting.groups.find(item => 'debugName' in item && item.debugName === 'weapp-vite:wevu-template')
    expect(group?.priority).toBeGreaterThan(STABLE_VENDOR_CHUNK_PRIORITY)
    const matches = group?.test as (id: string) => boolean
    expect(matches('/project/node_modules/wevu/dist/dev/runtime/template.mjs')).toBe(true)
    expect(matches('/repo/packages-runtime/wevu/dist/dev/internal-template.mjs')).toBe(true)
    expect(matches('/project/node_modules/wevu/dist/dev/reactivity/ref.mjs')).toBe(false)
    expect(matches('/project/src/runtime/template.mjs')).toBe(false)
    const web = createSharedBuildOutput(service, () => [], { runtime: 'web' })
    expect(web.codeSplitting.groups.some(item => 'debugName' in item && item.debugName === 'weapp-vite:wevu-template')).toBe(false)
  })

  it.each([
    { runtime: 'miniprogram', isDev: false, expected: 'packageA/[name].js' },
    { runtime: 'miniprogram', isDev: true, expected: '[name].js' },
    { runtime: 'web', isDev: false, expected: '[name].js' },
  ] as const)('按本轮消费方决定 $runtime 动态入口路径，开发模式=$isDev', ({ runtime, isDev, expected }) => {
    const output = createSharedBuildOutput(createTestConfigService({}, { isDev }), () => ['packageA'], { runtime })
    const group = output.codeSplitting.groups.at(-1)!
    const facadeModuleId = '/project/src/shared/lazy.ts'
    const chunk = { facadeModuleId, name: 'lazy', isDynamicEntry: true }
    const dynamicImporters = ['/project/src/packageA/page.ts']
    const ctx = {
      getModuleInfo: (id: string) => id === facadeModuleId ? { dynamicImporters } : { isEntry: true },
    }
    group.name(facadeModuleId, ctx)
    expect(output.chunkFileNames(chunk)).toBe(expected)
    dynamicImporters.push('/project/src/app.ts')
    group.name(facadeModuleId, ctx)
    expect(output.chunkFileNames(chunk)).toBe('[name].js')
  })

  it('lets the cross-package group claim only names outside sub-package roots', () => {
    const output = createSharedBuildOutput(createConfigService({ sharedStrategy: 'duplicate' }), () => ['packageA', 'packageB'])
    const crossPackageGroup = output.codeSplitting.groups.find(group => 'debugName' in group && group.debugName === 'weapp-vite:cross-package-shared-chunk')!
    const advancedGroup = output.codeSplitting.groups[output.codeSplitting.groups.length - 1]!
    const ctx = {
      getModuleInfo: (id: string) => ({
        importers: id.endsWith('/local.ts')
          ? ['/project/src/packageA/pages/a.ts', '/project/src/packageA/pages/b.ts']
          : ['/project/src/packageA/pages/a.ts', '/project/src/packageB/pages/c.ts'],
      }),
    } as any

    expect(crossPackageGroup).toMatchObject({ priority: 1 })
    expect('priority' in advancedGroup ? advancedGroup.priority : undefined).toBeUndefined()
    // 只属于 packageA 的模块留给默认分组，跨分包模块由高优先级分组先认领
    expect(advancedGroup.name('/project/src/composables/local.ts', ctx)).toBe('packageA/common')
    expect(crossPackageGroup.name('/project/src/composables/local.ts', ctx)).toBeUndefined()
    expect(crossPackageGroup.name('/project/src/shared/desc.ts', ctx)).toBe('weapp_shared_virtual/packageA+packageB/common')
    expect(crossPackageGroup.name('/project/src/shared/main.ts', {
      getModuleInfo: () => ({
        importers: ['/project/src/app.ts', '/project/src/packageA/pages/a.ts'],
      }),
    } as any)).toBeUndefined()
  })

  it('keeps production vendor grouping for app builds and the existing plugin output topology', () => {
    const stableVendorId = '/project/packages-runtime/wevu/dist/src-BD3I133J.mjs'
    const findStableVendorGroup = (config: Partial<ConfigService>) => {
      const output = createSharedBuildOutput(createTestConfigService({}, config), () => [])
      return output.codeSplitting.groups.find(group => 'debugName' in group && group.debugName === 'weapp-vite:stable-hashed-dist-chunk') as { test?: (id: string) => boolean }
    }

    expect(findStableVendorGroup({ isDev: false, pluginOnly: false }).test?.(stableVendorId)).toBe(true)
    expect(findStableVendorGroup({ isDev: false, pluginOnly: true }).test?.(stableVendorId)).toBe(false)
    expect(findStableVendorGroup({ isDev: true, pluginOnly: true }).test?.(stableVendorId)).toBe(true)
  })

  it('relaxes entry signatures when preserved modules are configured', () => {
    expect(createSharedBuildConfig(createConfigService({
      preserveModules: ['utils/**'],
    }), {
      subPackageMap: {
        keys: () => [],
      },
    } as any).build?.rolldownOptions).toMatchObject({
      preserveEntrySignatures: 'allow-extension',
    })
  })

  it('places preserved module grouping before generic shared chunks', () => {
    const output = createSharedBuildOutput(createConfigService({
      preserveModules: ['utils/**'],
    }), () => [])

    expect(output.codeSplitting.groups).toHaveLength(4)
    expect(output.codeSplitting.groups[0]).toMatchObject({
      priority: 100,
      minShareCount: 1,
      includeDependenciesRecursively: false,
    })
    expect(output.codeSplitting.groups[1]).toMatchObject({
      debugName: 'weapp-vite:stable-hashed-dist-chunk',
      priority: STABLE_VENDOR_CHUNK_PRIORITY,
    })
  })

  it('does not assign a wevu owner name to mixed semantic or hashed vendor chunks', () => {
    const hashedRuntime = '/project/node_modules/wevu/dist/runtime-BD3I133J.mjs'
    const preservedRuntime = '/project/node_modules/wevu/dist/dev/internal-runtime.mjs'
    const dependency = '/project/node_modules/.pnpm/dayjs@1.11.23/node_modules/dayjs/dayjs.min.js'
    const runtimeSupport = '/project/node_modules/@weapp-core/constants/dist/index.js'
    const mixedChunk = {
      name: 'common',
      moduleIds: [hashedRuntime, dependency],
    }
    const output = createSharedBuildOutput(createConfigService(), () => [])

    expect(resolveStableHashedDistChunkFileName(mixedChunk)).toBe('weapp-vendors/common.js')
    expect(output.chunkFileNames(mixedChunk)).toBe('weapp-vendors/common.js')
    expect(resolveStableHashedDistChunkFileName({
      moduleIds: ['wevu', dependency],
    })).toBe('weapp-vendors/common.js')
    expect(resolveStableHashedDistChunkFileName({
      moduleIds: ['wevu', preservedRuntime, hashedRuntime],
    })).toBe('weapp-vendors/wevu-runtime.js')
    expect(resolveStableHashedDistChunkFileName({
      moduleIds: [hashedRuntime, '/project/src/layouts/shared.ts'],
    })).toBe('weapp-vendors/wevu-runtime.js')
    expect(resolveStableHashedDistChunkFileName({
      moduleIds: [hashedRuntime, runtimeSupport, '/project/src/layouts/shared.ts'],
    })).toBe('weapp-vendors/wevu-runtime.js')
  })

  it('keeps web shared chunk names without changing miniprogram vendor naming', () => {
    const miniprogramOutput = createSharedBuildOutput(createConfigService(), () => [])
    const webOutput = createSharedBuildOutput(createConfigService(), () => [], { runtime: 'web' })
    const chunk = {
      name: 'common',
      moduleIds: [
        '/project/src/shared/common.ts',
        '/project/node_modules/entities/dist/decode-D3I133J.mjs',
      ],
    }

    expect(miniprogramOutput.codeSplitting.groups).toHaveLength(3)
    expect(webOutput.codeSplitting.groups).toHaveLength(3)
    expect(miniprogramOutput.chunkFileNames(chunk)).toBe('weapp-vendors/entities-decode.js')
    expect(webOutput.chunkFileNames(chunk)).toBe('[name].js')
  })

  it('isolates request globals modules before generic vendor grouping', () => {
    const resolveName = createChunkNameResolver()

    expect(isRequestGlobalsRuntimeModuleId(
      '/project/node_modules/.pnpm/@wevu+web-apis@1.0.0/node_modules/@wevu/web-apis/dist/index.mjs',
    )).toBe(true)
    expect(isRequestGlobalsRuntimeModuleId(
      '/project/packages-runtime/web-apis/dist/shared-BD3I133J.mjs',
    )).toBe(true)
    expect(resolveName(
      '/project/node_modules/.pnpm/@wevu+web-apis@1.0.0/node_modules/@wevu/web-apis/dist/index.mjs',
      {
        getModuleInfo: () => ({
          importers: [
            '/project/src/app.ts',
            '/project/src/pages/index/index.ts',
          ],
        }),
      },
    )).toBe(REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME.replace(/\.js$/, ''))
  })

  it('renames hashed workspace dist chunks to stable vendor file names', () => {
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages-runtime/wevu/dist/src-BD3I133J.mjs',
    })).toBe('weapp-vendors/wevu-src.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages-runtime/wevu/dist/src-BdXSqz-9.mjs',
    })).toBe('weapp-vendors/wevu-src.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages-runtime/wevu/dist/dev/src-BD3I133J.mjs',
    })).toBe('weapp-vendors/wevu-src.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages-runtime/wevu/dist/store-BD3I133J.mjs',
      moduleIds: [
        '/project/packages-runtime/wevu/dist/store-BD3I133J.mjs',
        '/project/packages-runtime/wevu/dist/dev/src-BD3I133J.mjs',
      ],
    })).toBe('weapp-vendors/wevu-store.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages-runtime/wevu/dist/index-BD3I133J.mjs',
      moduleIds: [
        '/project/packages-runtime/wevu/dist/index-BD3I133J.mjs',
        '/project/packages-runtime/wevu/dist/src-BD3I133J.mjs',
      ],
    })).toBe('weapp-vendors/wevu-index.js')
    expect(resolveStableHashedDistChunkFileName({
      moduleIds: [
        '/project/packages-runtime/wevu/dist/dev/ref-Bxwe2Kfo.mjs',
        '/project/packages-runtime/wevu/dist/dev/watch-B46crqgs.mjs',
        '/project/packages-runtime/wevu/dist/dev/templateRef-D6APbgBW.mjs',
      ],
    })).toBe('weapp-vendors/wevu-watch.js')
    expect(resolveStableHashedDistChunkName({
      facadeModuleId: '/project/packages-runtime/wevu/dist/src-BD3I133J.mjs',
    })).toBe('weapp-vendors/wevu-src')
    expect(isStableHashedDistChunkModule(
      '/project/packages-runtime/wevu/dist/src-BD3I133J.mjs',
    )).toBe(true)
    expect(isStableHashedDistChunkModule(
      '/project/src/pages/index/index.ts',
    )).toBe(false)

    const output = createSharedBuildOutput(createTestConfigService({}, { isDev: true }), () => [])
    expect(output.codeSplitting.groups[0]).toMatchObject({
      debugName: 'weapp-vite:stable-hashed-dist-chunk',
      priority: STABLE_VENDOR_CHUNK_PRIORITY,
      minShareCount: 1,
      minSize: 0,
      minModuleSize: 0,
    })
    expect(output.chunkFileNames({
      name: 'src-BD3I133J',
      facadeModuleId: '/project/packages-runtime/wevu/dist/dev/src-BD3I133J.mjs',
    })).toBe('weapp-vendors/wevu-src.js')
  })

  it('groups preserved wevu modules under semantic stable vendor names', () => {
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages-runtime/wevu/dist/dev/internal-runtime.mjs',
    })).toBe('weapp-vendors/wevu-runtime.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/node_modules/wevu/dist/reactivity/ref.mjs',
    })).toBe('weapp-vendors/wevu-reactivity.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages-runtime/wevu/src/runtime/template.ts',
    })).toBe('weapp-vendors/wevu-template.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/node_modules/wevu/dist/dev/router/createRouter.mjs',
    })).toBe('weapp-vendors/wevu-router.js')

    const output = createSharedBuildOutput(createTestConfigService({}, { isDev: true }), () => [])
    expect(output.codeSplitting.groups[0]!.name(
      '/project/node_modules/wevu/dist/dev/store/define.mjs',
    )).toBe('weapp-vendors/wevu-store')
    expect(output.chunkFileNames({
      name: 'weapp-vendors/wevu-router',
      moduleIds: [
        '/project/node_modules/wevu/dist/dev/runtime/hooks/base.mjs',
        '/project/node_modules/wevu/dist/dev/router/createRouter.mjs',
      ],
    })).toBe('weapp-vendors/wevu-router.js')
  })

  it('renames hashed node_modules dist chunks to stable vendor file names', () => {
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/node_modules/.pnpm/@scope+pkg@1.0.0/node_modules/@scope/pkg/dist/store-fwgCLl_K.mjs',
    })).toBe('weapp-vendors/scope-pkg-store.js')
  })

  it('keeps request globals support chunks under weapp-vendors for devtools module discovery', () => {
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/node_modules/.pnpm/@wevu+web-apis@1.0.0/node_modules/@wevu/web-apis/dist/shared-BD3I133J.mjs',
    })).toBe('weapp-vendors/request-globals-wevu-web-apis-shared.js')
  })

  it('keeps weapp-vite runtime under a stable vendor chunk in dev', () => {
    expect(isWeappViteRuntimeModuleId(
      '/project/node_modules/weapp-vite/dist/runtime.mjs',
    )).toBe(true)
    expect(isWeappViteRuntimeModuleId(
      '/project/packages/weapp-vite/src/plugins/vue/runtime.ts',
    )).toBe(true)
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/node_modules/weapp-vite/dist/runtime.mjs',
    })).toBe('weapp-vendors/weapp-vite-runtime.js')
    expect(resolveStableHashedDistChunkFileName({
      facadeModuleId: '/project/packages/weapp-vite/src/plugins/vue/runtime.ts',
    })).toBe('weapp-vendors/weapp-vite-runtime.js')

    const output = createSharedBuildOutput(createTestConfigService({}, { isDev: true }), () => [])
    expect(output.codeSplitting.groups[0]!.name(
      '/project/node_modules/weapp-vite/dist/runtime.mjs',
    )).toBe('weapp-vendors/weapp-vite-runtime')
    expect(output.chunkFileNames({
      name: 'runtime',
      facadeModuleId: '/project/node_modules/weapp-vite/dist/runtime.mjs',
    })).toBe('weapp-vendors/weapp-vite-runtime.js')
  })

  it('keeps hashed dist chunk groups stable across full and incremental rebuilds', () => {
    const resolveName = createChunkNameResolver({}, { isDev: true })
    const moduleId = '/project/packages-runtime/wevu/dist/src-BD3I133J.mjs'

    expect(resolveName(moduleId, {
      getModuleInfo: () => ({
        importers: [
          '/project/src/app.ts',
          '/project/src/pages/index/index.ts',
        ],
      }),
    })).toBe('weapp-vendors/wevu-src')
    expect(resolveName(moduleId, {
      getModuleInfo: () => ({
        importers: ['/project/src/pages/index/index.ts'],
      }),
    })).toBe('weapp-vendors/wevu-src')
  })

  it('returns undefined for path mode when there is only one importer', () => {
    const resolveName = createChunkNameResolver({
      sharedMode: 'path',
    })

    const result = resolveName('/project/src/shared/feature.ts', {
      getModuleInfo: () => ({
        importers: ['/project/src/pages/index/index.ts'],
      }),
    })

    expect(result).toBeUndefined()
  })

  it('uses sharedPathRoot to shorten path-mode chunk names', () => {
    const resolveName = createChunkNameResolver({
      sharedMode: 'path',
      sharedPathRoot: 'src/shared',
    })

    const result = resolveName('/project/src/shared/deep/feature.ts', {
      getModuleInfo: () => ({
        importers: [
          '/project/src/pages/index/index.ts',
          '/project/src/packageA/pages/foo.ts',
        ],
      }),
    })

    expect(result).toBe('deep/feature')
  })

  it('falls back to srcRoot when sharedPathRoot is outside srcRoot', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    const resolveName = createChunkNameResolver({
      sharedMode: 'path',
      sharedPathRoot: '../outside-src',
    })

    const result = resolveName('/project/src/shared/feature.ts', {
      getModuleInfo: () => ({
        importers: [
          '/project/src/pages/index/index.ts',
          '/project/src/packageA/pages/foo.ts',
        ],
      }),
    })

    expect(result).toBe('shared/feature')
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('sharedPathRoot "../outside-src" 不在 srcRoot 内'))
  })

  it('supports string forceDuplicatePatterns when pseudo-main importer graph is incomplete', () => {
    const resolveName = createChunkNameResolver({
      sharedStrategy: 'duplicate',
      forceDuplicatePatterns: ['action/**'],
    })

    const result = resolveName('/project/src/utils.ts', {
      getModuleInfo: (id: string) => {
        const graph: Record<string, string[]> = {
          '/project/src/utils.ts': [
            '/project/src/packageA/pages/foo.ts',
            '/project/src/packageB/pages/bar.ts',
            '/project/src/action/test2.ts',
          ],
          '/project/src/packageA/pages/foo.ts': [],
          '/project/src/packageB/pages/bar.ts': [],
        }
        return {
          importers: graph[id] ?? [],
        }
      },
    })

    expect(result).toBe('weapp_shared_virtual/packageA+packageB/common')
  })

  it('supports regexp forceDuplicatePatterns against absolute ids', () => {
    const resolveName = createChunkNameResolver({
      sharedStrategy: 'duplicate',
      forceDuplicatePatterns: [/\/project\/src\/action\/.+\.ts$/],
    })

    const result = resolveName('/project/src/utils.ts', {
      getModuleInfo: (id: string) => {
        const graph: Record<string, string[]> = {
          '/project/src/utils.ts': [
            '/project/src/packageA/pages/foo.ts',
            '/project/src/packageB/pages/bar.ts',
            '/project/src/action/test2.ts',
          ],
          '/project/src/packageA/pages/foo.ts': [],
          '/project/src/packageB/pages/bar.ts': [],
        }
        return {
          importers: graph[id] ?? [],
        }
      },
    })

    expect(result).toBe('weapp_shared_virtual/packageA+packageB/common')
  })

  it('prefers sharedOverrides over the default sharedMode', () => {
    const resolveName = createChunkNameResolver({
      sharedMode: 'common',
      sharedOverrides: [
        { test: 'shared/path-only.ts', mode: 'path' },
        { test: /shared\/inline-only\.ts$/, mode: 'inline' },
      ],
    })

    const pathResult = resolveName('/project/src/shared/path-only.ts', {
      getModuleInfo: () => ({
        importers: [
          '/project/src/pages/index/index.ts',
          '/project/src/packageA/pages/foo.ts',
        ],
      }),
    })
    const inlineResult = resolveName('/project/src/shared/inline-only.ts', {
      getModuleInfo: () => ({
        importers: [
          '/project/src/pages/index/index.ts',
          '/project/src/packageB/pages/bar.ts',
        ],
      }),
    })

    expect(pathResult).toBe('shared/path-only')
    expect(inlineResult).toBeUndefined()
  })

  it('uses package-relative ids for node_modules path chunks', () => {
    const resolveName = createChunkNameResolver({
      sharedMode: 'path',
      sharedPathRoot: 'src/shared',
    })

    const result = resolveName('/project/node_modules/fake-pkg/index.js', {
      getModuleInfo: () => ({
        importers: [
          '/project/src/pages/index/index.ts',
          '/project/src/packageA/pages/foo.ts',
        ],
      }),
    })

    expect(result).toBe('fake-pkg/index')
  })

  it('falls back to the default sharedMode when overrides do not match', () => {
    const resolveName = createChunkNameResolver({
      sharedMode: 'common',
      sharedOverrides: [
        { test: 'shared/path-only.ts', mode: 'path' },
      ],
    })

    const result = resolveName('/project/src/shared/other.ts', {
      getModuleInfo: () => ({
        importers: [
          '/project/src/pages/index/index.ts',
          '/project/src/packageA/pages/foo.ts',
        ],
      }),
    })

    expect(result).toBe('common')
  })

  it('creates shared build config from scan service subpackage roots', () => {
    const config = createSharedBuildConfig(
      createConfigService({
        sharedMode: 'path',
      }),
      {
        subPackageMap: new Map([
          ['packageA', {}],
          ['packageB', {}],
        ]),
      } as any,
    )

    const groups = config.build!.rolldownOptions!.output!.codeSplitting.groups
    const resolveName = groups[groups.length - 1]!.name
    const result = resolveName('/project/src/shared/deep/feature.ts', {
      getModuleInfo: () => ({
        importers: [
          '/project/src/pages/index/index.ts',
          '/project/src/packageA/pages/foo.ts',
        ],
      }),
    })

    expect(result).toBe('shared/deep/feature')
  })
})

const SHIM_GROUP_DEBUG_NAME = 'weapp-vite:web-runtime-shim'

interface OutputGroup {
  debugName?: string
  priority?: number
  name?: unknown
  test?: (id: string) => boolean
}

interface ShimBuildOutput {
  codeSplitting: { groups: OutputGroup[] }
  chunkFileNames: (chunk: { name: string, moduleIds?: string[], facadeModuleId?: string | null }) => string
}

/**
 * @description 构造仅覆盖 native shim 分组读取字段的最小 ConfigService 替身。
 */
function createNativeConfigServiceStub(weappViteConfig: Record<string, unknown>): ConfigService {
  return {
    cwd: '/virtual/project',
    isDev: false,
    absoluteSrcRoot: '/virtual/project/src',
    relativeAbsoluteSrcRoot: (id: string) => id.replace('/virtual/project/src/', ''),
    packageJson: { dependencies: {} },
    weappViteConfig,
  } as unknown as ConfigService
}

/**
 * @description 按 debugName 取出 Rolldown 原生分组规则。
 */
function findGroup(output: ShimBuildOutput, debugName: string) {
  return output.codeSplitting.groups.find(group => group.debugName === debugName)
}

describe('native web runtime chunking', () => {
  it('does not register a forced shim vendor group (precise bundler chunking)', () => {
    const output = createSharedBuildOutput(
      createNativeConfigServiceStub({
        appPrelude: {
          mode: 'usage',
          webRuntime: { targets: ['fetch'], globalTargets: ['fetch'] },
        },
      }),
      () => [],
    ) as unknown as ShimBuildOutput

    // 精确优先：绑定与桥接的分包交给打包器自然分组，不再注册强制 shim vendor。
    expect(findGroup(output, SHIM_GROUP_DEBUG_NAME)).toBeUndefined()
  })
})

const APP_PRELUDE_GROUP_DEBUG_NAME = 'weapp-vite:web-runtime-app-prelude'
const APP_PRELUDE_CHUNK_FILE_BASENAME = 'weapp-vendors/web-runtime-app-prelude.js'
const APP_PRELUDE_CHUNK_NAME = APP_PRELUDE_CHUNK_FILE_BASENAME.replace(/\.js$/, '')

describe('usage-mode app prelude vendor chunk', () => {
  it.each([
    ['usage mode', { appPrelude: { mode: 'usage', webRuntime: false } }],
    ['usage mode with Web Runtime targets', { appPrelude: { mode: 'usage', webRuntime: { targets: ['fetch'], globalTargets: ['fetch'] } } }],
    ['legacy require mode', { appPrelude: { mode: 'require' } }],
    ['disabled appPrelude', { appPrelude: { mode: 'usage', enabled: false } }],
    ['absent appPrelude config', {}],
  ])('does not register the app prelude group or its stable file name for %s', (_label, weappViteConfig) => {
    const output = createSharedBuildOutput(
      createNativeConfigServiceStub(weappViteConfig),
      () => [],
    ) as unknown as ShimBuildOutput

    // usage 模式不再注入自定义 Prelude，也不注册独立 vendor 分组；旧模式产物结构与分组数量保持原样。
    expect(findGroup(output, APP_PRELUDE_GROUP_DEBUG_NAME)).toBeUndefined()
    expect(output.chunkFileNames({ name: APP_PRELUDE_CHUNK_NAME })).not.toBe(APP_PRELUDE_CHUNK_FILE_BASENAME)
  })
})
