import { beforeEach, describe, expect, it, vi } from 'vitest'
import { classifyVueSfcBlockChanges, resolveVueSfcHmrSignatures, resolveVueSfcStyleIndependentSignature } from 'wevu/compiler'
import { createModuleGraphService } from '../../../../moduleGraph'
import { transformVueLikeFile } from './transformFile'

const compileVueFileMock = vi.hoisted(() => vi.fn(async () => ({
  template: '<view />',
  script: 'Component({ refreshed: true })',
  meta: {
    styleBlocks: [],
    cssVars: [],
  },
})))
const compileJsxFileMock = vi.hoisted(() => vi.fn(async () => ({
  template: '<view />',
  script: 'Component({ refreshed: true })',
  meta: {
    styleBlocks: [],
  },
})))
const readFileCachedMock = vi.hoisted(() => vi.fn(async () => '<template><view /></template>'))
const syncVueSfcStyleDependenciesMock = vi.hoisted(() => vi.fn(() => []))
const createPageEntryMatcherMock = vi.hoisted(() => vi.fn(() => ({
  isPageFile: vi.fn(async () => false),
  markDirty: vi.fn(),
})))
const getSourceFromVirtualIdMock = vi.hoisted(() => vi.fn((id: string) => id))
const createCompileVueFileOptionsMock = vi.hoisted(() => vi.fn(() => ({})))
const emitScopedSlotChunksMock = vi.hoisted(() => vi.fn())
const registerScopedSlotHostGenericsMock = vi.hoisted(() => vi.fn())
const addNormalizedWatchFileMock = vi.hoisted(() => vi.fn())
const addNormalizedWatchFilesMock = vi.hoisted(() => vi.fn())
const resolveVueSfcStyleIndependentSignatureMock = vi.hoisted(() => vi.fn((source: string) => source.replace(/<style[\s\S]*?<\/style>/g, '')))

vi.mock('wevu/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('wevu/compiler')>()
  return {
    ...actual,
    compileJsxFile: compileJsxFileMock,
    compileVueFile: compileVueFileMock,
    resolveVueSfcStyleIndependentSignature: resolveVueSfcStyleIndependentSignatureMock,
  }
})

vi.mock('../../../utils/cache', () => ({
  readFile: readFileCachedMock,
}))

vi.mock('../../../utils/invalidateEntry', () => ({
  syncVueSfcStyleDependencies: syncVueSfcStyleDependenciesMock,
}))

vi.mock('../../../utils/watchFiles', () => ({
  addNormalizedWatchFile: addNormalizedWatchFileMock,
  addNormalizedWatchFiles: addNormalizedWatchFilesMock,
}))

vi.mock('../../../wevu', () => ({
  createPageEntryMatcher: createPageEntryMatcherMock,
}))

vi.mock('../../resolver', () => ({
  getSourceFromVirtualId: getSourceFromVirtualIdMock,
}))

vi.mock('../compileOptions', () => ({
  createCompileVueFileOptions: createCompileVueFileOptionsMock,
  isVueTransformSourceMapEnabled: vi.fn(() => false),
  resolveSfcStylePreprocessOptions: vi.fn(() => undefined),
}))

vi.mock('../scopedSlot', () => ({
  emitScopedSlotChunks: emitScopedSlotChunksMock,
  registerScopedSlotHostGenerics: registerScopedSlotHostGenericsMock,
}))

