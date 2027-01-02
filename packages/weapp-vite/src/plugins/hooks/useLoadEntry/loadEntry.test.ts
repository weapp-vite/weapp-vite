import type { PluginContext } from 'rolldown'
import type { Mock } from 'vitest'
import type { CompilerContext } from '../../../context'
import { realpathSync } from 'node:fs'
import path from 'pathe'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { resolveVueSfcHmrSignatures } from 'wevu/compiler'
import logger from '../../../logger'
import { createModuleGraphService } from '../../../moduleGraph/service'
import { replaceEntryStyleImports } from '../../../runtime/cssSidecarOwnership'
import { createRuntimeState } from '../../../runtime/runtimeState'
import { createWxmlServicePlugin } from '../../../runtime/wxmlPlugin'
import { extractConfigFromVue } from '../../../utils/file/vueConfig'
import { toPosixPath } from '../../../utils/path'
import { clearFileCaches, invalidateFileCache } from '../../utils/cache'
import { SLOT_HOST_SCRIPTLESS_COMPONENT_STUB } from '../../utils/scriptlessComponent'
import { withCompilerSourceSnapshot } from '../../utils/sourceSnapshot'
import { createAutoImportAugmenter } from './autoImport'
import { createExtendedLibManager } from './extendedLib'
import { createEntryLoader } from './loadEntry'

type MockedFinder = (filepath: string) => Promise<{ path?: string, predictions: string[] }>
const normalizeWatchCall = (value: string) => toPosixPath(value)

const {
  magicStringPrependMock,
  magicStringUpdateMock,
  magicStringToStringMock,
  MagicStringMock,
  compilerClearFileCachesMock,
  compilerInvalidateFileCacheMock,
  existsMock,
  readFileMock,
  statMock,
  mockFindJsonEntry,
  mockFindTemplateEntry,
  mockFindVueEntry,
  mockFindJsEntry,
  mockExtractConfigFromVue,
  mockResolvePageLayoutPlan,
  mockApplyPageLayoutPlanToNativePage,
  mockInjectNativePageLayoutRuntime,
  mockCollectNativeLayoutAssets,
  mockCompileVueFile,
} = vi.hoisted(() => {
  const innerMagicStringPrepend = vi.fn()
  const innerMagicStringUpdate = vi.fn()
  const innerMagicStringToString = vi.fn().mockReturnValue('transformed')
  const innerMagicString = vi.fn(function MagicStringMockImpl(this: Record<string, any>) {
    this.prepend = innerMagicStringPrepend
    this.update = innerMagicStringUpdate
    this.toString = innerMagicStringToString
  })

  const innerCompilerClearFileCachesMock = vi.fn()
  const innerCompilerInvalidateFileCacheMock = vi.fn()
  const innerExistsMock = vi.fn()
  const innerReadFileMock = vi.fn()
  const innerStatMock = vi.fn()

  const innerFindJsonEntry = vi.fn<MockedFinder>(async (_filepath: string) => {
    return {
      path: undefined,
      predictions: [] as string[],
    }
  }) as unknown as Mock<MockedFinder>

  const innerFindTemplateEntry = vi.fn<MockedFinder>(async (_filepath: string) => {
    return {
      path: undefined,
      predictions: [] as string[],
    }
  }) as unknown as Mock<MockedFinder>

  const innerFindVueEntry = vi.fn(async () => undefined) as unknown as Mock<(filepath: string) => Promise<string | undefined>>
  const innerFindJsEntry = vi.fn(async () => ({ path: undefined, predictions: [] as string[] })) as unknown as Mock<(filepath: string) => Promise<{ path?: string, predictions: string[] }>>
  const innerExtractConfigFromVue = vi.fn(async () => undefined) as unknown as Mock<(
    vueFilePath: string,
    options?: {
      readSource?: () => Promise<string | undefined>
      source?: string
    },
  ) => Promise<Record<string, any> | undefined>>
  const innerResolvePageLayoutPlan = vi.fn(async () => undefined)
  const innerApplyPageLayoutPlanToNativePage = vi.fn((result: any) => result)
  const innerInjectNativePageLayoutRuntime = vi.fn((script: string | undefined, _filename: string) => script)
  const innerCollectNativeLayoutAssets = vi.fn(async () => ({
    json: undefined,
    template: undefined,
    style: undefined,
    script: undefined,
  }))
  const innerCompileVueFile = vi.fn(async () => ({
    script: undefined,
  }))

  return {
    magicStringPrependMock: innerMagicStringPrepend,
    magicStringUpdateMock: innerMagicStringUpdate,
    magicStringToStringMock: innerMagicStringToString,
    MagicStringMock: innerMagicString,
    compilerClearFileCachesMock: innerCompilerClearFileCachesMock,
    compilerInvalidateFileCacheMock: innerCompilerInvalidateFileCacheMock,
    existsMock: innerExistsMock,
    readFileMock: innerReadFileMock,
    statMock: innerStatMock,
    mockFindJsonEntry: innerFindJsonEntry,
    mockFindTemplateEntry: innerFindTemplateEntry,
    mockFindVueEntry: innerFindVueEntry,
    mockFindJsEntry: innerFindJsEntry,
    mockExtractConfigFromVue: innerExtractConfigFromVue,
    mockResolvePageLayoutPlan: innerResolvePageLayoutPlan,
    mockApplyPageLayoutPlanToNativePage: innerApplyPageLayoutPlanToNativePage,
    mockInjectNativePageLayoutRuntime: innerInjectNativePageLayoutRuntime,
    mockCollectNativeLayoutAssets: innerCollectNativeLayoutAssets,
    mockCompileVueFile: innerCompileVueFile,
  }
})

vi.mock('magic-string', () => {
  return {
    __esModule: true,
    default: MagicStringMock,
  }
})

vi.mock('@weapp-core/shared/fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@weapp-core/shared/fs')>()
  return {
    ...actual,
    fs: {
      ...actual.fs,
      exists: existsMock,
      pathExists: existsMock,
      readFile: readFileMock,
      stat: statMock,
    },
  }
})

vi.mock('node:fs/promises', () => {
  return {
    __esModule: true,
    default: {
      readFile: readFileMock,
      stat: statMock,
    },
    readFile: readFileMock,
    stat: statMock,
  }
})

vi.mock('../../../logger', () => {
  return {
    __esModule: true,
    default: {
      warn: vi.fn(),
      info: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
    },
  }
})

vi.mock('../../../utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../utils')>()
  const changeFileExtension = (filePath: string, extension: string) => {
    if (typeof filePath !== 'string') {
      throw new TypeError('filePath 必须是字符串')
    }
    if (filePath === '') {
      return ''
    }
    const normalizedExt = extension.startsWith('.') ? extension : `.${extension}`
    const basename = path.basename(filePath, path.extname(filePath))
    return path.join(path.dirname(filePath), `${basename}${normalizedExt}`)
  }

  return {
    __esModule: true,
    ...actual,
    changeFileExtension,
    findJsonEntry: mockFindJsonEntry,
    findTemplateEntry: mockFindTemplateEntry,
    findVueEntry: mockFindVueEntry,
    findJsEntry: mockFindJsEntry,
    extractConfigFromVue: mockExtractConfigFromVue,
  }
})

vi.mock('../../vue/transform/pageLayout', () => {
  return {
    __esModule: true,
    resolvePageLayoutPlan: mockResolvePageLayoutPlan,
    applyPageLayoutPlanToNativePage: mockApplyPageLayoutPlanToNativePage,
    injectNativePageLayoutRuntime: mockInjectNativePageLayoutRuntime,
    collectNativeLayoutAssets: mockCollectNativeLayoutAssets,
  }
})

vi.mock('wevu/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('wevu/compiler')>()
  const { parse } = await import('vue/compiler-sfc')
  return {
    __esModule: true,
    ...actual,
    clearFileCaches: compilerClearFileCachesMock,
    compileVueFile: mockCompileVueFile,
    getSfcCheckMtime: vi.fn(() => false),
    invalidateFileCache: compilerInvalidateFileCacheMock,
    pathExists: existsMock,
    readAndParseSfc: vi.fn(async (filename: string, options?: { source?: string }) => {
      const source = options?.source ?? await readFileMock(filename, 'utf-8')
      const parsed = parse(source, { filename })
      return {
        descriptor: parsed.descriptor,
        errors: parsed.errors,
      }
    }),
    readFile: readFileMock,
  }
})

function createPluginContext(): PluginContext {
  return {
    addWatchFile: vi.fn(),
    async resolve(id: string) {
      return {
        id,
      }
    },
    emitFile: vi.fn(),
  } as unknown as PluginContext
}

interface CreateLoaderOptions {
  plugin?: {
    absoluteRoot: string
    pluginJsonPath: string
  }
  autoImportService?: any
  autoRoutesService?: any
  buildTarget?: 'app' | 'plugin'
  isDev?: boolean
  pluginOnly?: boolean
  normalizeEntry?: (entry: string, jsonPath: string) => string
  withWxmlService?: boolean
  weappViteConfig?: Record<string, any>
}

function createLoader(options?: CreateLoaderOptions) {
  const jsonCache = new Map<string, any>()
  const jsonService = {
    read: vi.fn(),
    cache: {
      get: vi.fn((filepath: string) => jsonCache.get(filepath)),
      set: vi.fn((filepath: string, value: any) => jsonCache.set(filepath, value)),
    },
  }
  const configService: any = {
    relativeCwd: vi.fn((id: string) => id),
    absoluteSrcRoot: '/project/src',
    options: { cwd: '/project' },
    weappViteConfig: options?.weappViteConfig ?? {},
    isDev: options?.isDev,
    pluginOnly: options?.pluginOnly === true,
    relativeAbsoluteSrcRoot: vi.fn((id: string) => id.replace('/project/src/', '')),
    relativeOutputPath: vi.fn((id: string) => id.replace('/project/src/', '')),
    absolutePluginRoot: options?.plugin?.absoluteRoot,
  }

  const entriesMap = new Map<string, any>()
  const loadedEntrySet = new Set<string>()
  const dirtyEntrySet = new Set<string>()
  const resolvedEntryMap = new Map<string, any>()
  const replaceLayoutDependencies = vi.fn()
  const replaceEntryDependencies = vi.fn()

  const emitEntriesChunks = vi.fn((_resolvedIds: any[]) => {
    return _resolvedIds.map(async () => {})
  })

  const registerJsonAsset = vi.fn()
  const scanTemplateEntry = vi.fn()
  const applyAutoImports = vi.fn<ReturnType<typeof createAutoImportAugmenter>>(() => [])
  const normalizeEntry = vi.fn(options?.normalizeEntry ?? ((entry: string) => entry))
  const runtimeState = createRuntimeState()
  const scanService: { pluginJsonPath?: string, pluginJson?: any } | undefined = options?.plugin
    ? {
        pluginJsonPath: options.plugin.pluginJsonPath,
      }
    : undefined
  const extendedLibManager = createExtendedLibManager()

  if (options?.plugin) {
    configService.relativeAbsoluteSrcRoot = vi.fn((id: string) => {
      if (id.startsWith(`${options.plugin!.absoluteRoot}/`)) {
        if (options.pluginOnly) {
          return id.replace(`${options.plugin!.absoluteRoot}/`, '')
        }
        return id.replace('/project/', '')
      }
      return id.replace('/project/src/', '')
    })
    configService.relativeOutputPath = vi.fn((id: string) => configService.relativeAbsoluteSrcRoot(id))
  }

  const compilerCtx = {
    autoImportService: options?.autoImportService,
    autoRoutesService: options?.autoRoutesService,
    jsonService,
    jsonCache,
    configService,
    scanService,
    runtimeState,
    moduleGraphService: {
      replaceEntryDependencies,
    },
  } as any

  if (options?.withWxmlService) {
    createWxmlServicePlugin(compilerCtx)
  }

  const loader = createEntryLoader({
    ctx: compilerCtx,
    entriesMap,
    loadedEntrySet,
    dirtyEntrySet,
    resolvedEntryMap,
    replaceLayoutDependencies,
    normalizeEntry,
    registerJsonAsset,
    scanTemplateEntry,
    emitEntriesChunks,
    applyAutoImports,
    extendedLibManager,
    buildTarget: options?.buildTarget,
  })

  return {
    compilerCtx,
    loader,
    jsonService,
    jsonCache,
    configService,
    entriesMap,
    loadedEntrySet,
    resolvedEntryMap,
    replaceLayoutDependencies,
    replaceEntryDependencies,
    emitEntriesChunks,
    registerJsonAsset,
    scanTemplateEntry,
    applyAutoImports,
    normalizeEntry,
    scanService,
    extendedLibManager,
    runtimeState,
    wxmlService: compilerCtx.wxmlService,
    dirtyEntrySet,
  }
}