function createBaseOptions(overrides: Record<string, any> = {}) {
  const options = {
    ctx: {
      moduleGraphService: createModuleGraphService(),
      configService: {
        isDev: true,
        platform: 'weapp',
        outputExtensions: { js: 'js' },
        relativeOutputPath: (value: string) => value.replace('/project/src/', ''),
        weappViteConfig: {},
      },
      runtimeState: {
        scan: {
          isDirty: false,
        },
        build: {
          hmr: {
            dirtyVueEntryIds: new Set<string>(),
            vueEntryHasTemplate: new Map(),
            vueEntrySfcSignatures: new Map(),
            vueEntryStyleBindings: new Map(),
            vueEntryTailwindContentSignatures: new Map(),
            vueEntryTailwindTemplateContentSignatures: new Map(),
            vueEntryTailwindScriptContentSignatures: new Map(),
            profile: {},
          },
        },
      },
      autoImportService: {
        resolve: () => undefined,
      },
    },
    pluginCtx: {
      addWatchFile: vi.fn(),
      emitFile: vi.fn(),
    },
    code: '<template><view /></template>',
    id: '/project/src/components/card.vue',
    compilationCache: new Map<string, any>(),
    setAppShell: vi.fn(),
    pageMatcher: null,
    setPageMatcher: vi.fn(),
    scanDirtySynced: true,
    setScanDirtySynced: vi.fn(),
    reExportResolutionCache: new Map(),
    compileOptionsCache: new Map(),
    componentMetaCache: new Map(),
    nativeSlotContextCache: new Map(),
    styleBlocksCache: new Map(),
    styleRefreshTokens: new Map(),
    scopedSlotModules: new Map(),
    emittedScopedSlotChunks: new Set(),
    classStyleRuntimeWarned: { value: false },
    readAndParseSfc: vi.fn(),
    createReadAndParseSfcOptions: vi.fn(),
    ...overrides,
  } as any
  for (const cached of options.compilationCache.values()) {
    cached.pageLayoutSignature ??= 'null'
    cached.appShellSignature ??= 'null'
  }
  return options
}

describe('transformVueLikeFile cache reuse', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    compileVueFileMock.mockResolvedValue({
      template: '<view />',
      script: 'Component({ refreshed: true })',
      meta: {
        styleBlocks: [],
        cssVars: [],
      },
    })
    compileJsxFileMock.mockResolvedValue({
      template: '<view />',
      script: 'Component({ refreshed: true })',
      meta: {
        styleBlocks: [],
      },
    })
    readFileCachedMock.mockResolvedValue('<template><view /></template>')
    syncVueSfcStyleDependenciesMock.mockReturnValue([])
    createPageEntryMatcherMock.mockReturnValue({
      isPageFile: vi.fn(async () => false),
      markDirty: vi.fn(),
    })
    getSourceFromVirtualIdMock.mockImplementation((id: string) => id)
    createCompileVueFileOptionsMock.mockReturnValue({})
    resolveVueSfcStyleIndependentSignatureMock.mockImplementation((source: string) => source.replace(/<style[\s\S]*?<\/style>/g, ''))
  })

  it('keeps physical SFC signatures separate from transformed code across template A to B to A', async () => {
    const original = '<script setup>const count = 1</script><template><view>A {{ count }}</view></template>'
    const updated = original.replace('A {{ count }}', 'B {{ count }}')
    const options = createBaseOptions()
    const hmr = options.ctx.runtimeState.build.hmr

    for (const [rawSource, nextSource] of [[original, updated], [updated, original], [original, updated]]) {
      const transformedSource = rawSource.replace('const count', 'const injected = true; const count')
      hmr.vueEntrySfcSignatures.set(options.id, resolveVueSfcHmrSignatures(rawSource, options.id).blockSignatures)
      readFileCachedMock.mockResolvedValue(nextSource)
      options.code = transformedSource
      await expect(transformVueLikeFile(options)).resolves.toMatchObject({ code: expect.any(String) })

      expect(readFileCachedMock).not.toHaveBeenCalled()
      expect(options.compilationCache.get(options.id).source).toBe(transformedSource)
      expect(hmr.vueEntrySfcSignatures.get(options.id)).toEqual(resolveVueSfcHmrSignatures(rawSource, options.id).blockSignatures)
      expect(classifyVueSfcBlockChanges(
        hmr.vueEntrySfcSignatures.get(options.id),
        resolveVueSfcHmrSignatures(nextSource, options.id).blockSignatures!,
      )).toEqual(['template'])
    }
  })

  it('reuses cached vue compilation when source and invalidation state are unchanged', async () => {
    const cachedResult = {
      template: '<view />',
      script: 'Component({ cached: true })',
      meta: {
        styleBlocks: [{ attrs: {}, content: '.card{}' }],
      },
    }
    const options = createBaseOptions({
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: cachedResult,
          source: '<template><view /></template>',
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
        }],
      ]),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ cached: true })'),
    })

    expect(compileVueFileMock).not.toHaveBeenCalled()
    expect(compileJsxFileMock).not.toHaveBeenCalled()
    expect(options.compilationCache.get('/project/src/components/card.vue').refreshToken).toBe(0)
  })

  it('replays cached scoped-slot chunks into every native build generation', async () => {
    const result = {
      template: '<slot />',
      script: 'Component({ cached: true })',
      scopedSlotComponents: [{ id: 'default-0', script: 'Component({ slot: true })' }],
      meta: { styleBlocks: [] },
    }
    const options = createBaseOptions({
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result,
          source: '<template><view /></template>',
          isPage: false,
        }],
      ]),
    })
    for (let generation = 0; generation < 3; generation++) {
      options.scopedSlotModules.clear()
      options.emittedScopedSlotChunks.clear()
      emitScopedSlotChunksMock.mockClear()
      await transformVueLikeFile(options)
      expect(emitScopedSlotChunksMock).toHaveBeenCalledExactlyOnceWith(
        options.pluginCtx,
        'components/card',
        result,
        options.scopedSlotModules,
        options.emittedScopedSlotChunks,
        options.ctx.configService.outputExtensions,
      )
    }
    expect(compileVueFileMock).not.toHaveBeenCalled()
  })

  it('reuses dirty vue entries when transformed source is unchanged', async () => {
    const dirtyVueEntryIds = new Set(['/project/src/components/card.vue'])
    const options = createBaseOptions({
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {},
            },
          },
        },
      },
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: {
            template: '<view />',
            script: 'Component({ cached: true })',
            meta: {
              styleBlocks: [],
            },
          },
          source: '<template><view /></template>',
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
        }],
      ]),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ cached: true })'),
    })

    expect(compileVueFileMock).not.toHaveBeenCalled()
    expect(dirtyVueEntryIds.size).toBe(0)
    expect(options.compilationCache.get('/project/src/components/card.vue').refreshToken).toBe(0)
    expect(resolveVueSfcStyleIndependentSignatureMock).not.toHaveBeenCalled()
  })

  it.each(['view.tsx', 'index.ts'])('recompiles a JSX entry when its template dependency %s changes', async (dependency) => {
    const filename = '/project/src/pages/card.tsx'
    const changedFile = `/project/src/shared/${dependency}`
    const source = 'export default { render: () => <view /> }'
    const dirtyVueEntryIds = new Set([filename])
    const options = createBaseOptions({
      code: source,
      id: filename,
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {
                file: dependency === 'index.ts' ? '/project/src/other.ts' : changedFile,
                dirtyReasonSummary: ['importer-graph:1'],
              },
            },
          },
        },
      },
      compilationCache: new Map([
        [filename, {
          result: {
            template: '<view>cached</view>',
            script: 'Component({ cached: true })',
            meta: { jsxDependencies: [changedFile] },
          },
          source,
          isPage: false,
          refreshToken: 0,
        }],
      ]),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ refreshed: true })'),
    })

    expect(compileJsxFileMock).toHaveBeenCalledTimes(1)
    expect(dirtyVueEntryIds.size).toBe(0)
  })

  it('recompiles the same TSX source when a utility becomes a registered component', async () => {
    const filename = '/project/src/Card.tsx'
    const source = 'export default () => <view>registered</view>'
    const options = createBaseOptions({ id: filename, code: source })
    options.compilationCache.set(filename, {
      jsxComponentEntry: false,
      source,
      isPage: false,
      result: { script: 'export default () => "utility"' },
    })
    createCompileVueFileOptionsMock.mockReturnValue({ jsx: { componentEntry: true } })
    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ refreshed: true })'),
    })
    expect(options.compilationCache.get(filename).result.template).toBe('<view />')
  })

  it('recompiles dirty vue entries when transformed source changes', async () => {
    const dirtyVueEntryIds = new Set(['/project/src/components/card.vue'])
    const options = createBaseOptions({
      code: '<template><view>{{ title }}</view></template>',
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {},
            },
          },
        },
      },
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: {
            template: '<view />',
            script: 'Component({ cached: true })',
            meta: {
              styleBlocks: [],
            },
          },
          source: '<template><view /></template>',
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
        }],
      ]),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ refreshed: true })'),
    })

    expect(compileVueFileMock).toHaveBeenCalledTimes(1)
    expect(dirtyVueEntryIds.size).toBe(0)
  })

  it('does not parse styled sfc blocks before reusing an unchanged cached compilation', async () => {
    const source = '<template><view /></template><style>.card{color:red}</style>'
    const readAndParseSfc = vi.fn()
    const options = createBaseOptions({
      code: source,
      readAndParseSfc,
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: {
            template: '<view />',
            script: 'Component({ cached: true })',
            meta: {
              styleBlocks: [{ attrs: {}, content: '.card{color:red}' }],
            },
          },
          source,
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
        }],
      ]),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ cached: true })'),
    })

    expect(readAndParseSfc).not.toHaveBeenCalled()
    expect(compileVueFileMock).not.toHaveBeenCalled()
  })

  it('does not parse styled sfc blocks before full dirty recompilation', async () => {
    const previousSource = '<template><view /></template><script>const title = "old"</script><style>.card{color:red}</style>'
    const nextSource = '<template><view /></template><script>const title = "new"</script><style>.card{color:red}</style>'
    const dirtyVueEntryIds = new Set(['/project/src/components/card.vue'])
    const readAndParseSfc = vi.fn()
    const options = createBaseOptions({
      code: nextSource,
      readAndParseSfc,
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {
                eventId: 'hmr-1',
                dirtyReasonSummary: ['entry-style-only:1'],
              },
            },
          },
        },
      },
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: {
            template: '<view />',
            script: 'Component({ cached: true })',
            meta: {
              styleBlocks: [{ attrs: {}, content: '.card{color:red}' }],
            },
          },
          source: previousSource,
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
          styleIndependentSignature: resolveVueSfcStyleIndependentSignature(previousSource, '/project/src/components/card.vue'),
        }],
      ]),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ refreshed: true })'),
    })

    expect(readAndParseSfc).not.toHaveBeenCalled()
    expect(compileVueFileMock).toHaveBeenCalledTimes(1)
    expect(dirtyVueEntryIds.size).toBe(0)
  })

  it('reuses cached vue compilation for style-only dirty updates', async () => {
    const previousSource = '<template><view /></template><style>.card{color:red}</style>'
    const nextSource = '<template><view /></template><style>.card{color:blue}</style>'
    const dirtyVueEntryIds = new Set(['/project/src/components/card.vue'])
    const cachedResult = {
      template: '<view />',
      script: 'Component({ cached: true })',
      meta: {
        styleBlocks: [{ attrs: {}, content: '.card{color:red}' }],
        cssVars: [],
      },
    }
    const nextStyleBlocks = [{ attrs: {}, content: '.card{color:blue}' }]
    const options = createBaseOptions({
      code: nextSource,
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {
                eventId: 'hmr-1',
                dirtyReasonSummary: ['entry-style-only:1'],
              },
            },
          },
        },
      },
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: cachedResult,
          source: previousSource,
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
          styleIndependentSignature: resolveVueSfcStyleIndependentSignature(previousSource, '/project/src/components/card.vue'),
        }],
      ]),
      readAndParseSfc: vi.fn(async () => ({
        descriptor: {
          styles: nextStyleBlocks,
          cssVars: [],
        },
      })),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ cached: true })'),
    })

    expect(compileVueFileMock).not.toHaveBeenCalled()
    expect(options.compilationCache.get('/project/src/components/card.vue')).toMatchObject({
      source: nextSource,
      refreshToken: 0,
    })
    expect(options.compilationCache.get('/project/src/components/card.vue').result.style).toContain('color:blue')
    expect(options.styleBlocksCache.get('/project/src/components/card.vue')).toBe(nextStyleBlocks)
    expect(options.styleRefreshTokens.get('/project/src/components/card.vue')).toBe('hmr-1')
    expect(dirtyVueEntryIds.size).toBe(0)
  })

  it('refreshes cached style blocks for unchanged vue files when css importers are dirty', async () => {
    const source = '<template><view /></template><style src="./external.css"></style>'
    const dirtyVueEntryIds = new Set(['/project/src/components/card.vue'])
    const previousStyleBlocks = [{
      attrs: { src: './external.css' },
      content: '.external{color:red}',
      lang: 'css',
      src: './external.css',
    }]
    const nextStyleBlocks = [{
      attrs: { src: './external.css' },
      content: '.external{--hmr-marker: refreshed;}',
      lang: 'css',
      src: './external.css',
    }]
    const cachedResult = {
      template: '<view />',
      script: 'Component({ cached: true })',
      style: '.external{color:red}',
      meta: {
        styleBlocks: previousStyleBlocks,
        cssVars: [],
      },
    }
    const readAndParseSfc = vi.fn(async () => ({
      descriptor: {
        styles: nextStyleBlocks,
        cssVars: [],
      },
    }))
    const options = createBaseOptions({
      code: source,
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {
                eventId: 'hmr-2',
                dirtyReasonSummary: ['css-importer:1'],
              },
            },
          },
        },
      },
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: cachedResult,
          source,
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
          styleIndependentSignature: resolveVueSfcStyleIndependentSignatureMock(source, '/project/src/components/card.vue'),
        }],
      ]),
      styleBlocksCache: new Map([
        ['/project/src/components/card.vue', previousStyleBlocks],
      ]),
      readAndParseSfc,
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ cached: true })'),
    })

    expect(readAndParseSfc).toHaveBeenCalledTimes(1)
    expect(compileVueFileMock).not.toHaveBeenCalled()
    expect(options.compilationCache.get('/project/src/components/card.vue')).toMatchObject({
      source,
      refreshToken: 0,
    })
    expect(options.compilationCache.get('/project/src/components/card.vue').result.style).toContain('--hmr-marker: refreshed')
    expect(options.styleBlocksCache.get('/project/src/components/card.vue')).toBe(nextStyleBlocks)
    expect(options.styleRefreshTokens.get('/project/src/components/card.vue')).toBe('hmr-2')
    expect(dirtyVueEntryIds.size).toBe(0)
  })

  it.each([
    {
      label: 'adds a variable',
      previousCss: '.external{color:red}',
      previousCssVars: [],
      currentCss: '.external{color:v-bind(color)}',
      currentCssVars: ['color'],
    },
    {
      label: 'removes a variable',
      previousCss: '.external{color:v-bind(color)}',
      previousCssVars: ['color'],
      currentCss: '.external{color:red}',
      currentCssVars: [],
    },
    {
      label: 'changes a variable expression',
      previousCss: '.external{color:v-bind(color)}',
      previousCssVars: ['color'],
      currentCss: '.external{color:v-bind(surfaceColor)}',
      currentCssVars: ['surfaceColor'],
    },
  ])('recompiles cached script and template when an external style $label', async ({
    previousCss,
    previousCssVars,
    currentCss,
    currentCssVars,
  }) => {
    const filename = '/project/src/components/card.vue'
    const source = '<template><view /></template><style src="./external.css"></style>'
    const dirtyVueEntryIds = new Set([filename])
    const previousStyleBlocks = [{
      attrs: { src: './external.css' },
      content: previousCss,
      lang: 'css',
      src: './external.css',
    }]
    const currentStyleBlocks = [{
      attrs: { src: './external.css' },
      content: currentCss,
      lang: 'css',
      src: './external.css',
    }]
    const options = createBaseOptions({
      code: source,
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {
                eventId: 'hmr-css-vars',
                dirtyReasonSummary: ['css-importer:1'],
              },
            },
          },
        },
      },
      compilationCache: new Map([
        [filename, {
          result: {
            template: '<view style="{{__wv_style_0}}" />',
            script: 'Component({ cached: true })',
            style: previousCss,
            meta: {
              cssVars: previousCssVars,
              styleBlocks: previousStyleBlocks,
            },
          },
          source,
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
          styleIndependentSignature: resolveVueSfcStyleIndependentSignatureMock(source, filename),
        }],
      ]),
      styleBlocksCache: new Map([
        [filename, previousStyleBlocks],
      ]),
      readAndParseSfc: vi.fn(async () => ({
        descriptor: {
          cssVars: currentCssVars,
          styles: currentStyleBlocks,
        },
      })),
    })
    compileVueFileMock.mockResolvedValueOnce({
      template: currentCssVars.length ? '<view style="{{__wv_style_0}}" />' : '<view />',
      script: 'Component({ refreshed: true })',
      style: currentCss,
      meta: {
        cssVars: currentCssVars,
        styleBlocks: currentStyleBlocks,
      },
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ refreshed: true })'),
    })

    expect(compileVueFileMock).toHaveBeenCalledTimes(1)
    expect(options.compilationCache.get(filename).result.script).toContain('refreshed: true')
    expect(options.compilationCache.get(filename).result.meta?.cssVars).toEqual(currentCssVars)
    expect(dirtyVueEntryIds.size).toBe(0)
  })

  it('keeps style refresh tokens for css importer updates with unchanged style signatures', async () => {
    const source = '<template><view /></template><style>@import "./external.css";</style>'
    const dirtyVueEntryIds = new Set(['/project/src/components/card.vue'])
    const styleBlocks = [{
      attrs: {},
      content: '@import "./external.css";',
      lang: 'css',
    }]
    const cachedResult = {
      template: '<view />',
      script: 'Component({ cached: true })',
      style: '@import "./external.css";',
      meta: {
        styleBlocks,
        cssVars: [],
      },
    }
    const options = createBaseOptions({
      code: source,
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {
                eventId: 'hmr-css-importer',
                dirtyReasonSummary: ['css-importer:1'],
              },
            },
          },
        },
      },
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: cachedResult,
          source,
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
          styleIndependentSignature: resolveVueSfcStyleIndependentSignatureMock(source, '/project/src/components/card.vue'),
        }],
      ]),
      styleBlocksCache: new Map([
        ['/project/src/components/card.vue', styleBlocks],
      ]),
      readAndParseSfc: vi.fn(async () => ({
        descriptor: {
          styles: styleBlocks,
          cssVars: [],
        },
      })),
    })

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ cached: true })'),
    })

    expect(compileVueFileMock).not.toHaveBeenCalled()
    expect(options.styleRefreshTokens.get('/project/src/components/card.vue')).toBe('hmr-css-importer')
    expect(dirtyVueEntryIds.size).toBe(0)
  })

  it('recompiles json-only dirty updates even when style-independent signature is unchanged', async () => {
    const previousSource = [
      '<script setup>',
      'definePageJson({ navigationBarTitleText: "before" })',
      '</script>',
      '<template><view /></template>',
    ].join('\n')
    const nextSource = previousSource.replace('before', 'after')
    const dirtyVueEntryIds = new Set(['/project/src/components/card.vue'])
    const options = createBaseOptions({
      code: nextSource,
      ctx: {
        ...createBaseOptions().ctx,
        runtimeState: {
          scan: {
            isDirty: false,
          },
          build: {
            hmr: {
              dirtyVueEntryIds,
              vueEntryHasTemplate: new Map(),
              vueEntrySfcSignatures: new Map(),
              vueEntryStyleBindings: new Map(),
              vueEntryTailwindContentSignatures: new Map(),
              vueEntryTailwindTemplateContentSignatures: new Map(),
              vueEntryTailwindScriptContentSignatures: new Map(),
              profile: {
                dirtyReasonSummary: ['entry-json-only:1'],
              },
            },
          },
        },
      },
      compilationCache: new Map([
        ['/project/src/components/card.vue', {
          result: {
            template: '<view />',
            script: 'Component({ cached: true })',
            meta: {},
          },
          source: previousSource,
          isPage: false,
          autoRoutesSignature: undefined,
          refreshToken: 1,
          styleIndependentSignature: 'same-signature',
        }],
      ]),
    })
    resolveVueSfcStyleIndependentSignatureMock.mockReturnValue('same-signature')

    await expect(transformVueLikeFile(options)).resolves.toMatchObject({
      code: expect.stringContaining('Component({ refreshed: true })'),
    })

    expect(compileVueFileMock).toHaveBeenCalledTimes(1)
    expect(dirtyVueEntryIds.size).toBe(0)
  })
})