describe('createEntryLoader', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    if (typeof clearFileCaches === 'function') {
      clearFileCaches()
    }
    magicStringToStringMock.mockReturnValue('transformed')
    existsMock.mockResolvedValue(false)
    readFileMock.mockResolvedValue('console.log("noop")')
    mockFindJsonEntry.mockResolvedValue({
      path: undefined,
      predictions: [],
    })
    mockFindTemplateEntry.mockResolvedValue({
      path: undefined,
      predictions: [],
    })
    mockFindVueEntry.mockResolvedValue(undefined)
    mockFindJsEntry.mockResolvedValue({ path: undefined, predictions: [] })
    mockExtractConfigFromVue.mockResolvedValue(undefined)
    mockResolvePageLayoutPlan.mockResolvedValue(undefined)
    mockApplyPageLayoutPlanToNativePage.mockImplementation((result: any) => result)
    mockInjectNativePageLayoutRuntime.mockImplementation((script: string | undefined) => script)
    mockCollectNativeLayoutAssets.mockResolvedValue({
      json: undefined,
      template: undefined,
      style: undefined,
      script: undefined,
    })
    mockCompileVueFile.mockResolvedValue({
      script: undefined,
    })
  })

  it('skips MagicString when no style imports exist', async () => {
    const { loader } = createLoader()
    const pluginCtx = createPluginContext()

    const result = await loader.call(pluginCtx, '/project/src/app.js', 'app')

    expect(result.code).toBe('console.log("noop")')
    expect(MagicStringMock).not.toHaveBeenCalled()
    expect(readFileMock).toHaveBeenCalledWith('/project/src/app.js', { checkMtime: undefined })
  })

  it.each(['<template><view><slot /></view></template>', '<script>App({})</script>'])('registers an app template dependency before the logical entry is loaded: %s', async (source) => {
    const app = '/project/src/app.vue'
    mockFindVueEntry.mockResolvedValue(app)
    mockExtractConfigFromVue.mockResolvedValue({ pages: [] })
    readFileMock.mockResolvedValue(source)
    const { loader, replaceEntryDependencies } = createLoader({ isDev: true })
    await loader.call(createPluginContext(), app, 'app')
    expect(replaceEntryDependencies).toHaveBeenCalledWith(app, 'template', [app])
  })

  it('registers normalized app json from app entry', async () => {
    const { loader, registerJsonAsset } = createLoader()
    const pluginCtx = createPluginContext()

    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
      subpackages: [{ root: 'pages/goods', pages: ['details/index'] }],
    })

    await loader.call(pluginCtx, '/project/src/app.vue', 'app')

    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: '/project/src/app.vue',
      type: 'app',
      json: {
        pages: ['pages/home/home'],
        subPackages: [{ root: 'pages/goods', pages: ['details/index'] }],
      },
    })
  })

  it('uses paired Vue config for a native script without transferring template or JSON ownership', async () => {
    const native = path.resolve('src/pages/paired/index.ts')
    const paired = path.resolve('src/pages/paired/index.vue')
    const template = path.resolve('src/pages/paired/index.wxml')
    const sourceConfig = { component: false, navigationBarTitleText: 'paired native' }
    const source = `<template><view>unused Vue template</view></template><json>${JSON.stringify(sourceConfig)}</json>`
    mockFindVueEntry.mockResolvedValue(paired)
    mockFindTemplateEntry.mockResolvedValue({ path: template, predictions: [] })
    readFileMock.mockImplementation(async (id: string) => id === paired ? source : id === template ? '<view>native template</view>' : 'Page({})')
    statMock.mockResolvedValueOnce({ mtimeMs: 1 })
    mockExtractConfigFromVue.mockImplementation(extractConfigFromVue)
    const { loader, registerJsonAsset, scanTemplateEntry, replaceEntryDependencies } = createLoader({ isDev: true })

    await loader.call(createPluginContext(), native, 'page')

    expect(registerJsonAsset).toHaveBeenCalledWith({ jsonPath: path.resolve('src/pages/paired/index.json'), type: 'page', json: sourceConfig })
    expect(scanTemplateEntry).toHaveBeenCalledWith(template)
    expect(replaceEntryDependencies).not.toHaveBeenCalledWith(native, 'template', expect.arrayContaining([paired]))
    expect(mockCompileVueFile).not.toHaveBeenCalled()
  })

  it.each(['jsx', 'tsx'])('discovers a %s page without attaching its source watch to the app loader', async (extension) => {
    const { loader, emitEntriesChunks } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const sourceId = `/project/src/pages/index.${extension}`
    existsMock.mockImplementation(async (id: string) => id === sourceId)
    mockExtractConfigFromVue.mockResolvedValue({ pages: [`pages/index.${extension}`] })

    await loader.call(pluginCtx, '/project/src/app.vue', 'app')

    expect(emitEntriesChunks).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: sourceId })]))
    expect(pluginCtx.addWatchFile).not.toHaveBeenCalledWith(sourceId)
  })

  it('emits route-rule preload configuration in the final app json asset', async () => {
    const { loader, jsonService, registerJsonAsset, configService } = createLoader({
      weappViteConfig: {
        routeRules: {
          'pages/home/**': {
            preload: {
              packages: ['packages/order'],
              network: 'wifi',
            },
          },
        },
      },
    })
    const pluginCtx = createPluginContext()

    configService.platform = 'weapp'
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.ts') {
        return { path: '/project/src/app.json', predictions: [] }
      }
      return { path: undefined, predictions: [] }
    })
    jsonService.read.mockResolvedValue({
      pages: ['pages/home/index'],
      subPackages: [{ root: 'packages/order', pages: ['index'] }],
    })

    await loader.call(pluginCtx, '/project/src/app.ts', 'app')

    const appAssets = registerJsonAsset.mock.calls
      .map(([entry]) => entry)
      .filter(entry => entry.type === 'app')
    expect(appAssets).toHaveLength(1)
    const appAsset = appAssets[0]
    expect(appAsset?.json).toMatchObject({
      preloadRule: {
        'pages/home/index': {
          packages: ['packages/order'],
          network: 'wifi',
        },
      },
    })
  })

  it('applies build scope to the final app json asset', async () => {
    const { loader, jsonService, registerJsonAsset } = createLoader({
      weappViteConfig: {
        buildScope: {
          include: ['packages/order'],
        },
      },
    })
    const pluginCtx = createPluginContext()

    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.ts') {
        return { path: '/project/src/app.json', predictions: [] }
      }
      return { path: undefined, predictions: [] }
    })
    jsonService.read.mockResolvedValue({
      pages: ['pages/home/index', 'pages/profile/index'],
      subPackages: [
        { root: 'packages/order', pages: ['index'] },
        { root: 'packages/user', pages: ['index'] },
      ],
      preloadRule: {
        'pages/home/index': {
          packages: ['packages/order', 'packages/user'],
        },
      },
      tabBar: {
        color: '#000000',
        selectedColor: '#ffffff',
        backgroundColor: '#ffffff',
        list: [
          { pagePath: 'pages/home/index', text: 'home' },
          { pagePath: 'pages/profile/index', text: 'profile' },
          { pagePath: 'pages/missing/index', text: 'missing' },
        ],
      },
    })

    await loader.call(pluginCtx, '/project/src/app.ts', 'app')

    const appAsset = registerJsonAsset.mock.calls
      .map(([entry]) => entry)
      .find(entry => entry.type === 'app')
    expect(appAsset?.json).toMatchObject({
      pages: ['pages/home/index', 'pages/profile/index'],
      subPackages: [
        { root: 'packages/order', pages: ['index'] },
      ],
      preloadRule: {
        'pages/home/index': {
          packages: ['packages/order'],
        },
      },
      tabBar: {
        list: [
          { pagePath: 'pages/home/index', text: 'home' },
          { pagePath: 'pages/profile/index', text: 'profile' },
        ],
      },
    })
  })

  it('registers app side json files without app config normalization', async () => {
    const { loader, jsonService, registerJsonAsset } = createLoader()
    const pluginCtx = createPluginContext()

    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
      sitemapLocation: 'sitemap.json',
      themeLocation: 'theme.json',
    })
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/sitemap.json') {
        return {
          path: '/project/src/sitemap.json',
          predictions: [],
        }
      }
      if (filepath === '/project/src/theme.json') {
        return {
          path: '/project/src/theme.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/sitemap.json') {
        return { rules: [{ action: 'allow', page: '*' }] }
      }
      if (filepath === '/project/src/theme.json') {
        return { light: {}, dark: {} }
      }
      return {}
    })

    await loader.call(pluginCtx, '/project/src/app.vue', 'app')

    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: '/project/src/sitemap.json',
      type: 'page',
      json: {
        rules: [{ action: 'allow', page: '*' }],
      },
    })
    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: '/project/src/theme.json',
      type: 'page',
      json: {
        light: {},
        dark: {},
      },
    })
  })

  it.each([true, false])('publishes current App dependencies and replaces stale paths (present=%s)', async (present) => {
    const appEntry = {
      type: 'app',
      path: '/project/src/app.vue',
      jsonPath: '/project/src/app.vue',
      json: { pages: [] },
      ...(present ? { sitemapJsonPath: '/project/src/new-sitemap.json', themeJsonPath: '/project/src/new-theme.json' } : {}),
    }
    const { loader, entriesMap } = createLoader()
    entriesMap.set('app', {
      ...appEntry,
      sitemapJsonPath: '/project/src/old-sitemap.json',
      themeJsonPath: '/project/src/old-theme.json',
    })
    mockExtractConfigFromVue.mockResolvedValue({ pages: [], sitemapLocation: 'new-sitemap.json', themeLocation: 'new-theme.json' })
    mockFindJsonEntry.mockImplementation(async (filepath: string) => ({
      path: present && (filepath.endsWith('new-sitemap.json') || filepath.endsWith('new-theme.json')) ? filepath : undefined,
      predictions: [],
    }))
    await loader.call(createPluginContext(), appEntry.path, 'app')
    expect(entriesMap.get('app')?.sitemapJsonPath).toBe(appEntry.sitemapJsonPath)
    expect(entriesMap.get('app')?.themeJsonPath).toBe(appEntry.themeJsonPath)
  })

  it.each(['entry-direct:1', 'json-sidecar:1'])('removes generated component bindings while retaining explicit bindings after %s', async (dirtyReason) => {
    const { loader, jsonService, jsonCache, registerJsonAsset, runtimeState, applyAutoImports } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const pageScript = path.resolve('src/pages/auto-import-contract/index.ts')
    const jsonPath = path.join(path.dirname(pageScript), 'index.json')
    const sourceJson = { usingComponents: { 'manual-card': '/components/manual-card/index' } }
    const tags = { 'probe-card': true, 'manual-card': true }
    let componentsAvailable = true
    // 这里的受控替身只提供自动导入增强器实际读取的接口。
    const autoImportService = {
      getVersion: () => componentsAvailable ? 1 : 2,
      resolve: (name: string) => componentsAvailable
        ? { value: { name, from: `/components/auto-${name}/index` } }
        : undefined,
    } as CompilerContext['autoImportService']
    const wxmlService = { getAggregatedComponents: () => tags } as CompilerContext['wxmlService']
    applyAutoImports.mockImplementation(createAutoImportAugmenter(autoImportService, wxmlService))
    mockFindJsonEntry.mockResolvedValue({ path: jsonPath, predictions: [jsonPath] })
    jsonService.read.mockResolvedValue(sourceJson)
    jsonCache.set(jsonPath, sourceJson)

    await loader.call(pluginCtx, pageScript, 'page')
    expect(registerJsonAsset.mock.lastCall?.[0].json.usingComponents).toEqual({
      'manual-card': '/components/manual-card/index',
      'probe-card': '/components/auto-probe-card/index',
    })

    componentsAvailable = false
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: [dirtyReason],
    }
    await loader.call(pluginCtx, pageScript, 'page')
    expect(registerJsonAsset.mock.lastCall?.[0].json.usingComponents).toEqual({
      'manual-card': '/components/manual-card/index',
    })

    componentsAvailable = true
    await loader.call(pluginCtx, pageScript, 'page')
    expect(registerJsonAsset.mock.lastCall?.[0].json.usingComponents).toEqual({
      'manual-card': '/components/manual-card/index',
      'probe-card': '/components/auto-probe-card/index',
    })
  })

  it('reuses entry json cached by loadEntry when json service cache misses during direct script hmr', async () => {
    const { loader, jsonService, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const jsonPath = '/project/src/pages/home/index.json'
    const freshJson = { usingComponents: { card: '../../components/card/index' } }

    mockFindJsonEntry.mockResolvedValue({
      path: jsonPath,
      predictions: [jsonPath],
    })
    jsonService.read.mockResolvedValue(freshJson)

    await loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    expect(jsonService.read).toHaveBeenCalledTimes(1)
    jsonService.read.mockClear()
    registerJsonAsset.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    expect(jsonService.read).not.toHaveBeenCalled()
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath,
      json: freshJson,
    }))
  })

  it('reads entry json again for json sidecar hmr', async () => {
    const { loader, jsonService, jsonCache, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const jsonPath = '/project/src/pages/home/index.json'
    const cachedJson = { usingComponents: { old: '../../components/old/index' } }
    const freshJson = { usingComponents: { card: '../../components/card/index' } }

    mockFindJsonEntry.mockResolvedValue({
      path: jsonPath,
      predictions: [jsonPath],
    })
    jsonCache.set(jsonPath, cachedJson)
    jsonService.read.mockResolvedValue(freshJson)
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['json-sidecar:1'],
    }

    await loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    expect(jsonService.cache.get).not.toHaveBeenCalled()
    expect(jsonService.read).toHaveBeenCalledWith(jsonPath)
    expect(pluginCtx.addWatchFile).not.toHaveBeenCalledWith(jsonPath)
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath,
      json: freshJson,
    }))
  })

  it('reuses cached json and vue sidecar resolution during direct script hmr', async () => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.ts'
    const jsonPath = '/project/src/pages/home/index.json'

    mockFindJsonEntry.mockResolvedValue({
      path: jsonPath,
      predictions: [jsonPath],
    })

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockFindJsonEntry).toHaveBeenCalledTimes(1)
    expect(mockFindVueEntry).toHaveBeenCalledTimes(1)
    mockFindJsonEntry.mockClear()
    mockFindVueEntry.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockFindJsonEntry).not.toHaveBeenCalled()
    expect(mockFindVueEntry).not.toHaveBeenCalled()
  })

  it.each([undefined, { component: true }])('uses one physical Vue source version for HMR signatures and emitted code with config %j', async (config) => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const entryPath = '/project/src/pages/home/index.vue'
    const source = '<script setup>const count = 1</script><template><view>A {{ count }}</view></template>'
    const newerSource = source.replace('count = 1', 'count = 2')
    readFileMock.mockResolvedValue(newerSource).mockResolvedValueOnce(source)
    mockExtractConfigFromVue.mockResolvedValue(config)

    const result = await loader.call(createPluginContext(), entryPath, 'page')

    expect(result?.code).toBe(source)
    expect(runtimeState.build.hmr.vueEntrySfcSignatures.get(entryPath)).toEqual(resolveVueSfcHmrSignatures(source, entryPath).blockSignatures)
    expect(readFileMock.mock.calls.filter(([file]) => file === entryPath)).toHaveLength(1)
  })

  it.each([false, true])('shares one no-JSON component input across config, template, signatures and code while editing/restoring (dev=%s)', async (isDev) => {
    const { compilerCtx, loader, runtimeState, wxmlService } = createLoader({ isDev, withWxmlService: true })
    const entryPath = path.resolve('src/components/vendor/index.vue')
    const pluginCtx = createPluginContext()
    const sourceFor = (tag: string) => `<script setup>const count = 1</script><template><${tag} /></template>`
    const unexpected = sourceFor('unexpected-newer-card')
    mockExtractConfigFromVue.mockImplementation(extractConfigFromVue)

    for (const tag of ['original-card', 'changed-card', 'original-card']) {
      const source = sourceFor(tag)
      readFileMock.mockClear()
      readFileMock.mockResolvedValue(unexpected).mockResolvedValueOnce(source)

      const result = await loader.call(pluginCtx, entryPath, 'component')

      expect(mockExtractConfigFromVue).toHaveBeenLastCalledWith(entryPath, expect.objectContaining({ source, compilerContext: compilerCtx }))
      expect(Object.keys(wxmlService.getAggregatedAutoImportComponents(entryPath) ?? {})).toEqual([tag])
      expect(result.code).toBe(source)
      if (isDev) {
        expect(runtimeState.build.hmr.vueEntrySfcSignatures.get(entryPath)).toEqual(resolveVueSfcHmrSignatures(source, entryPath).blockSignatures)
      }
      expect(readFileMock.mock.calls.filter(([file]) => file === entryPath)).toHaveLength(1)
      runtimeState.build.hmr.profile = { event: 'update', dirtyReasonSummary: ['entry-direct:1'] }
    }
  })

  it('keeps Vue JSON config while reading the current direct-script HMR input', async () => {
    const { compilerCtx, loader, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.vue'
    const config = { navigationBarTitleText: 'Home' }
    const source = [
      '<json>{"navigationBarTitleText":"Home"}</json>',
      '<script setup>const count = 1</script>',
      '<template><view>{{ count }}</view></template>',
    ].join('\n')

    readFileMock.mockResolvedValue(source)
    mockExtractConfigFromVue.mockResolvedValue(config)

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledTimes(1)
    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({ source, compilerContext: compilerCtx }))
    mockExtractConfigFromVue.mockClear()
    registerJsonAsset.mockClear()
    readFileMock.mockResolvedValue(source.replace('count = 1', 'count = 2'))
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({
      source: source.replace('count = 1', 'count = 2'),
      compilerContext: compilerCtx,
    }))
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath: '/project/src/pages/home/index.json',
      json: config,
    }))
  })

  it.each(['json', 'macro'].flatMap(configKind =>
    ['entry-direct:1', 'wxml-importer-import:1'].map(dirtyReason => ({ configKind, dirtyReason })),
  ))('isolates cached Vue source config from generated bindings ($configKind, $dirtyReason)', async ({ configKind, dirtyReason }) => {
    const { compilerCtx, loader, registerJsonAsset, runtimeState, applyAutoImports } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = path.resolve('src/pages/auto-import-vue/index.vue')
    const sourceConfig = {
      component: false,
      usingComponents: { 'manual-card': '/components/manual-card/index' },
    }
    const source = [
      '<template><import src="../../shared/card.wxml"/><template is="card"/></template>',
      configKind === 'json'
        ? `<json>${JSON.stringify(sourceConfig)}</json>`
        : `<script setup>definePageJson(${JSON.stringify(sourceConfig)})</script>`,
    ].join('\n')
    let componentsAvailable = true
    const tags = { 'probe-card': true, 'manual-card': true }
    const autoImportService = {
      getVersion: () => componentsAvailable ? 1 : 2,
      resolve: (name: string) => componentsAvailable
        ? { value: { name, from: `/components/auto-${name}/index` } }
        : undefined,
    } as CompilerContext['autoImportService']
    const wxmlService = { getAggregatedComponents: () => tags } as CompilerContext['wxmlService']
    applyAutoImports.mockImplementation(createAutoImportAugmenter(autoImportService, wxmlService))
    const previousStatImplementation = statMock.getMockImplementation()
    onTestFinished(() => {
      if (previousStatImplementation) {
        statMock.mockImplementation(previousStatImplementation)
      }
      else {
        statMock.mockReset()
      }
    })
    if (configKind === 'macro') {
      const { default: ActualMagicString } = await vi.importActual<typeof import('magic-string')>('magic-string')
      const previousMagicStringImplementation = MagicStringMock.getMockImplementation()
      // vi.fn 用作构造器时必须提供可构造函数。
      // eslint-disable-next-line prefer-arrow-callback
      MagicStringMock.mockImplementation(function (...args: unknown[]) {
        return Reflect.construct(ActualMagicString, args)
      })
      onTestFinished(() => {
        if (previousMagicStringImplementation) {
          MagicStringMock.mockImplementation(previousMagicStringImplementation)
        }
      })
    }
    // 保持 SFC 与依赖时间戳不变，使用真实配置提取器覆盖其缓存命中路径。
    statMock.mockResolvedValue({ mtimeMs: 1 })
    readFileMock.mockResolvedValue(source)
    mockExtractConfigFromVue.mockImplementation(extractConfigFromVue)

    await loader.call(pluginCtx, entryPath, 'page')

    expect(registerJsonAsset.mock.lastCall?.[0].json.usingComponents).toEqual({
      'manual-card': '/components/manual-card/index',
      'probe-card': '/components/auto-probe-card/index',
    })
    expect.soft(await extractConfigFromVue(entryPath, { source, compilerContext: compilerCtx })).toEqual(sourceConfig)

    componentsAvailable = false
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: [dirtyReason],
    }
    await loader.call(pluginCtx, entryPath, 'page')

    expect.soft(mockExtractConfigFromVue).toHaveBeenCalledTimes(2)
    expect.soft(registerJsonAsset.mock.lastCall?.[0].json).toEqual(sourceConfig)
    expect.soft(await extractConfigFromVue(entryPath, { source, compilerContext: compilerCtx })).toEqual(sourceConfig)
  })

  it('keeps Vue JSON config while direct HMR also updates Tailwind content', async () => {
    const { loader, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.vue'
    const config = { navigationBarTitleText: 'Home' }
    const source = [
      '<json>{"navigationBarTitleText":"Home"}</json>',
      '<script setup>const count = 1</script>',
      '<template><view class="p-2">{{ count }}</view></template>',
    ].join('\n')

    readFileMock.mockResolvedValue(source)
    mockExtractConfigFromVue.mockResolvedValue(config)

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledTimes(1)
    mockExtractConfigFromVue.mockClear()
    registerJsonAsset.mockClear()
    readFileMock.mockResolvedValue(source.replace('p-2', 'p-4').replace('count = 1', 'count = 2'))
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1', 'tailwind-content:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({
      source: source.replace('p-2', 'p-4').replace('count = 1', 'count = 2'),
    }))
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath: '/project/src/pages/home/index.json',
      json: config,
    }))
  })

  it('keeps empty Vue config while reading the current direct-script HMR input', async () => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.vue'
    const source = [
      '<script setup>const count = 1</script>',
      '<template><view>{{ count }}</view></template>',
    ].join('\n')

    readFileMock.mockResolvedValue(source)
    mockExtractConfigFromVue.mockResolvedValue(undefined)

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledTimes(1)
    mockExtractConfigFromVue.mockClear()
    readFileMock.mockResolvedValue(source.replace('count = 1', 'count = 2'))
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({
      source: source.replace('count = 1', 'count = 2'),
    }))
  })

  it('extracts vue json block config again when the json block changes during hmr', async () => {
    const { compilerCtx, loader, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.vue'
    const firstSource = '<json>{"navigationBarTitleText":"Home"}</json><script setup>const count = 1</script>'
    const nextSource = '<json>{"navigationBarTitleText":"Next"}</json><script setup>const count = 2</script>'
    const firstConfig = { navigationBarTitleText: 'Home' }
    const nextConfig = { navigationBarTitleText: 'Next' }

    readFileMock.mockResolvedValue(firstSource)
    mockExtractConfigFromVue.mockResolvedValueOnce(firstConfig)

    await loader.call(pluginCtx, entryPath, 'page')

    mockExtractConfigFromVue.mockClear()
    registerJsonAsset.mockClear()
    readFileMock.mockResolvedValue(nextSource)
    mockExtractConfigFromVue.mockResolvedValueOnce(nextConfig)
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledTimes(1)
    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({ source: nextSource, compilerContext: compilerCtx }))
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath: '/project/src/pages/home/index.json',
      json: nextConfig,
    }))
  })

  it('does not reuse entry-level vue config cache for json macros', async () => {
    const { compilerCtx, loader, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.vue'
    const firstSource = '<script setup>definePageJson({ navigationBarTitleText: "Home" })</script>'
    const nextSource = '<script setup>definePageJson({ navigationBarTitleText: "Next" })</script>'
    const firstConfig = { navigationBarTitleText: 'Home' }
    const nextConfig = { navigationBarTitleText: 'Next' }

    readFileMock.mockResolvedValue(firstSource)
    mockExtractConfigFromVue.mockResolvedValueOnce(firstConfig)

    await loader.call(pluginCtx, entryPath, 'page')

    mockExtractConfigFromVue.mockClear()
    registerJsonAsset.mockClear()
    readFileMock.mockResolvedValue(nextSource)
    mockExtractConfigFromVue.mockResolvedValueOnce(nextConfig)
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledTimes(1)
    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({ source: nextSource, compilerContext: compilerCtx }))
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath: '/project/src/pages/home/index.json',
      json: nextConfig,
    }))
  })

  it('reevaluates a JSON macro when only the surrounding template changes', async () => {
    const { loader, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.vue'
    const source = `<script setup>definePageJson({ navigationBarTitleText: "Home" })</script><template><view>Home</view></template>`
    const nextSource = source.replace('<view>Home</view>', '<view class="next">Home</view>')
    const config = { navigationBarTitleText: 'Home' }

    readFileMock.mockResolvedValue(source)
    mockExtractConfigFromVue.mockResolvedValue(config)

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledTimes(1)
    mockExtractConfigFromVue.mockClear()
    registerJsonAsset.mockClear()
    readFileMock.mockResolvedValue(nextSource)
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({ source: nextSource }))
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath: '/project/src/pages/home/index.json',
      json: config,
    }))
  })

  it('re-extracts a json macro when an imported dependency invalidates the entry graph', async () => {
    const { compilerCtx, loader, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.vue'
    const source = '<script setup>definePageJson({ navigationBarTitleText: "Home" })</script>'
    const firstConfig = { navigationBarTitleText: 'Home' }
    const nextConfig = { navigationBarTitleText: 'Next' }

    readFileMock.mockResolvedValue(source)
    mockExtractConfigFromVue.mockResolvedValueOnce(firstConfig)

    await loader.call(pluginCtx, entryPath, 'page')

    mockExtractConfigFromVue.mockClear()
    registerJsonAsset.mockClear()
    mockExtractConfigFromVue.mockResolvedValueOnce(nextConfig)
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['importer-graph:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockExtractConfigFromVue).toHaveBeenCalledWith(entryPath, expect.objectContaining({ source, compilerContext: compilerCtx }))
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath: '/project/src/pages/home/index.json',
      json: nextConfig,
    }))
  })

  it('resolves json sidecar again for json sidecar hmr', async () => {
    const { loader, jsonService, registerJsonAsset, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.ts'
    const oldJsonPath = '/project/src/pages/home/index.json'
    const newJsonPath = '/project/src/pages/home/index.json.ts'
    const oldJson = { usingComponents: { old: '../../components/old/index' } }
    const newJson = { usingComponents: { card: '../../components/card/index' } }

    mockFindJsonEntry.mockResolvedValueOnce({
      path: oldJsonPath,
      predictions: [oldJsonPath],
    }).mockResolvedValueOnce({
      path: newJsonPath,
      predictions: [newJsonPath],
    })
    jsonService.read.mockResolvedValueOnce(oldJson).mockResolvedValueOnce(newJson)

    await loader.call(pluginCtx, entryPath, 'page')

    mockFindJsonEntry.mockClear()
    registerJsonAsset.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['json-sidecar:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockFindJsonEntry).toHaveBeenCalledTimes(1)
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      jsonPath: newJsonPath,
      json: newJson,
    }))
  })

  it('reuses cached template path during direct script hmr', async () => {
    const { loader, runtimeState, scanTemplateEntry } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const templatePath = '/project/src/pages/home/index.wxml'

    mockFindTemplateEntry.mockResolvedValue({
      path: templatePath,
      predictions: [templatePath],
    })

    await loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    expect(mockFindTemplateEntry).toHaveBeenCalledTimes(1)
    expect(scanTemplateEntry).toHaveBeenCalledWith(templatePath)
    mockFindTemplateEntry.mockClear()
    scanTemplateEntry.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    expect(mockFindTemplateEntry).not.toHaveBeenCalled()
    expect(scanTemplateEntry).not.toHaveBeenCalled()
  })

  it('rescans template path for template sidecar hmr', async () => {
    const { loader, runtimeState, scanTemplateEntry } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const templatePath = '/project/src/pages/home/index.wxml'

    mockFindTemplateEntry.mockResolvedValue({
      path: templatePath,
      predictions: [templatePath],
    })

    await loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    mockFindTemplateEntry.mockClear()
    scanTemplateEntry.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['sidecar-direct:1'],
    }

    await loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    expect(mockFindTemplateEntry).toHaveBeenCalledTimes(1)
    expect(scanTemplateEntry).toHaveBeenCalledWith(templatePath)
  })

  it('reuses cached style imports during direct script hmr', async () => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.ts'
    const stylePath = '/project/src/pages/home/index.wxss'

    existsMock.mockImplementation(async (filepath: string) => filepath === stylePath)
    readFileMock.mockImplementation(async (filepath: string) => {
      return filepath === stylePath ? '.home{}' : 'console.log("noop")'
    })

    await loader.call(pluginCtx, entryPath, 'page')

    expect(readFileMock).toHaveBeenCalledWith(stylePath, { checkMtime: true })
    magicStringPrependMock.mockClear()
    readFileMock.mockClear()
    existsMock.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(existsMock).not.toHaveBeenCalledWith(stylePath, expect.anything())
    expect(readFileMock).not.toHaveBeenCalledWith(stylePath, expect.anything())
    expect(magicStringPrependMock).toHaveBeenCalledWith(`import '${stylePath}';\n`)
  })

  it('reuses cached style imports when direct hmr also updates tailwind content', async () => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.ts'
    const stylePath = '/project/src/pages/home/index.wxss'

    existsMock.mockImplementation(async (filepath: string) => filepath === stylePath)
    readFileMock.mockImplementation(async (filepath: string) => {
      return filepath === stylePath ? '.home{}' : 'console.log("noop")'
    })

    await loader.call(pluginCtx, entryPath, 'page')

    magicStringPrependMock.mockClear()
    readFileMock.mockClear()
    existsMock.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1', 'tailwind-content:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(existsMock).not.toHaveBeenCalledWith(stylePath, expect.anything())
    expect(readFileMock).not.toHaveBeenCalledWith(stylePath, expect.anything())
    expect(magicStringPrependMock).toHaveBeenCalledWith(`import '${stylePath}';\n`)
  })

  it('reads cached style imports from the current owner scan instead of reviving a detached sidecar', async () => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entry = path.resolve('src/pages/cached-owner/index.ts')
    const style = path.resolve('src/pages/cached-owner/index.wxss')
    existsMock.mockImplementation(async (file: string) => file === style)
    readFileMock.mockImplementation(async (file: string) => file === style ? '.cached {}' : 'console.log("cached-owner")')
    await loader.call(pluginCtx, entry, 'page')
    replaceEntryStyleImports(runtimeState.css, entry, [])
    runtimeState.build.hmr.profile = { event: 'update', dirtyReasonSummary: ['entry-direct:1'] }
    existsMock.mockClear()
    magicStringPrependMock.mockClear()

    await loader.call(pluginCtx, entry, 'page')

    expect(existsMock).not.toHaveBeenCalledWith(style, expect.anything())
    expect(magicStringPrependMock).not.toHaveBeenCalled()
    expect(runtimeState.css.sidecarImports.has(style)).toBe(false)
  })

  it('replaces an owner style scan across repeated sidecar removal and restoration', async () => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entry = path.resolve('src/pages/style-cycle/index.vue')
    const style = path.resolve('src/pages/style-cycle/index.wxss')
    let present = true
    existsMock.mockImplementation(async (file: string) => present && file === style)
    readFileMock.mockImplementation(async (file: string) => file === style ? '.cycle {}' : '<script setup>const marker = "cycle"</script><template><view>{{ marker }}</view></template>')
    await loader.call(pluginCtx, entry, 'page')
    expect(runtimeState.css.sidecarImports.has(style)).toBe(true)
    for (const exists of [false, true, false, true]) {
      present = exists
      // provider 的内容失效原因不一定标成 sidecar；结构事件仍必须重扫存在性。
      runtimeState.build.hmr.profile = { event: exists ? 'create' : 'delete', dirtyReasonSummary: ['compiler-content:1'] }
      await loader.call(pluginCtx, entry, 'page')
      expect(runtimeState.css.sidecarImports.has(style)).toBe(exists)
      expect(runtimeState.css.sidecarImportsByOwner.get(entry)).toEqual(new Set(exists ? [style] : []))
    }
  })

  it('rescans style imports for style sidecar hmr', async () => {
    const { loader, runtimeState } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/home/index.ts'
    const stylePath = '/project/src/pages/home/index.wxss'

    existsMock.mockImplementation(async (filepath: string) => filepath === stylePath)
    readFileMock.mockImplementation(async (filepath: string) => {
      return filepath === stylePath ? '.home{}' : 'console.log("noop")'
    })

    await loader.call(pluginCtx, entryPath, 'page')

    existsMock.mockClear()
    readFileMock.mockClear()
    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['style-sidecar:1'],
    }

    await loader.call(pluginCtx, entryPath, 'page')

    expect(existsMock).toHaveBeenCalledWith(stylePath, expect.anything())
    expect(readFileMock).toHaveBeenCalledWith(stylePath, { checkMtime: true })
  })

  it('resolves app side sitemap and theme json concurrently', async () => {
    const { loader, jsonService, registerJsonAsset } = createLoader()
    const pluginCtx = createPluginContext()
    const startedBeforeRelease: string[] = []
    let releaseSitemap: (() => void) | undefined
    let sitemapReleased = false

    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
      sitemapLocation: 'sitemap.json',
      themeLocation: 'theme.json',
    })
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (!sitemapReleased) {
        startedBeforeRelease.push(filepath)
      }
      if (filepath === '/project/src/sitemap.json') {
        await new Promise<void>((resolve) => {
          releaseSitemap = () => {
            sitemapReleased = true
            resolve()
          }
        })
        return {
          path: '/project/src/sitemap.json',
          predictions: [],
        }
      }
      if (filepath === '/project/src/theme.json') {
        return {
          path: '/project/src/theme.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/sitemap.json') {
        return { rules: [{ action: 'allow', page: '*' }] }
      }
      if (filepath === '/project/src/theme.json') {
        return { light: {}, dark: {} }
      }
      return {}
    })

    const pending = loader.call(pluginCtx, '/project/src/app.vue', 'app')

    await vi.waitFor(() => {
      expect(releaseSitemap).toBeDefined()
      expect(startedBeforeRelease.filter(filepath => filepath.endsWith('sitemap.json') || filepath.endsWith('theme.json'))).toEqual([
        '/project/src/sitemap.json',
        '/project/src/theme.json',
      ])
    })
    releaseSitemap?.()
    await pending

    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: '/project/src/sitemap.json',
      type: 'page',
      json: {
        rules: [{ action: 'allow', page: '*' }],
      },
    })
    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: '/project/src/theme.json',
      type: 'page',
      json: {
        light: {},
        dark: {},
      },
    })
  })

  it('prefers source app.miniapp.json over project.miniapp.json for runtime sidecar config', async () => {
    const { loader, jsonService, registerJsonAsset, configService } = createLoader()
    const pluginCtx = createPluginContext()

    configService.platform = 'weapp'
    configService.cwd = '/project'
    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
    })
    existsMock.mockImplementation(async (target: string) => {
      return target === '/project/src/app.miniapp.json'
        || target === '/project/project.miniapp.json'
    })
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.miniapp.json') {
        return {
          identityServiceConfig: {
            authorizeMiniprogramType: 1,
          },
        }
      }
      if (filepath === '/project/project.miniapp.json') {
        return {
          miniVersion: 'v2',
        }
      }
      return {}
    })

    await loader.call(pluginCtx, '/project/src/app.vue', 'app')

    expect(registerJsonAsset).toHaveBeenCalledWith({
      fileName: 'app.miniapp.json',
      jsonPath: '/project/src/app.miniapp.json',
      type: 'page',
      json: {
        identityServiceConfig: {
          authorizeMiniprogramType: 1,
        },
      },
    })
    expect(registerJsonAsset).not.toHaveBeenCalledWith(
      expect.objectContaining({
        jsonPath: '/project/project.miniapp.json',
      }),
    )
  })

  it('checks runtime and project miniapp configs concurrently while keeping source priority', async () => {
    const { loader, jsonService, registerJsonAsset, configService } = createLoader()
    const pluginCtx = createPluginContext()
    const startedBeforeRelease: string[] = []
    let releaseRuntimeConfig: (() => void) | undefined
    let runtimeConfigReleased = false

    configService.platform = 'weapp'
    configService.cwd = '/project'
    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
    })
    existsMock.mockImplementation(async (target: string) => {
      if (!runtimeConfigReleased) {
        startedBeforeRelease.push(target)
      }
      if (target === '/project/src/app.miniapp.json') {
        await new Promise<void>((resolve) => {
          releaseRuntimeConfig = () => {
            runtimeConfigReleased = true
            resolve()
          }
        })
        return true
      }
      return target === '/project/project.miniapp.json'
    })
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.miniapp.json') {
        return {
          identityServiceConfig: {
            authorizeMiniprogramType: 1,
          },
        }
      }
      if (filepath === '/project/project.miniapp.json') {
        return {
          miniVersion: 'v2',
        }
      }
      return {}
    })

    const pending = loader.call(pluginCtx, '/project/src/app.vue', 'app')

    await vi.waitFor(() => {
      expect(releaseRuntimeConfig).toBeDefined()
      expect(startedBeforeRelease).toEqual(expect.arrayContaining([
        '/project/src/app.miniapp.json',
        '/project/project.miniapp.json',
      ]))
    })
    releaseRuntimeConfig?.()
    await pending

    expect(registerJsonAsset).toHaveBeenCalledWith({
      fileName: 'app.miniapp.json',
      jsonPath: '/project/src/app.miniapp.json',
      type: 'page',
      json: {
        identityServiceConfig: {
          authorizeMiniprogramType: 1,
        },
      },
    })
    expect(registerJsonAsset).not.toHaveBeenCalledWith(
      expect.objectContaining({
        jsonPath: '/project/project.miniapp.json',
      }),
    )
  })

  it('collects app side json and miniapp config concurrently', async () => {
    const { loader, jsonService, configService } = createLoader()
    const pluginCtx = createPluginContext()
    const startedBeforeRelease: string[] = []
    let releaseRuntimeConfig: (() => void) | undefined
    let runtimeConfigReleased = false

    configService.platform = 'weapp'
    configService.cwd = '/project'
    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
      sitemapLocation: 'sitemap.json',
      themeLocation: 'theme.json',
    })
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (!runtimeConfigReleased) {
        startedBeforeRelease.push(filepath)
      }
      if (filepath === '/project/src/sitemap.json') {
        return {
          path: '/project/src/sitemap.json',
          predictions: [],
        }
      }
      if (filepath === '/project/src/theme.json') {
        return {
          path: '/project/src/theme.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })
    existsMock.mockImplementation(async (target: string) => {
      if (!runtimeConfigReleased) {
        startedBeforeRelease.push(target)
      }
      if (target === '/project/src/app.miniapp.json') {
        await new Promise<void>((resolve) => {
          releaseRuntimeConfig = () => {
            runtimeConfigReleased = true
            resolve()
          }
        })
        return true
      }
      return false
    })
    jsonService.read.mockResolvedValue({})

    const pending = loader.call(pluginCtx, '/project/src/app.vue', 'app')

    await vi.waitFor(() => {
      expect(releaseRuntimeConfig).toBeDefined()
      expect(startedBeforeRelease).toEqual(expect.arrayContaining([
        '/project/src/sitemap.json',
        '/project/src/theme.json',
        '/project/src/app.miniapp.json',
        '/project/project.miniapp.json',
      ]))
    })
    releaseRuntimeConfig?.()
    await pending
  })

  it('falls back to project.miniapp.json when source runtime sidecar is missing', async () => {
    const { loader, jsonService, registerJsonAsset, configService } = createLoader()
    const pluginCtx = createPluginContext()

    configService.platform = 'weapp'
    configService.cwd = '/project'
    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
    })
    existsMock.mockImplementation(async (target: string) => {
      return target === '/project/project.miniapp.json'
    })
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/project.miniapp.json') {
        return {
          miniVersion: 'v2',
          name: '多端应用',
        }
      }
      return {}
    })

    await loader.call(pluginCtx, '/project/src/app.vue', 'app')

    expect(registerJsonAsset).toHaveBeenCalledWith({
      fileName: 'app.miniapp.json',
      jsonPath: '/project/project.miniapp.json',
      type: 'page',
      json: {
        miniVersion: 'v2',
        name: '多端应用',
      },
    })
  })

  it('prepends style imports once when sidecar styles exist', async () => {
    existsMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/app.wxss') {
        return true
      }
      return false
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/app.wxss') {
        return '@import "./shared/styles/shared.scss";\n.app{}'
      }
      return 'console.log("with styles")'
    })

    const { loader, runtimeState } = createLoader()
    const pluginCtx = createPluginContext()

    const result = await loader.call(pluginCtx, '/project/src/app.js', 'app')

    expect(MagicStringMock).toHaveBeenCalledTimes(1)
    expect(magicStringPrependMock).toHaveBeenCalledWith('import \'/project/src/app.wxss\';\n')
    expect(runtimeState.css.dependencyToImporters.get('/project/src/shared/styles/shared.scss')).toEqual(new Set(['/project/src/app.wxss']))
    expect(result.code).toBe('transformed')
  })

  it('preserves Vue source locations while registering adjacent style dependencies', async () => {
    const entry = path.resolve('src/pages/source-location/index.vue')
    const style = path.resolve('src/pages/source-location/index.css')
    const sharedStyle = path.resolve('src/pages/source-location/shared.css')
    const source = '<script setup>const message = "hello"</script>\n<template><view>{{ message }}</view></template>\n<style src="./index.css"></style>'
    existsMock.mockImplementation(async (target: string) => target === style)
    readFileMock.mockImplementation(async (target: string) => target === style
      ? '@import "./shared.css";\n.page { color: red; }'
      : source)

    const { loader, runtimeState } = createLoader({ isDev: true })
    const result = await loader.call(createPluginContext(), entry, 'page')

    expect(result.code).toBe(source)
    expect(runtimeState.css.sidecarImports).toContain(style)
    expect(runtimeState.css.dependencyToImporters.get(sharedStyle)).toEqual(new Set([style]))
  })

  it('prefetches entry source and style sidecars while child chunks are emitting', async () => {
    const pageScript = '/project/src/pages/home.js'
    const eventsBeforeRelease: string[] = []
    let releaseChildChunks: (() => void) | undefined
    let childChunksReleased = false

    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === pageScript) {
        return {
          path: '/project/src/pages/home.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (!childChunksReleased) {
        eventsBeforeRelease.push(`read:${target}`)
      }
      if (target === '/project/src/pages/home.wxss') {
        return '.page{}'
      }
      return 'console.log("page")'
    })
    existsMock.mockImplementation(async (target: string) => {
      if (!childChunksReleased) {
        eventsBeforeRelease.push(`exists:${target}`)
      }
      return target === '/project/src/pages/home.wxss'
    })

    const {
      loader,
      jsonService,
      emitEntriesChunks,
      entriesMap,
      replaceEntryDependencies,
    } = createLoader()
    jsonService.read.mockResolvedValue({
      usingComponents: {
        card: '/components/card/index',
      },
    })
    emitEntriesChunks.mockImplementation(() => {
      return [
        new Promise<void>((resolve) => {
          releaseChildChunks = () => {
            childChunksReleased = true
            resolve()
          }
        }),
      ]
    })

    const loading = loader.call(createPluginContext(), pageScript, 'page')

    await vi.waitFor(() => {
      expect(releaseChildChunks).toBeDefined()
      expect(eventsBeforeRelease).toContain(`read:${pageScript}`)
      expect(eventsBeforeRelease.some(event => event.startsWith('exists:/project/src/pages/home.'))).toBe(true)
      expect(eventsBeforeRelease).toContain('read:/project/src/pages/home.wxss')
    })

    releaseChildChunks?.()
    await loading

    expect(entriesMap.get('pages/home')).toEqual(expect.objectContaining({
      path: pageScript,
      jsonPath: '/project/src/pages/home.json',
      type: 'page',
    }))
    expect(replaceEntryDependencies).toHaveBeenCalledWith(
      pageScript,
      'using-component',
      ['/project/src/components/card/index'],
    )
  })

  it('memoises filesystem lookups without watching resolved module dependencies', async () => {
    const existsCalls = new Map<string, number>()
    existsMock.mockImplementation(async (target: string) => {
      existsCalls.set(target, (existsCalls.get(target) ?? 0) + 1)
      return target === '/project/src/app.json'
    })

    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.js') {
        return {
          path: '/project/src/app.json',
          predictions: ['/project/src/app.json', '/project/src/app.json'],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })
    readFileMock.mockResolvedValue('console.log("cache")')

    const { loader, jsonService } = createLoader()
    jsonService.read.mockResolvedValue({})

    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/app.js', 'app')

    expect(existsCalls.get('/project/src/app.json')).toBeUndefined()
    const addWatchMock = pluginCtx.addWatchFile as unknown as Mock
    const watchedJson = addWatchMock.mock.calls.filter(call => normalizeWatchCall(call[0]) === '/project/src/app.json')
    expect(watchedJson).toHaveLength(0)
    expect(jsonService.read).toHaveBeenCalledTimes(1)
    expect(MagicStringMock).not.toHaveBeenCalled()
  })

  it('skips duplicate exists checks for resolved app side json predictions', async () => {
    const existsCalls = new Map<string, number>()
    existsMock.mockImplementation(async (target: string) => {
      existsCalls.set(target, (existsCalls.get(target) ?? 0) + 1)
      return false
    })

    mockExtractConfigFromVue.mockResolvedValue({
      pages: ['pages/home/home'],
      sitemapLocation: 'sitemap.json',
      themeLocation: 'theme.json',
    })
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/sitemap.json') {
        return {
          path: '/project/src/sitemap.json',
          predictions: ['/project/src/sitemap.json', '/project/src/sitemap.json.ts'],
        }
      }
      if (filepath === '/project/src/theme.json') {
        return {
          path: '/project/src/theme.json',
          predictions: ['/project/src/theme.json'],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService } = createLoader()
    jsonService.read.mockResolvedValue({})

    await loader.call(createPluginContext(), '/project/src/app.vue', 'app')

    expect(existsCalls.get('/project/src/sitemap.json')).toBeUndefined()
    expect(existsCalls.get('/project/src/theme.json')).toBeUndefined()
    expect(existsCalls.get('/project/src/sitemap.json.ts')).toBe(1)
  })

  it('reuses the resolved app vue entry instead of probing twice', async () => {
    const { loader, jsonService } = createLoader()
    const pluginCtx = createPluginContext()

    mockFindVueEntry.mockResolvedValue('/project/src/app.vue')
    jsonService.read.mockResolvedValue({
      pages: ['pages/home/home'],
    })

    await loader.call(pluginCtx, '/project/src/app.js', 'app')

    expect(mockFindVueEntry).toHaveBeenCalledTimes(1)
    expect(mockFindVueEntry).toHaveBeenCalledWith('/project/src/app')
  })

  it('starts json and vue entry discovery concurrently while keeping json config priority', async () => {
    const { loader, jsonService } = createLoader()
    const pluginCtx = createPluginContext()
    const started: string[] = []
    let releaseJsonEntry!: () => void
    const jsonEntryBlocked = new Promise<void>((resolve) => {
      releaseJsonEntry = resolve
    })

    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      started.push(`json:${filepath}`)
      if (filepath === '/project/src/pages/home/index.ts') {
        await jsonEntryBlocked
        return {
          path: '/project/src/pages/home/index.json',
          predictions: ['/project/src/pages/home/index.json'],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })
    mockFindVueEntry.mockImplementation(async (filepath: string) => {
      started.push(`vue:${filepath}`)
      return '/project/src/pages/home/index.vue'
    })
    jsonService.read.mockResolvedValue({
      usingComponents: {
        card: '/components/card/index',
      },
    })

    const loading = loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')
    await vi.waitFor(() => {
      expect(started).toEqual([
        'json:/project/src/pages/home/index.ts',
        'vue:/project/src/pages/home/index',
      ])
    })

    releaseJsonEntry()
    await loading

    expect(jsonService.read).toHaveBeenCalledWith('/project/src/pages/home/index.json')
    expect(mockExtractConfigFromVue).not.toHaveBeenCalled()
    expect(pluginCtx.addWatchFile).not.toHaveBeenCalledWith('/project/src/pages/home/index.vue')
  })

  it('reads resolved json while predicted watch targets are still being checked', async () => {
    const { loader, jsonService } = createLoader()
    const pluginCtx = createPluginContext()
    const events: string[] = []
    let releaseWatchCheck!: () => void
    const watchCheckBlocked = new Promise<void>((resolve) => {
      releaseWatchCheck = resolve
    })

    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home/index.json',
      predictions: [
        '/project/src/pages/home/index.json',
        '/project/src/pages/home/index.json.ts',
      ],
    })
    existsMock.mockImplementation(async (target: string) => {
      events.push(`exists:${target}`)
      if (target === '/project/src/pages/home/index.json.ts') {
        await watchCheckBlocked
      }
      return false
    })
    jsonService.read.mockImplementation(async (filepath: string) => {
      events.push(`read:${filepath}`)
      return {}
    })

    const loading = loader.call(pluginCtx, '/project/src/pages/home/index.ts', 'page')

    await vi.waitFor(() => {
      expect(events).toEqual([
        'exists:/project/src/pages/home/index.json.ts',
        'read:/project/src/pages/home/index.json',
      ])
    })

    releaseWatchCheck()
    await loading
  })

  it('reuses filesystem lookup cache across entries during build', async () => {
    const sharedPrediction = '/project/src/shared/index.json'
    const existsCalls = new Map<string, number>()
    existsMock.mockImplementation(async (target: string) => {
      existsCalls.set(target, (existsCalls.get(target) ?? 0) + 1)
      return false
    })
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath.endsWith('/a.js') || filepath.endsWith('/b.js')) {
        return {
          path: undefined,
          predictions: [sharedPrediction],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader } = createLoader()
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/a.js', 'page')
    await loader.call(pluginCtx, '/project/src/pages/b.js', 'page')

    expect(existsCalls.get(sharedPrediction)).toBe(1)
  })

  it('refreshes filesystem lookup cache per entry during dev', async () => {
    const sharedPrediction = '/project/src/shared/index.json'
    const existsCalls = new Map<string, number>()
    existsMock.mockImplementation(async (target: string) => {
      existsCalls.set(target, (existsCalls.get(target) ?? 0) + 1)
      return false
    })
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath.endsWith('/a.js') || filepath.endsWith('/b.js')) {
        return {
          path: undefined,
          predictions: [sharedPrediction],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/a.js', 'page')
    await loader.call(pluginCtx, '/project/src/pages/b.js', 'page')

    expect(existsCalls.get(sharedPrediction)).toBe(2)
  })

  it('keeps observing style sidecars across add and delete cycles', async () => {
    const stylesheet = '/project/src/app.wxss'
    const script = '/project/src/app.ts'

    const mockFsState = { stylesheetExists: true }

    existsMock.mockImplementation(async (target: string) => {
      if (target === stylesheet) {
        return mockFsState.stylesheetExists
      }
      return false
    })

    readFileMock.mockResolvedValue('console.log("noop")')

    const { loader } = createLoader({ isDev: true })
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, script, 'app')
    expect(magicStringPrependMock).toHaveBeenCalledWith(`import '${stylesheet}';\n`)

    const addWatchFile = pluginCtx.addWatchFile as Mock
    const watched = addWatchFile.mock.calls.map(call => normalizeWatchCall(call[0]))
    expect(watched).not.toContain(stylesheet)

    const initialPrependCount = magicStringPrependMock.mock.calls.length

    mockFsState.stylesheetExists = false
    if (typeof invalidateFileCache === 'function') {
      invalidateFileCache(stylesheet)
    }
    await loader.call(pluginCtx, script, 'app')
    expect(magicStringPrependMock.mock.calls.length).toBe(initialPrependCount)

    mockFsState.stylesheetExists = true
    if (typeof invalidateFileCache === 'function') {
      invalidateFileCache(stylesheet)
    }
    await loader.call(pluginCtx, script, 'app')
    expect(magicStringPrependMock.mock.calls.length).toBe(initialPrependCount + 1)
    expect(magicStringPrependMock).toHaveBeenLastCalledWith(`import '${stylesheet}';\n`)
  })

  it('does not duplicate resolved component entries as watch targets', async () => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })
    const { loader, jsonService } = createLoader()
    jsonService.read.mockResolvedValue({
      usingComponents: {
        hello: 'components/hello/index.vue',
      },
    })

    const pluginCtx = createPluginContext()
    await loader.call(pluginCtx, pageScript, 'page')

    const addWatchFile = pluginCtx.addWatchFile as Mock
    const watched = addWatchFile.mock.calls.map(call => normalizeWatchCall(call[0]))
    expect(watched).not.toContain('/project/src/components/hello/index.vue')
  })

  it.each([false, true])('stores Windows short-name component resolutions under their canonical source identity (loaded: %s)', async (alreadyLoaded) => {
    const shortId = 'C:/WORKSP~1/project/src/components/Card.vue'
    const longId = 'C:/workspace/project/src/components/Card.vue'
    const originalRealpath = realpathSync.native
    const realpathSpy = vi.spyOn(realpathSync, 'native').mockImplementation(((id: string) => {
      return id === shortId || id === longId ? longId : originalRealpath(id)
    }) as typeof realpathSync.native)
    try {
      mockFindJsonEntry.mockResolvedValue({ path: '/project/src/pages/home.json', predictions: [] })
      existsMock.mockImplementation(async (id: string) => id === shortId)
      const { loader, jsonService, resolvedEntryMap, loadedEntrySet, emitEntriesChunks } = createLoader({ isDev: true })
      if (alreadyLoaded) {
        loadedEntrySet.add(longId)
      }
      jsonService.read.mockResolvedValue({ usingComponents: { card: 'components/Card.vue' } })
      const pluginCtx = createPluginContext()
      pluginCtx.resolve = vi.fn(async () => ({ id: shortId })) as PluginContext['resolve']
      await loader.call(pluginCtx, '/project/src/pages/home.js', 'page')
      expect([...resolvedEntryMap.keys()]).toEqual([longId])
      expect(resolvedEntryMap.get(longId)?.id).toBe(shortId)
      expect(emitEntriesChunks).toHaveBeenCalledTimes(alreadyLoaded ? 0 : 1)
    }
    finally {
      realpathSpy.mockRestore()
    }
  })

  it('merges pending auto-import entries for the current importer once', async () => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })

    const { loader, jsonService, emitEntriesChunks, runtimeState } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })

    runtimeState.autoImport.pendingEntriesByImporter.set(
      '/project/src/pages/home',
      new Set(['/components/HotCard/index']),
    )
    jsonService.read.mockResolvedValue({
      usingComponents: {
        hello: 'components/hello/index.vue',
      },
    })

    await loader.call(createPluginContext(), pageScript, 'page')

    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )

    expect(emittedResolvedIds).toContain('/project/src/components/HotCard/index')
    expect(runtimeState.autoImport.pendingEntriesByImporter.has('/project/src/pages/home')).toBe(false)
  })

  it('skips awaiting auto-import registrations when none are pending', async () => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })
    const awaitPendingRegistrations = vi.fn(async () => {})
    const { loader, jsonService } = createLoader({
      autoImportService: {
        hasPendingRegistrations: vi.fn(() => false),
        awaitPendingRegistrations,
      },
    })
    jsonService.read.mockResolvedValue({
      usingComponents: {},
    })

    await loader.call(createPluginContext(), pageScript, 'page')

    expect(awaitPendingRegistrations).not.toHaveBeenCalled()
  })

  it('dedupes normalized component entries before chunk emission', async () => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })

    const { loader, jsonService, emitEntriesChunks, runtimeState } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })

    runtimeState.autoImport.pendingEntriesByImporter.set(
      '/project/src/pages/home',
      new Set(['/components/HotCard/index']),
    )
    jsonService.read.mockResolvedValue({
      usingComponents: {
        hot: '/components/HotCard/index',
      },
    })

    await loader.call(createPluginContext(), pageScript, 'page')

    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )

    expect(emittedResolvedIds.filter(id => id === '/project/src/components/HotCard/index')).toHaveLength(1)
  })

  it('force emits auto-import entries injected during the current load', async () => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })

    const { loader, jsonService, emitEntriesChunks, loadedEntrySet, applyAutoImports } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })

    jsonService.read.mockResolvedValue({})
    applyAutoImports.mockImplementation((_baseName, json) => {
      json.usingComponents = {
        HotCard: '/components/HotCard/index',
      }
      return [{ kind: 'resolver', from: '/components/HotCard/index' }]
    })
    loadedEntrySet.add('/project/src/components/HotCard/index')

    await loader.call(createPluginContext(), pageScript, 'page')

    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )

    expect(emittedResolvedIds).toContain('/project/src/components/HotCard/index')
  })

  it.each([
    { from: '/components/HotCard/index', resolvedId: '/project/src/components/HotCard/index.vue' },
    { from: '/custom/HotCard', resolvedId: '/project/src/components/HotCard/index.vue', sourceType: 'wevu-sfc' },
    { from: '/components/HotCard/index', resolvedId: '/project/src/components/HotCard/index.js', sourceType: 'native' },
    { from: '/components/HotCard/index', resolvedId: '/project/src/components/HotCard/index.js' },
  ])('reuses current auto-import source $resolvedId without probing $from', async (component) => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })

    const { loader, jsonService, registerJsonAsset, emitEntriesChunks, applyAutoImports, runtimeState } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })

    jsonService.read.mockResolvedValue({})
    applyAutoImports.mockImplementation(createAutoImportAugmenter(
      { resolve: () => ({ kind: 'local', value: { name: 'HotCard', ...component } }), getVersion: () => 0 } as any,
      { getAggregatedAutoImportComponents: () => ({ HotCard: [] }) } as any,
      runtimeState.build.hmr.externalComponentEntryMap,
    ))
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string) => {
      if (source === component.from) {
        throw new Error('A proven runtime output must not be resolved as a source request')
      }
      return { id: source }
    }) as any

    await loader.call(pluginCtx, pageScript, 'page')

    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )

    expect(emittedResolvedIds).toContain(component.resolvedId)
    expect(pluginCtx.resolve).not.toHaveBeenCalledWith(component.from, pageScript)
    expect(pluginCtx.resolve).toHaveBeenCalledWith(component.resolvedId)
    const pageJson = registerJsonAsset.mock.calls.find(([payload]) => payload.type === 'page')?.[0].json
    expect(pageJson.usingComponents.HotCard).toBe(component.from)
  })

  it.each([false, true])('materializes bare external Vue auto imports with known source=%s', async (knownSource) => {
    const pageScript = '/project/src/pages/home.js'
    const externalComponent = '/project/node_modules/@wot-ui/ui/components/wd-button/wd-button.vue'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })
    const { loader, jsonService, registerJsonAsset, emitEntriesChunks, applyAutoImports, runtimeState, configService } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })
    configService.weappViteConfig = { uniApp: { include: ['@wot-ui/ui'] } }
    configService.relativeOutputPath.mockImplementation((id: string) => id === externalComponent.replace(/\.vue$/, '')
      ? 'weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button'
      : id.replace('/project/src/', ''))
    jsonService.read.mockResolvedValue({})
    applyAutoImports.mockImplementation((_baseName, json) => {
      json.usingComponents = {
        'wd-button': '@wot-ui/ui/components/wd-button/wd-button.vue',
      }
      return [{
        kind: 'resolver',
        from: '@wot-ui/ui/components/wd-button/wd-button.vue',
        resolvedId: knownSource ? externalComponent : undefined,
      }]
    })
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string) => {
      if (source.startsWith('@wot-ui/ui/')) {
        return { id: externalComponent }
      }
      return { id: source }
    }) as any

    await loader.call(pluginCtx, pageScript, 'page')

    const pageJson = registerJsonAsset.mock.calls.find(([payload]) => payload.type === 'page')?.[0].json
    expect(pageJson.usingComponents['wd-button']).toBe('/weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button')
    expect(runtimeState.build.hmr.externalComponentEntryMap.get('weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button')).toBe(externalComponent)
    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )
    expect(emittedResolvedIds).toContain(externalComponent)
  })

  it.each([undefined, 'relative/HotCard.vue', '\0virtual:HotCard.vue'])('resolves extensionless aliases without trusting nonphysical source=%s or an older global mapping', async (resolvedId) => {
    const request = 'custom-ui/HotCard'
    const component = '/project/src/components/HotCard/index.vue'
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({ path: '/project/src/pages/home.json', predictions: [] })
    const { loader, jsonService, applyAutoImports, runtimeState, registerJsonAsset, emitEntriesChunks } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })
    jsonService.read.mockResolvedValue({})
    runtimeState.build.hmr.externalComponentEntryMap.set(request, '/project/src/components/OldCard/index.js')
    applyAutoImports.mockImplementation(createAutoImportAugmenter(
      { resolve: () => ({ kind: 'resolver', value: { name: 'HotCard', from: request, resolvedId } }), getVersion: () => 0 } as any,
      { getAggregatedAutoImportComponents: () => ({ HotCard: [] }) } as any,
      runtimeState.build.hmr.externalComponentEntryMap,
    ))
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string) => ({ id: source === request ? component : source })) as any

    await loader.call(pluginCtx, pageScript, 'page')

    expect(pluginCtx.resolve).toHaveBeenCalledWith(request, pageScript)
    const pageJson = registerJsonAsset.mock.calls.find(([payload]) => payload.type === 'page')?.[0].json
    expect(pageJson.usingComponents.HotCard).toBe('/components/HotCard/index')
    expect(emitEntriesChunks.mock.calls.flatMap(([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id))).toContain(component)
  })

  it('keeps explicitly native resolver requests on the existing bundler resolution path', async () => {
    const pageScript = '/project/src/pages/home.js'
    const from = '/components/native-card/index'
    mockFindJsonEntry.mockResolvedValue({ path: '/project/src/pages/home.json', predictions: [] })
    const { loader, jsonService, applyAutoImports, emitEntriesChunks, registerJsonAsset } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })
    jsonService.read.mockResolvedValue({})
    applyAutoImports.mockImplementation(createAutoImportAugmenter(
      { resolve: () => ({ kind: 'resolver', value: { name: 'NativeCard', from, sourceType: 'native' } }), getVersion: () => 0 } as any,
      { getAggregatedAutoImportComponents: () => ({ NativeCard: [] }) } as any,
    ))
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string) => {
      return { id: source }
    }) as any

    await loader.call(pluginCtx, pageScript, 'page')

    expect(pluginCtx.resolve).toHaveBeenCalledWith(from, pageScript)
    expect(emitEntriesChunks.mock.calls.flatMap(([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id))).toContain(`/project/src${from}`)
    const pageJson = registerJsonAsset.mock.calls.find(([payload]) => payload.type === 'page')?.[0].json
    expect(pageJson.usingComponents.NativeCard).toBe(from)
  })

  it('materializes external Vue registrations already produced by SFC compilation', async () => {
    const pageScript = '/project/src/pages/home.js'
    const externalComponent = '/project/node_modules/@wot-ui/ui/components/wd-button/wd-button.vue'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })
    const { loader, jsonService, registerJsonAsset, emitEntriesChunks, runtimeState, configService } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })
    configService.weappViteConfig = { uniApp: { include: ['@wot-ui/ui'] } }
    configService.relativeOutputPath.mockImplementation((id: string) => id === externalComponent.replace(/\.vue$/, '')
      ? 'weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button'
      : id.replace('/project/src/', ''))
    jsonService.read.mockResolvedValue({
      usingComponents: {
        'wd-button': '@wot-ui/ui/components/wd-button/wd-button.vue',
      },
    })
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string) => source.startsWith('@wot-ui/ui/')
      ? { id: externalComponent }
      : { id: source }) as any

    await loader.call(pluginCtx, pageScript, 'page')

    const pageJson = registerJsonAsset.mock.calls.find(([payload]) => payload.type === 'page')?.[0].json
    expect(pageJson.usingComponents['wd-button']).toBe('/weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button')
    expect(runtimeState.build.hmr.externalComponentEntryMap.get('weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button')).toBe(externalComponent)
    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )
    expect(emittedResolvedIds).toContain(externalComponent)
  })

  it('reloads pending auto-import entries so generated template assets refresh', async () => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/home.json',
      predictions: [],
    })

    const { loader, jsonService, emitEntriesChunks, loadedEntrySet, runtimeState } = createLoader({
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })

    runtimeState.autoImport.pendingEntriesByImporter.set(
      '/project/src/pages/home',
      new Set(['/components/HotCard/index']),
    )
    jsonService.read.mockResolvedValue({
      usingComponents: {
        HotCard: '/components/HotCard/index',
      },
    })
    loadedEntrySet.add('/project/src/components/HotCard/index')

    await loader.call(createPluginContext(), pageScript, 'page')

    const hotCardEmitCall = emitEntriesChunks.mock.calls.find(([resolvedIds]) => {
      return resolvedIds.some((resolvedId: any) => resolvedId?.id === '/project/src/components/HotCard/index')
    })
    expect(hotCardEmitCall).toBeTruthy()
    expect(loadedEntrySet.has('/project/src/components/HotCard/index')).toBe(false)
  })

  it('marks custom tab bar and app bar app entries as components', async () => {
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/app.json',
      predictions: [],
    })

    const { loader, entriesMap, emitEntriesChunks, jsonService } = createLoader()
    jsonService.read.mockResolvedValue({
      tabBar: {
        custom: true,
        list: [
          {
            pagePath: 'pages/home/index',
            text: 'home',
          },
        ],
      },
      appBar: {
        iconPath: 'assets/appbar.png',
      },
      pages: [
        'pages/home/index',
      ],
    })

    const pluginCtx = createPluginContext()
    await loader.call(pluginCtx, '/project/src/app.js', 'app')

    expect(entriesMap.get('custom-tab-bar/index')?.type).toBe('component')
    expect(entriesMap.get('app-bar/index')?.type).toBe('component')
    expect(entriesMap.get('pages/home/index')?.type).toBe('page')
    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )
    expect(emittedResolvedIds).toEqual(expect.arrayContaining([
      '/project/src/custom-tab-bar/index',
      '/project/src/app-bar/index',
    ]))
  })

  it('refreshes vue app config after auto-routes are available before collecting app entries', async () => {
    const autoRoutesService = {
      isEnabled: vi.fn(() => true),
      ensureFresh: vi.fn(async () => {}),
      getSignature: vi.fn(() => 'routes-ready'),
    }
    mockExtractConfigFromVue
      .mockResolvedValueOnce({
        pages: [],
        subPackages: [],
      })
      .mockResolvedValueOnce({
        pages: ['pages/home/index'],
        usingComponents: {
          'custom-tab-bar': '/custom-tab-bar/index',
        },
        tabBar: {
          custom: true,
          list: [
            {
              pagePath: 'pages/home/index',
              text: 'home',
            },
          ],
        },
      })

    const { compilerCtx, loader, entriesMap, emitEntriesChunks } = createLoader({
      autoRoutesService,
      normalizeEntry: entry => entry.replace(/^\//, ''),
    })

    await loader.call(createPluginContext(), '/project/src/app.vue', 'app')

    expect(autoRoutesService.ensureFresh).toHaveBeenCalledTimes(1)
    expect(mockExtractConfigFromVue).toHaveBeenLastCalledWith('/project/src/app.vue', {
      source: 'console.log("noop")',
      force: true,
      compilerContext: compilerCtx,
    })
    expect(entriesMap.get('custom-tab-bar/index')?.type).toBe('component')
    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )
    expect(emittedResolvedIds).toContain('/project/src/custom-tab-bar/index')
  })

  it('merges fresh auto-routes into native app json when a dev context starts from source config', async () => {
    const declaredPages = ['pages/home/index']
    let routePages = [...declaredPages]
    let nextRoutePages = [...declaredPages, 'pages/added/index']
    const sourceJson = { pages: declaredPages }
    const autoRoutesService = {
      isEnabled: vi.fn(() => true),
      ensureFresh: vi.fn(async () => { routePages = [...nextRoutePages] }),
      getSignature: vi.fn(() => JSON.stringify(routePages)),
      getReference: vi.fn(() => ({ pages: routePages, entries: routePages, subPackages: [] })),
    }
    mockFindJsonEntry.mockImplementation(async (filepath: string) => ({
      path: filepath === '/project/src/app.ts' ? '/project/src/app.json' : undefined,
      predictions: [],
    }))
    const { loader, jsonService, entriesMap, registerJsonAsset } = createLoader({
      isDev: true,
      autoRoutesService,
      weappViteConfig: { autoRoutes: true },
    })
    // classic 重新准备上下文或路由签名刷新后，读取到的是源码配置，不能依赖扫描器污染 JSON 缓存。
    jsonService.read.mockResolvedValue(sourceJson)

    await loader.call(createPluginContext(), '/project/src/app.ts', 'app')

    expect(entriesMap.get('pages/added/index')?.type).toBe('page')
    expect(registerJsonAsset).toHaveBeenCalledWith(expect.objectContaining({
      type: 'app',
      json: expect.objectContaining({ pages: expect.arrayContaining(routePages) }),
    }))
    expect(sourceJson).toEqual({ pages: ['pages/home/index'] })

    nextRoutePages = [...declaredPages, 'pages/replacement/index']
    registerJsonAsset.mockClear()
    await loader.call(createPluginContext(), '/project/src/app.ts', 'app')

    expect(entriesMap.get('pages/replacement/index')?.type).toBe('page')
    const appRecord = registerJsonAsset.mock.calls.find(([entry]) => entry.type === 'app')?.[0]
    expect(appRecord?.json.pages).toEqual(nextRoutePages)
    expect(sourceJson).toEqual({ pages: ['pages/home/index'] })
  })

  it('marks usingComponents entries as components so native component loaders skip page layout injection', async () => {
    const pageScript = '/project/src/pages/home.js'
    const componentScript = '/project/src/components/HelloWorld/HelloWorld.js'
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === pageScript) {
        return {
          path: '/project/src/pages/home.json',
          predictions: [],
        }
      }
      if (filepath === componentScript) {
        return {
          path: '/project/src/components/HelloWorld/HelloWorld.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })
    mockFindTemplateEntry.mockImplementation(async (filepath: string) => {
      if (filepath === pageScript) {
        return { path: '/project/src/pages/home.wxml', predictions: [] }
      }
      if (filepath === componentScript) {
        return {
          path: '/project/src/components/HelloWorld/HelloWorld.wxml',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, entriesMap, jsonService } = createLoader()
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/pages/home.json') {
        return {
          usingComponents: {
            HelloWorld: '/components/HelloWorld/HelloWorld',
          },
        }
      }
      if (filepath === '/project/src/components/HelloWorld/HelloWorld.json') {
        return {
          component: true,
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()
    await loader.call(pluginCtx, pageScript, 'page')

    expect(entriesMap.get('/components/HelloWorld/HelloWorld')?.type).toBe('component')

    await loader.call(pluginCtx, componentScript, 'component')

    expect(mockResolvePageLayoutPlan).not.toHaveBeenCalledWith(
      expect.anything(),
      componentScript,
      expect.anything(),
    )
    expect(mockApplyPageLayoutPlanToNativePage).not.toHaveBeenCalled()
    const injectedFiles = mockInjectNativePageLayoutRuntime.mock.calls.map(([, filename]) => filename)
    expect(injectedFiles).toContain(pageScript)
    expect(injectedFiles).not.toContain(componentScript)
  })

  it('skips warnings for weui components when useExtendedLib is enabled', async () => {
    const appScript = '/project/src/app.js'
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === appScript) {
        return {
          path: '/project/src/app.json',
          predictions: [],
        }
      }
      if (filepath === pageScript) {
        return {
          path: '/project/src/pages/home.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService } = createLoader()
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.json') {
        return {
          useExtendedLib: {
            weui: true,
          },
        }
      }
      if (filepath === '/project/src/pages/home.json') {
        return {
          usingComponents: {
            'mp-badge': 'weui-miniprogram/badge/badge',
            'mp-gallery': 'weui-miniprogram/gallery/gallery',
          },
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()
    const resolveSpy = vi.spyOn(pluginCtx, 'resolve')

    await loader.call(pluginCtx, appScript, 'app')
    await loader.call(pluginCtx, pageScript, 'page')

    expect(logger.warn).not.toHaveBeenCalled()
    expect(resolveSpy).not.toHaveBeenCalledWith(expect.stringContaining('weui-miniprogram'))
  })

  it('ignores plugin entries during app build', async () => {
    const pluginJsonPath = '/project/plugin/plugin.json'
    const pluginRoot = '/project/plugin'
    const {
      loader,
      jsonService,
      emitEntriesChunks,
      registerJsonAsset,
      scanService,
    } = createLoader({
      plugin: {
        absoluteRoot: pluginRoot,
        pluginJsonPath,
      },
      buildTarget: 'app',
    })

    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === pluginJsonPath) {
        return {
          main: 'plugin/index',
          pages: {
            guide: 'pages/guide/index',
          },
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/app.js', 'app')

    expect(jsonService.read).not.toHaveBeenCalledWith(pluginJsonPath)
    expect(scanService?.pluginJson).toBeUndefined()
    expect(emitEntriesChunks).not.toHaveBeenCalled()
    expect(registerJsonAsset.mock.calls.find(([entry]) => entry.type === 'plugin')).toBeUndefined()
  })

  it('emits plugin entries discovered via plugin.json during plugin build', async () => {
    const pluginJsonPath = '/project/plugin/plugin.json'
    const pluginRoot = '/project/plugin'
    const {
      loader,
      jsonService,
      emitEntriesChunks,
      registerJsonAsset,
      scanService,
    } = createLoader({
      plugin: {
        absoluteRoot: pluginRoot,
        pluginJsonPath,
      },
      buildTarget: 'plugin',
    })

    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === pluginJsonPath) {
        return {
          main: 'plugin/index',
          pages: {
            guide: 'pages/guide/index',
          },
          publicComponents: {
            card: 'components/card/index',
          },
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()
    const resolveSpy = vi.spyOn(pluginCtx, 'resolve')

    await loader.call(pluginCtx, '/project/src/app.js', 'app')

    expect(jsonService.read).toHaveBeenCalledWith(pluginJsonPath)
    expect(scanService?.pluginJson).toEqual({
      main: 'plugin/index',
      pages: {
        guide: 'pages/guide/index',
      },
      publicComponents: {
        card: 'components/card/index',
      },
    })

    const emittedIdPaths = emitEntriesChunks.mock.calls.flatMap((call) => {
      const [records] = call
      return (records ?? []).map((record: { id: string }) => record.id)
    })
    const expectedPaths = [
      `${pluginRoot}/plugin/index`,
      `${pluginRoot}/pages/guide/index`,
      `${pluginRoot}/components/card/index`,
    ]
    expect(emittedIdPaths.slice().sort()).toEqual(expectedPaths.slice().sort())

    expect(resolveSpy).toHaveBeenCalledWith(`${pluginRoot}/plugin/index`)
    expect(resolveSpy).toHaveBeenCalledWith(`${pluginRoot}/pages/guide/index`)
    expect(resolveSpy).toHaveBeenCalledWith(`${pluginRoot}/components/card/index`)

    const pluginJsonRegistration = registerJsonAsset.mock.calls.find(([entry]) => entry.type === 'plugin')
    expect(pluginJsonRegistration?.[0].jsonPath).toBe(pluginJsonPath)
  })

  it('skips preloading plugin main when current root entry already is plugin main', async () => {
    const pluginJsonPath = '/project/plugin/plugin.json'
    const pluginRoot = '/project/plugin'
    const {
      loader,
      jsonService,
      emitEntriesChunks,
    } = createLoader({
      plugin: {
        absoluteRoot: pluginRoot,
        pluginJsonPath,
      },
      buildTarget: 'plugin',
      pluginOnly: true,
    })

    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === pluginJsonPath) {
        return {
          main: 'index.js',
          pages: {
            guide: 'pages/guide/index',
          },
          publicComponents: {
            card: 'components/card/index',
          },
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/plugin/index.ts', 'app')

    const emittedIdPaths = emitEntriesChunks.mock.calls.flatMap((call) => {
      const [records] = call
      return (records ?? []).map((record: { id: string }) => record.id)
    })

    expect(emittedIdPaths).not.toContain(`${pluginRoot}/index.js`)
    expect(emittedIdPaths.slice().sort()).toEqual([
      `${pluginRoot}/components/card/index`,
      `${pluginRoot}/pages/guide/index`,
    ])
  })

  it('registers plugin page and component json assets during plugin build', async () => {
    const pluginRoot = '/project/plugin'
    const pageScript = `${pluginRoot}/pages/guide/index.js`
    const componentScript = `${pluginRoot}/components/card/index.js`

    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === pageScript) {
        return {
          path: `${pluginRoot}/pages/guide/index.json`,
          predictions: [],
        }
      }
      if (filepath === componentScript) {
        return {
          path: `${pluginRoot}/components/card/index.json`,
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService, registerJsonAsset } = createLoader({
      plugin: {
        absoluteRoot: pluginRoot,
        pluginJsonPath: `${pluginRoot}/plugin.json`,
      },
      buildTarget: 'plugin',
    })

    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === `${pluginRoot}/pages/guide/index.json`) {
        return {
          navigationBarTitleText: 'Guide',
        }
      }
      if (filepath === `${pluginRoot}/components/card/index.json`) {
        return {
          component: true,
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, pageScript, 'page')
    await loader.call(pluginCtx, componentScript, 'component')

    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: `${pluginRoot}/pages/guide/index.json`,
      json: {
        navigationBarTitleText: 'Guide',
      },
      type: 'page',
    })
    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: `${pluginRoot}/components/card/index.json`,
      json: {
        component: true,
      },
      type: 'component',
    })
  })

  it('resolves plugin-local usingComponents from plugin root during plugin build', async () => {
    const pluginRoot = '/project/plugin'
    const pageScript = `${pluginRoot}/pages/guide/index.js`

    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === pageScript) {
        return {
          path: `${pluginRoot}/pages/guide/index.json`,
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService, emitEntriesChunks } = createLoader({
      plugin: {
        absoluteRoot: pluginRoot,
        pluginJsonPath: `${pluginRoot}/plugin.json`,
      },
      buildTarget: 'plugin',
      normalizeEntry: (entry: string) => entry.replace(/^\//, ''),
    })

    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === `${pluginRoot}/pages/guide/index.json`) {
        return {
          usingComponents: {
            'demo-card': '/components/card/index',
          },
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, pageScript, 'page')

    const emittedIdPaths = emitEntriesChunks.mock.calls.flatMap((call) => {
      const [records] = call
      return (records ?? []).map((record: { id: string }) => record.id)
    })

    expect(emittedIdPaths).toContain(`${pluginRoot}/components/card/index`)
    expect(logger.warn).not.toHaveBeenCalledWith('没有找到 `components/card/index` 的入口文件，请检查路径是否正确!')
  })

  it('suppresses transient missing-entry warnings during dev hmr when the target file is already deleted', async () => {
    const pageScript = '/project/src/pages/home.js'
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === pageScript) {
        return {
          path: '/project/src/pages/home.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService, configService, emitEntriesChunks } = createLoader()
    configService.isDev = true
    jsonService.read.mockResolvedValue({
      usingComponents: {
        MissingCard: '/components/missing/index',
      },
    })

    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (id: string) => {
      if (id === '/project/src/components/missing/index') {
        return null
      }
      return { id } as any
    })

    await loader.call(pluginCtx, pageScript, 'page')

    expect(logger.warn).not.toHaveBeenCalledWith('没有找到 `/components/missing/index` 的入口文件，请检查路径是否正确!')
    expect(emitEntriesChunks).not.toHaveBeenCalledWith([
      expect.objectContaining({ id: '/project/src/components/missing/index' }),
    ])
  })

  it('skips deleted current vue entries during dev hmr instead of throwing build errors', async () => {
    const pageScript = '/project/src/pages/logs/hmr-added.vue'
    mockFindJsonEntry.mockResolvedValue({
      path: undefined,
      predictions: [],
    })
    mockFindVueEntry.mockResolvedValue(pageScript)
    readFileMock.mockImplementation(async (target: string) => {
      if (target === pageScript) {
        const error = new Error('transient missing page entry') as Error & { code: string }
        error.code = 'ENOENT'
        throw error
      }
      return 'console.log("noop")'
    })
    existsMock.mockImplementation(async (target: string) => {
      return target !== pageScript
    })

    const { loader, configService } = createLoader()
    configService.isDev = true
    const pluginCtx = createPluginContext()

    await expect(loader.call(pluginCtx, pageScript, 'page')).resolves.toBeUndefined()
  })

  it('caches resolved entry ids across invocations', async () => {
    const appScript = '/project/src/app.js'
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === appScript) {
        return {
          path: '/project/src/app.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService } = createLoader()
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.json') {
        return {
          pages: ['pages/a/index', 'pages/b/index'],
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (id: string) => ({ id } as any))

    await (loader as any).call(pluginCtx, appScript, 'app')
    const firstResolveCalls = (pluginCtx.resolve as unknown as Mock).mock.calls.length

    await (loader as any).call(pluginCtx, appScript, 'app')
    expect((pluginCtx.resolve as unknown as Mock).mock.calls.length).toBe(firstResolveCalls)

    ;(loader as any).invalidateResolveCache?.()
    await (loader as any).call(pluginCtx, appScript, 'app')
    expect((pluginCtx.resolve as unknown as Mock).mock.calls.length).toBeGreaterThan(firstResolveCalls)
  })

  it('preserves child dirty events when an app scan discovers their compilation entries', async () => {
    const appScript = '/project/src/app.js'
    const child = '/project/src/pages/a/index.js'
    existsMock.mockImplementation(async (id: string) => id === child)
    mockFindJsonEntry.mockImplementation(async (filepath: string) => ({
      path: filepath === appScript ? '/project/src/app.json' : undefined,
      predictions: [],
    }))
    const { loader, jsonService, dirtyEntrySet, loadedEntrySet, emitEntriesChunks } = createLoader({ isDev: true })
    jsonService.read.mockResolvedValue({ pages: ['pages/a/index'] })
    dirtyEntrySet.add(child)
    loadedEntrySet.add(child)
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (id: string) => ({ id: id.includes('pages/a/index') ? child : id }))

    await loader.call(pluginCtx, appScript, 'app')

    expect(emitEntriesChunks.mock.calls.some(([entries]) => entries.some(entry => entry.id === child))).toBe(true)
    expect(dirtyEntrySet).toEqual(new Set([child]))
  })

  it('short-circuits app entry resolution on cached app json', async () => {
    const appScript = '/project/src/app.js'
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === appScript) {
        return {
          path: '/project/src/app.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService, configService, normalizeEntry, emitEntriesChunks } = createLoader()
    configService.isDev = true
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.json') {
        return {
          pages: ['pages/a/index', 'pages/b/index'],
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (id: string) => ({ id } as any))

    await (loader as any).call(pluginCtx, appScript, 'app')
    const normalizeCalls = (normalizeEntry as unknown as Mock).mock.calls.length
    const emitCalls = (emitEntriesChunks as unknown as Mock).mock.calls.length

    await (loader as any).call(pluginCtx, appScript, 'app')
    expect((normalizeEntry as unknown as Mock).mock.calls.length).toBe(normalizeCalls)
    expect((emitEntriesChunks as unknown as Mock).mock.calls.length).toBe(emitCalls)
  })

  it('does not short-circuit cached app output when the app entry is dirty', async () => {
    const appScript = '/project/src/app.js'
    mockFindJsonEntry.mockImplementation(async (filepath: string) => {
      if (filepath === appScript) {
        return {
          path: '/project/src/app.json',
          predictions: [],
        }
      }
      return {
        path: undefined,
        predictions: [],
      }
    })

    const { loader, jsonService, configService, runtimeState } = createLoader()
    configService.isDev = true
    jsonService.read.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/app.json') {
        return {
          pages: ['pages/a/index'],
        }
      }
      return {}
    })

    const pluginCtx = createPluginContext()
    await (loader as any).call(pluginCtx, appScript, 'app')
    const readCalls = readFileMock.mock.calls.length

    runtimeState.build.hmr.dirtyEntrySet.add(appScript)
    await (loader as any).call(pluginCtx, appScript, 'app')

    expect(readFileMock.mock.calls.length).toBeGreaterThan(readCalls)
  })

  it('augments json usingComponents from <script setup> imports used in template', async () => {
    mockFindVueEntry.mockResolvedValue('/project/src/pages/auto/index.vue')
    mockExtractConfigFromVue.mockResolvedValue({
      navigationBarTitleText: 'Auto',
    })

    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/auto/index.vue') {
        return `
<template>
  <FooBar />
</template>
<script setup lang="ts">
import FooBar from '../../components/foo-bar/index.vue'
</script>
        `.trim()
      }
      return 'console.log("noop")'
    })

    const { loader, registerJsonAsset } = createLoader()
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string, importer?: string) => {
      if (!importer) {
        return { id: source } as any
      }
      if (source.startsWith('.')) {
        return { id: path.resolve(path.dirname(importer), source) } as any
      }
      return { id: source } as any
    })

    await loader.call(pluginCtx, '/project/src/pages/auto/index.js', 'page')

    expect(registerJsonAsset).toHaveBeenCalled()
    const payload = registerJsonAsset.mock.calls[0][0]
    expect(payload.jsonPath).toBe('/project/src/pages/auto/index.json')
    expect(payload.json).toEqual({
      navigationBarTitleText: 'Auto',
      usingComponents: {
        FooBar: '/components/foo-bar/index',
      },
    })
    expect(readFileMock.mock.calls.filter(([target]) => target === '/project/src/pages/auto/index.vue')).toHaveLength(1)
  })

  it('tracks external <script setup> component output mapping for compile flow', async () => {
    const pageScript = '/project/src/pages/external/index.js'
    const vueEntryPath = '/project/src/pages/external/index.vue'
    const externalComponent = '/workspace/packages/ui/card/index.vue'

    mockFindVueEntry.mockResolvedValue(vueEntryPath)
    mockExtractConfigFromVue.mockResolvedValue({
      navigationBarTitleText: 'External',
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === vueEntryPath) {
        return `
<template>
  <ui-card />
</template>
<script setup lang="ts">
import UiCard from '@workspace/ui/card'
</script>
        `.trim()
      }
      return 'console.log("noop")'
    })

    const { loader, registerJsonAsset, runtimeState, configService, emitEntriesChunks } = createLoader()
    configService.relativeOutputPath = vi.fn((id: string) => {
      if (id.startsWith('/workspace/packages/ui/card')) {
        return 'weapp_vite_external/card/index'
      }
      return id.replace('/project/src/', '')
    })
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string, importer?: string) => {
      if (source === '@workspace/ui/card') {
        return { id: externalComponent } as any
      }
      if (!importer) {
        return { id: source } as any
      }
      if (source.startsWith('.')) {
        return { id: path.resolve(path.dirname(importer), source) } as any
      }
      return { id: source } as any
    })
    existsMock.mockImplementation(async (target: string) => {
      return target === externalComponent
    })

    await loader.call(pluginCtx, pageScript, 'page')

    expect(registerJsonAsset).toHaveBeenCalled()
    const payload = registerJsonAsset.mock.calls[0][0]
    expect(payload.json.usingComponents['ui-card']).toBe('/weapp_vite_external/card/index')
    expect(runtimeState.build.hmr.externalComponentEntryMap.get('weapp_vite_external/card/index')).toBe(externalComponent)
    const emittedResolvedIds = emitEntriesChunks.mock.calls.flatMap(
      ([resolvedIds]) => resolvedIds.map((resolvedId: any) => resolvedId?.id),
    )
    expect(emittedResolvedIds).toContain(externalComponent)
  })

  it('suppresses transient ENOENT warnings while deleted vue entries are being removed during dev hmr', async () => {
    const pageScript = '/project/src/pages/auto-delete/index.js'
    const vueEntryPath = '/project/src/pages/auto-delete/index.vue'
    mockFindVueEntry.mockResolvedValue(vueEntryPath)
    mockExtractConfigFromVue.mockResolvedValue({
      navigationBarTitleText: 'AutoDelete',
    })

    const enoent = new Error('transient missing vue entry during delete') as Error & { code: string }
    enoent.code = 'ENOENT'
    readFileMock.mockImplementation(async (target: string) => {
      if (target === vueEntryPath) {
        throw enoent
      }
      return 'console.log("noop")'
    })
    existsMock.mockImplementation(async (target: string) => {
      return target !== vueEntryPath
    })

    const { loader, configService, registerJsonAsset } = createLoader()
    configService.isDev = true
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, pageScript, 'page')

    expect(registerJsonAsset).toHaveBeenCalled()
    expect(logger.warn).not.toHaveBeenCalledWith(
      expect.stringContaining(`[自动 usingComponents] 解析失败：${vueEntryPath}`),
    )
  })

  it('augments json usingComponents from <script setup> imports that use the default @ alias', async () => {
    mockFindVueEntry.mockResolvedValue('/project/src/pages/auto-alias/index.vue')
    mockExtractConfigFromVue.mockResolvedValue({
      navigationBarTitleText: 'AutoAlias',
    })

    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/auto-alias/index.vue') {
        return `
<template>
  <HelloWorld />
</template>
<script setup lang="ts">
import HelloWorld from '@/components/HelloWorld/index.vue'
</script>
        `.trim()
      }
      return 'console.log("noop")'
    })

    const { loader, registerJsonAsset } = createLoader()
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string, importer?: string) => {
      if (source === '@/components/HelloWorld/index.vue') {
        return { id: '/project/src/components/HelloWorld/index.vue' } as any
      }
      if (!importer) {
        return { id: source } as any
      }
      if (source.startsWith('.')) {
        return { id: path.resolve(path.dirname(importer), source) } as any
      }
      return { id: source } as any
    })

    await loader.call(pluginCtx, '/project/src/pages/auto-alias/index.js', 'page')

    expect(registerJsonAsset).toHaveBeenCalled()
    const payload = registerJsonAsset.mock.calls[0][0]
    expect(payload.json).toEqual({
      navigationBarTitleText: 'AutoAlias',
      usingComponents: {
        HelloWorld: '/components/HelloWorld/index',
      },
    })
  })

  it('augments json usingComponents when importing from a barrel file', async () => {
    mockFindVueEntry.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/pages/auto-barrel/index') {
        return '/project/src/pages/auto-barrel/index.vue'
      }
      return undefined
    })
    mockExtractConfigFromVue.mockResolvedValue({
      navigationBarTitleText: 'AutoBarrel',
    })

    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/auto-barrel/index.vue') {
        return `
<template>
  <VueCard />
</template>
<script setup lang="ts">
import { VueCard } from '../../components'
</script>
        `.trim()
      }
      if (target === '/project/src/components/index.ts') {
        return `export { default as VueCard } from './vue-card/index.vue'\n`
      }
      return 'console.log("noop")'
    })

    // 组件目录 resolve：模拟 Vite 返回目录路径，再通过目录入口补全命中 index.ts
    statMock.mockImplementation(async (filepath: string) => {
      if (filepath === '/project/src/components') {
        return { isDirectory: () => true } as any
      }
      return { isDirectory: () => false } as any
    })
    existsMock.mockImplementation(async (filepath: string) => {
      return filepath === '/project/src/components/index.ts'
    })

    const { loader, registerJsonAsset } = createLoader()
    const pluginCtx = createPluginContext()
    pluginCtx.resolve = vi.fn(async (source: string, importer?: string) => {
      if (!importer) {
        return { id: source } as any
      }
      if (source === '../../components') {
        return { id: '/project/src/components' } as any
      }
      if (source.startsWith('.')) {
        return { id: path.resolve(path.dirname(importer), source) } as any
      }
      return { id: source } as any
    })

    await loader.call(pluginCtx, '/project/src/pages/auto-barrel/index.js', 'page')

    expect(registerJsonAsset).toHaveBeenCalled()
    const payload = registerJsonAsset.mock.calls[0][0]
    expect(payload.json).toEqual({
      navigationBarTitleText: 'AutoBarrel',
      usingComponents: {
        VueCard: '/components/vue-card/index',
      },
    })
  })

  it('emits native layout sidecar assets and bundles native layout scripts for native pages using layouts', async () => {
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.json',
      predictions: ['/project/src/pages/index/index.json'],
    })
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: {
        kind: 'native',
        file: '/project/src/layouts/default/index',
        importPath: '/layouts/default/index',
        layoutName: 'default',
        tagName: 'weapp-layout-default',
      },
      layouts: [
        {
          kind: 'native',
          file: '/project/src/layouts/default/index',
          importPath: '/layouts/default/index',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
      ],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    mockApplyPageLayoutPlanToNativePage.mockImplementation((result: any) => {
      const parsed = JSON.parse(result.config)
      return {
        ...result,
        config: JSON.stringify({
          ...parsed,
          usingComponents: {
            ...parsed.usingComponents,
            'weapp-layout-default': '/layouts/default/index',
          },
        }),
      }
    })
    mockCollectNativeLayoutAssets.mockResolvedValue({
      json: '/project/src/layouts/default/index.json',
      template: '/project/src/layouts/default/index.wxml',
      style: '/project/src/layouts/default/index.wxss',
      script: '/project/src/layouts/default/index.ts',
    })

    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index.ts') {
        return 'Page({})'
      }
      if (target === '/project/src/pages/index/index.wxml') {
        return '<view>home</view>'
      }
      if (target === '/project/src/layouts/default/index.json') {
        return '{"component":true}'
      }
      if (target === '/project/src/layouts/default/index.wxml') {
        return '<view><slot /></view>'
      }
      if (target === '/project/src/layouts/default/index.wxss') {
        return '.layout {}'
      }
      if (target === '/project/src/layouts/default/index.ts') {
        return 'Component({})'
      }
      return 'console.log("noop")'
    })

    const { loader, jsonService, registerJsonAsset, replaceLayoutDependencies, replaceEntryDependencies } = createLoader()
    jsonService.read.mockResolvedValue({ navigationBarTitleText: 'Home' })
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')

    expect(mockResolvePageLayoutPlan).toHaveBeenCalledTimes(1)
    expect(readFileMock.mock.calls.filter(([target]) => target === '/project/src/pages/index/index.ts')).toHaveLength(1)
    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: '/project/src/pages/index/index.json',
      json: {
        navigationBarTitleText: 'Home',
        usingComponents: {
          'weapp-layout-default': '/layouts/default/index',
        },
      },
      type: 'page',
    })
    expect(registerJsonAsset).toHaveBeenCalledWith({
      jsonPath: '/project/src/layouts/default/index.json',
      json: {
        component: true,
      },
      type: 'component',
    })
    expect(replaceLayoutDependencies).not.toHaveBeenCalled()
    expect(replaceEntryDependencies).toHaveBeenCalledWith(
      '/project/src/pages/index/index.ts',
      'layout',
      new Set([
        '/project/src/layouts/default/index.json',
        '/project/src/layouts/default/index.wxml',
        '/project/src/layouts/default/index.wxss',
        '/project/src/layouts/default/index.ts',
      ]),
    )

    const emitFile = pluginCtx.emitFile as unknown as Mock
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'layouts/default/index.wxml',
      source: '<view><slot /></view>',
    })
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'layouts/default/index.wxss',
      source: '.layout {}',
    })
    expect(emitFile).not.toHaveBeenCalledWith(expect.objectContaining({
      type: 'asset',
      fileName: 'layouts/default/index.js',
    }))
  })

  it('rediscovers native sidecars for each entry load while retaining the static layout plan', async () => {
    const { loader, configService, jsonService, replaceEntryDependencies, runtimeState } = createLoader({ isDev: true })
    const page = path.join(configService.absoluteSrcRoot, 'pages/discovery/index.ts')
    const layout = path.join(configService.absoluteSrcRoot, 'layouts/discovery/index')
    const style = `${layout}.wxss`
    mockFindJsonEntry.mockResolvedValue({ path: page.replace('.ts', '.json'), predictions: [] })
    mockFindTemplateEntry.mockResolvedValue({ path: page.replace('.ts', '.wxml'), predictions: [] })
    jsonService.read.mockResolvedValue({})
    readFileMock.mockImplementation(async (file: string) => file === style ? '.discovery {}' : 'Page({})')
    mockResolvePageLayoutPlan.mockResolvedValue({
      layouts: [{ kind: 'native', file: layout, importPath: '/layouts/discovery/index' }],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    for (const assets of [{}, { style }, {}]) {
      mockCollectNativeLayoutAssets.mockResolvedValue(assets)
      await loader.call(createPluginContext(), page, 'page')
      expect(replaceEntryDependencies).toHaveBeenCalledWith(page, 'layout', new Set(Object.values(assets)))
      replaceEntryDependencies.mockClear()
      runtimeState.build.hmr.profile = { event: 'update', dirtyReasonSummary: ['entry-direct:1'] }
    }
    expect(mockCollectNativeLayoutAssets).toHaveBeenCalledTimes(3)
    expect(mockResolvePageLayoutPlan).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('keeps native layout bytes under the source snapshot fence (removed: %s)', async (removed) => {
    const { loader, configService, jsonService } = createLoader()
    const page = path.join(configService.absoluteSrcRoot, 'pages/snapshot/index.ts')
    const template = page.replace('.ts', '.wxml')
    const layout = path.join(configService.absoluteSrcRoot, 'layouts/snapshot/index')
    const style = `${layout}.wxss`
    mockFindJsonEntry.mockResolvedValue({ path: page.replace('.ts', '.json'), predictions: [] })
    mockFindTemplateEntry.mockResolvedValue({ path: template, predictions: [] })
    jsonService.read.mockResolvedValue({})
    mockResolvePageLayoutPlan.mockResolvedValue({
      layouts: [{ kind: 'native', file: layout, importPath: '/layouts/snapshot/index' }],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    mockCollectNativeLayoutAssets.mockResolvedValue({ style })
    readFileMock.mockResolvedValue('.live-disk-content {}')
    const pluginCtx = createPluginContext()
    const loading = withCompilerSourceSnapshot(configService, new Map([
      [page, 'Page({})'],
      [template, '<view />'],
      [style, removed ? null : '.pinned-layout {}'],
    ]), () => loader.call(pluginCtx, page, 'page'))
    if (removed) {
      await expect(loading).rejects.toThrow('Source removed from compiler snapshot')
      expect(pluginCtx.emitFile).not.toHaveBeenCalled()
    }
    else {
      await loading
      expect(pluginCtx.emitFile).toHaveBeenCalledWith({
        type: 'asset',
        fileName: 'layouts/snapshot/index.wxss',
        source: '.pinned-layout {}',
      })
    }
    expect(mockCollectNativeLayoutAssets).toHaveBeenCalledTimes(1)
    expect(readFileMock).not.toHaveBeenCalled()
  })

  it.each(['retain', 'replace', 'remove', 'resolve-error', 'assets-error'] as const)('publishes native layout dependencies atomically (%s)', async (outcome) => {
    const page = '/project/src/pages/index/index.ts'
    const layout = '/project/src/layouts/default/index.ts'
    const nextLayout = '/project/src/layouts/admin/index.ts'
    const graph = createModuleGraphService()
    graph.replaceEntryDependencies(page, 'layout', [layout])
    mockFindJsonEntry.mockResolvedValue({ path: '/project/src/pages/index/index.json', predictions: [] })
    mockFindTemplateEntry.mockResolvedValue({ path: '/project/src/pages/index/index.wxml', predictions: [] })
    readFileMock.mockResolvedValue('Page({})')
    const { loader, jsonService, replaceLayoutDependencies, replaceEntryDependencies } = createLoader({ isDev: true })
    jsonService.read.mockResolvedValue({})
    replaceLayoutDependencies.mockImplementation((owner: string, dependencies: Iterable<string>) => {
      graph.replaceEntryDependencies(owner, 'layout', dependencies)
    })
    replaceEntryDependencies.mockImplementation(graph.replaceEntryDependencies)
    const failure = new Error('layout resolution failed')
    mockResolvePageLayoutPlan.mockImplementation(async () => {
      // 并发模块加载在异步解析期间仍须查询到已登记的布局类型，不能临时切换为 component ID。
      expect(graph.isLogicalLayoutEntry(layout)).toBe(true)
      if (outcome === 'resolve-error') {
        throw failure
      }
      if (outcome === 'remove') {
        return undefined
      }
      return {
        layouts: [{
          kind: 'native',
          file: '/project/src/layouts/admin/index',
          importPath: '/layouts/admin/index',
        }],
      }
    })
    mockCollectNativeLayoutAssets.mockImplementation(async () => {
      const published = replaceEntryDependencies.mock.calls.some(([, kind]) => kind === 'layout')
      expect(graph.isLogicalLayoutEntry(layout)).toBe(!published || outcome === 'retain')
      if (outcome === 'assets-error') {
        throw failure
      }
      return { script: outcome === 'retain' ? layout : nextLayout }
    })

    const loading = loader.call(createPluginContext(), page, 'page')
    if (outcome === 'resolve-error' || outcome === 'assets-error') {
      await expect(loading).rejects.toThrow(failure)
      expect(graph.isLogicalLayoutEntry(layout)).toBe(true)
      expect(replaceLayoutDependencies).not.toHaveBeenCalled()
      expect(replaceEntryDependencies).not.toHaveBeenCalled()
      return
    }
    await loading

    expect(graph.isLogicalLayoutEntry(layout)).toBe(outcome === 'retain')
    expect(graph.isLogicalLayoutEntry(nextLayout)).toBe(outcome === 'replace')
  })

  it('reuses static native page layout plan during direct script hmr', async () => {
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.json',
      predictions: ['/project/src/pages/index/index.json'],
    })
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue(undefined)
    readFileMock.mockResolvedValue('Page({ data: { title: "one" } })')

    const { loader, jsonService, runtimeState } = createLoader({ isDev: true })
    jsonService.read.mockResolvedValue({ navigationBarTitleText: 'Home' })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/index/index.ts'

    await loader.call(pluginCtx, entryPath, 'page')

    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }
    readFileMock.mockResolvedValue('Page({ data: { title: "two" } })')

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockResolvePageLayoutPlan).toHaveBeenCalledTimes(1)
  })

  it('resolves native page layout again when direct script hmr adds layout hints', async () => {
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.json',
      predictions: ['/project/src/pages/index/index.json'],
    })
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue(undefined)
    readFileMock.mockResolvedValue('Page({ data: { title: "one" } })')

    const { loader, jsonService, runtimeState } = createLoader({ isDev: true })
    jsonService.read.mockResolvedValue({ navigationBarTitleText: 'Home' })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/index/index.ts'

    await loader.call(pluginCtx, entryPath, 'page')

    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }
    readFileMock.mockResolvedValue('definePageMeta({ layout: false })\nPage({})')

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockResolvePageLayoutPlan).toHaveBeenCalledTimes(2)
    expect(mockResolvePageLayoutPlan.mock.calls[1][0]).toContain('definePageMeta')
  })

  it('reuses static vue page layout plan during direct script hmr', async () => {
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.json',
      predictions: ['/project/src/pages/index/index.json'],
    })
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockFindVueEntry.mockResolvedValue('/project/src/pages/index/index.vue')
    mockResolvePageLayoutPlan.mockResolvedValue(undefined)
    readFileMock.mockResolvedValue('<template><view>{{ title }}</view></template>')

    const { loader, jsonService, runtimeState } = createLoader({ isDev: true })
    jsonService.read.mockResolvedValue({ navigationBarTitleText: 'Home' })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/index/index.ts'

    await loader.call(pluginCtx, entryPath, 'page')

    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }
    readFileMock.mockResolvedValue('<template><view>{{ title }} updated</view></template>')

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockResolvePageLayoutPlan).toHaveBeenCalledTimes(1)
  })

  it('resolves vue page layout again when direct script hmr adds layout hints', async () => {
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.json',
      predictions: ['/project/src/pages/index/index.json'],
    })
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockFindVueEntry.mockResolvedValue('/project/src/pages/index/index.vue')
    mockResolvePageLayoutPlan.mockResolvedValue(undefined)
    readFileMock.mockResolvedValue('<template><view>{{ title }}</view></template>')

    const { loader, jsonService, runtimeState } = createLoader({ isDev: true })
    jsonService.read.mockResolvedValue({ navigationBarTitleText: 'Home' })
    const pluginCtx = createPluginContext()
    const entryPath = '/project/src/pages/index/index.ts'

    await loader.call(pluginCtx, entryPath, 'page')

    runtimeState.build.hmr.profile = {
      event: 'update',
      dirtyReasonSummary: ['entry-direct:1'],
    }
    readFileMock.mockResolvedValue([
      '<script setup>',
      'definePageMeta({ layout: false })',
      '</script>',
      '<template><view>{{ title }}</view></template>',
    ].join('\n'))

    await loader.call(pluginCtx, entryPath, 'page')

    expect(mockResolvePageLayoutPlan).toHaveBeenCalledTimes(2)
    expect(mockResolvePageLayoutPlan.mock.calls[1][0]).toContain('definePageMeta')
  })

  it('registers native layout shared template and wxs deps through the wxml pipeline', async () => {
    mockFindJsonEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.json',
      predictions: ['/project/src/pages/index/index.json'],
    })
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: {
        kind: 'native',
        file: '/project/src/layouts/default/index',
        importPath: '/layouts/default/index',
        layoutName: 'default',
        tagName: 'weapp-layout-default',
      },
      layouts: [
        {
          kind: 'native',
          file: '/project/src/layouts/default/index',
          importPath: '/layouts/default/index',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
      ],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    mockApplyPageLayoutPlanToNativePage.mockImplementation((result: any) => result)
    mockCollectNativeLayoutAssets.mockResolvedValue({
      json: undefined,
      template: '/project/src/layouts/default/index.wxml',
      style: undefined,
      script: undefined,
    })

    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index.ts') {
        return 'Page({})'
      }
      if (target === '/project/src/pages/index/index.wxml') {
        return '<view>home</view>'
      }
      if (target === '/project/src/layouts/default/index.wxml') {
        return [
          '<import src="../../shared/layout-card.wxml" />',
          '<wxs module="helper" src="../../shared/layout-helper.wxs" />',
          '<template is="demo" />',
          '',
        ].join('\n')
      }
      return 'console.log("noop")'
    })

    const { loader, jsonService, wxmlService } = createLoader({ withWxmlService: true })
    jsonService.read.mockResolvedValue({ navigationBarTitleText: 'Home' })
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')

    expect(wxmlService?.depsMap.get('/project/src/layouts/default/index.wxml')).toEqual(new Set([
      '/project/src/shared/layout-card.wxml',
      '/project/src/shared/layout-helper.wxs',
    ]))
    expect(wxmlService?.getImporters('/project/src/shared/layout-card.wxml')).toEqual(new Set([
      '/project/src/layouts/default/index.wxml',
    ]))
    expect(wxmlService?.getImporters('/project/src/shared/layout-helper.wxs')).toEqual(new Set([
      '/project/src/layouts/default/index.wxml',
    ]))

    const emitFile = pluginCtx.emitFile as unknown as Mock
    expect(magicStringUpdateMock).toHaveBeenCalled()
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'layouts/default/index.wxml',
      source: 'transformed',
    })
  })

  it('includes vue layout components in page dependency entries', async () => {
    mockFindVueEntry.mockResolvedValue('/project/src/pages/index/index.vue')
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: {
        kind: 'vue',
        file: '/project/src/layouts/default.vue',
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'weapp-layout-default',
      },
      layouts: [
        {
          kind: 'vue',
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
      ],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index.vue') {
        return '<template><view>home</view></template>'
      }
      return 'console.log("page-entry")'
    })

    const { loader, emitEntriesChunks, normalizeEntry, replaceEntryDependencies } = createLoader()
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')

    expect(replaceEntryDependencies).toHaveBeenCalledWith(
      '/project/src/pages/index/index.ts',
      'layout',
      new Set(['/project/src/layouts/default.vue']),
    )
    expect(normalizeEntry).toHaveBeenCalledWith('/layouts/default', '/project/src/pages/index/index.json')
    expect(pluginCtx.emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'layouts/default.js',
      source: SLOT_HOST_SCRIPTLESS_COMPONENT_STUB,
    })

    const emittedResolvedIds = emitEntriesChunks.mock.calls[0]?.[0] ?? []
    expect(emittedResolvedIds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: '/project/src/layouts/default.vue',
        }),
      ]),
    )
  })

  it('includes vue layout components for native page entries', async () => {
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: {
        kind: 'vue',
        file: '/project/src/layouts/default.vue',
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'weapp-layout-default',
      },
      layouts: [
        {
          kind: 'vue',
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
      ],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/layouts/default.vue') {
        return '<template><slot /></template>'
      }
      if (target === '/project/src/pages/index/index.wxml') {
        return '<view>home</view>'
      }
      return 'Page({})'
    })

    const { loader, emitEntriesChunks, normalizeEntry, replaceEntryDependencies } = createLoader()
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')

    expect(replaceEntryDependencies).toHaveBeenCalledWith(
      '/project/src/pages/index/index.ts',
      'layout',
      new Set(['/project/src/layouts/default.vue']),
    )
    expect(normalizeEntry).toHaveBeenCalledWith('/layouts/default', '/project/src/pages/index/index.json')
    expect(pluginCtx.emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'layouts/default.js',
      source: SLOT_HOST_SCRIPTLESS_COMPONENT_STUB,
    })

    const emittedResolvedIds = emitEntriesChunks.mock.calls[0]?.[0] ?? []
    expect(emittedResolvedIds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: '/project/src/layouts/default.vue',
        }),
      ]),
    )
  })

  it.each([
    { kind: 'scriptless', source: '<template><view><slot /></view></template>' },
    { kind: 'JSON-only', source: '<script setup>defineComponentJson({ component: true })</script><template><view><slot /></view></template>' },
  ].flatMap(layout => [
    { platform: 'weapp', nativeSlotContext: true, scopedSlotsRequireProps: true, emitsStub: false },
    { platform: 'weapp', nativeSlotContext: false, scopedSlotsRequireProps: true, emitsStub: true },
    { platform: 'weapp', nativeSlotContext: true, scopedSlotsRequireProps: false, emitsStub: true },
    { platform: 'alipay', nativeSlotContext: true, scopedSlotsRequireProps: true, emitsStub: true },
  ].map(options => ({ ...layout, ...options }))))('keeps $kind layout chunk emission with native slot options ($platform, native=$nativeSlotContext, scoped=$scopedSlotsRequireProps)', async ({ source, platform, nativeSlotContext, scopedSlotsRequireProps, emitsStub }) => {
    mockFindVueEntry.mockResolvedValue('/project/src/pages/index/index.vue')
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    const layout = {
      kind: 'vue',
      file: '/project/src/layouts/default.vue',
      importPath: '/layouts/default',
      layoutName: 'default',
      tagName: 'weapp-layout-default',
    }
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: layout,
      layouts: [layout],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index.vue') {
        return '<template><view>home</view></template>'
      }
      if (target === layout.file) {
        return source
      }
      return 'console.log("page-entry")'
    })
    const { loader, configService, emitEntriesChunks } = createLoader({
      weappViteConfig: {
        vue: { template: { nativeSlotContext, scopedSlotsRequireProps } },
      },
    })
    configService.platform = platform
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')

    const stubAsset = {
      type: 'asset',
      fileName: 'layouts/default.js',
      source: SLOT_HOST_SCRIPTLESS_COMPONENT_STUB,
    }
    if (emitsStub) {
      expect(pluginCtx.emitFile).toHaveBeenCalledWith(stubAsset)
    }
    else {
      expect(pluginCtx.emitFile).not.toHaveBeenCalledWith(expect.objectContaining(stubAsset))
    }
    const emittedResolvedIds = emitEntriesChunks.mock.calls[0]?.[0] ?? []
    expect(emittedResolvedIds).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: layout.file }),
    ]))
  })

  it('bundles vue layout scripts with imports through chunk emission', async () => {
    mockFindVueEntry.mockResolvedValue('/project/src/pages/index/index.vue')
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: {
        kind: 'vue',
        file: '/project/src/layouts/default.vue',
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'weapp-layout-default',
      },
      layouts: [
        {
          kind: 'vue',
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
      ],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index.vue') {
        return '<template><view>home</view></template>'
      }
      if (target === '/project/src/layouts/default.vue') {
        return '<script setup lang="ts">import { shared } from \"../shared/layout\"\nconst title: string = shared</script><template><slot /></template>'
      }
      return 'console.log("page-entry")'
    })
    mockCompileVueFile.mockResolvedValue({
      script: 'const title = shared',
    })

    const { loader, emitEntriesChunks } = createLoader()
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')

    expect(pluginCtx.emitFile).not.toHaveBeenCalledWith(expect.objectContaining({
      type: 'asset',
      fileName: 'layouts/default.js',
      source: SLOT_HOST_SCRIPTLESS_COMPONENT_STUB,
    }))

    const emittedResolvedIds = emitEntriesChunks.mock.calls[0]?.[0] ?? []
    expect(emittedResolvedIds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: '/project/src/layouts/default.vue',
        }),
      ]),
    )
  })

  it('does not emit scriptless layout stub when vue layout declares runtime host bindings', async () => {
    mockFindVueEntry.mockResolvedValue('/project/src/pages/index/index.vue')
    mockFindTemplateEntry.mockResolvedValue({
      path: '/project/src/pages/index/index.wxml',
      predictions: ['/project/src/pages/index/index.wxml'],
    })
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: {
        kind: 'vue',
        file: '/project/src/layouts/default.vue',
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'weapp-layout-default',
      },
      layouts: [
        {
          kind: 'vue',
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
      ],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index.vue') {
        return '<template><view>home</view></template>'
      }
      if (target === '/project/src/layouts/default.vue') {
        return [
          '<script setup lang="ts">',
          'defineComponentJson({ component: true })',
          '</script>',
          '<template><view><t-toast layout-host="layout-toast" /></view></template>',
        ].join('\n')
      }
      return 'console.log("page-entry")'
    })

    const { loader, emitEntriesChunks } = createLoader()
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')

    expect(pluginCtx.emitFile).not.toHaveBeenCalledWith(expect.objectContaining({
      type: 'asset',
      fileName: 'layouts/default.js',
      source: SLOT_HOST_SCRIPTLESS_COMPONENT_STUB,
    }))

    const emittedResolvedIds = emitEntriesChunks.mock.calls[0]?.[0] ?? []
    expect(emittedResolvedIds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: '/project/src/layouts/default.vue',
        }),
      ]),
    )
  })

  it('reuses scriptless vue layout decision across page entries', async () => {
    mockFindVueEntry.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index') {
        return '/project/src/pages/index/index.vue'
      }
      if (target === '/project/src/pages/detail/index') {
        return '/project/src/pages/detail/index.vue'
      }
      return undefined
    })
    mockFindTemplateEntry.mockImplementation(async (target: string) => ({
      path: `${target}.wxml`,
      predictions: [`${target}.wxml`],
    }))
    mockResolvePageLayoutPlan.mockResolvedValue({
      currentLayout: {
        kind: 'vue',
        file: '/project/src/layouts/default.vue',
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'weapp-layout-default',
      },
      layouts: [
        {
          kind: 'vue',
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
      ],
      dynamicSwitch: false,
      dynamicPropKeys: [],
    })
    readFileMock.mockImplementation(async (target: string) => {
      if (target === '/project/src/pages/index/index.vue') {
        return '<template><view>index</view></template>'
      }
      if (target === '/project/src/pages/detail/index.vue') {
        return '<template><view>detail</view></template>'
      }
      if (target === '/project/src/layouts/default.vue') {
        return '<template><slot /></template>'
      }
      return 'console.log("page-entry")'
    })

    const { loader } = createLoader()
    const pluginCtx = createPluginContext()

    await loader.call(pluginCtx, '/project/src/pages/index/index.ts', 'page')
    await loader.call(pluginCtx, '/project/src/pages/detail/index.ts', 'page')

    const layoutReads = readFileMock.mock.calls.filter(call => call[0] === '/project/src/layouts/default.vue')
    expect(layoutReads).toHaveLength(1)
  })
})
