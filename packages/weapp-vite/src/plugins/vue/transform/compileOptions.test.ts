import type { CompilerContext } from '../../../context'
import { realpathSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compileJsxFile, compileVueFile } from 'wevu/compiler'
import { createLogicalEntryId } from '../../../moduleGraph/protocol'
import { getHmrRuntimeSession } from '../../../runtime/hmrRuntimeSession'
import { createRuntimeState } from '../../../runtime/runtimeState'
import { resolveBaseLibraryHintState } from './baseLibrary'
import { normalizeVueTemplateForPlatform } from './bundle/platform'
import { createCompileVueFileOptions, isVueTransformSourceMapEnabled, resolveSfcStylePreprocessOptions, resolveVueTemplatePlatformOptions } from './compileOptions'

const loggerWarnMock = vi.hoisted(() => vi.fn())
const createSfcResolveSrcOptionsMock = vi.hoisted(() => vi.fn((pluginCtx: any) => ({
  resolveId: async (source: string, importer?: string) => {
    if (typeof pluginCtx?.resolve !== 'function') {
      return undefined
    }
    const resolved = await pluginCtx.resolve(source, importer)
    return resolved?.id
  },
  checkMtime: true,
})))
const resolveClassStyleWxsLocationForBaseMock = vi.hoisted(() => vi.fn(() => ({
  src: '/virtual/__class_style__.wxs',
})))
const createUsingComponentPathResolverMock = vi.hoisted(() => vi.fn(() => 'resolved/path'))
const resolveEntryPathMock = vi.hoisted(() => vi.fn(async () => undefined as string | undefined))
const resolveWevuDefaultsWithPresetMock = vi.hoisted(() => vi.fn(() => ({
  preset: 'default',
})))
const isWevuMinifyEnabledMock = vi.hoisted(() => vi.fn((_config: any, isDev = false) => !isDev))
const isAutoSetDataPickEnabledWithPresetMock = vi.hoisted(() => vi.fn(() => true))

vi.mock('../../../logger', () => ({
  default: {
    warn: loggerWarnMock,
    info: vi.fn(),
  },
}))

vi.mock('../../utils/vueSfc', () => ({
  createSfcResolveSrcOptions: createSfcResolveSrcOptionsMock,
}))

vi.mock('./classStyle', () => ({
  resolveClassStyleWxsLocationForBase: resolveClassStyleWxsLocationForBaseMock,
}))

vi.mock('../../../utils/entryResolve', () => ({
  createCachedEntryResolveOptions: vi.fn((_configService: any, options?: any) => ({
    kind: options?.kind,
  })),
  resolveEntryPath: resolveEntryPathMock,
}))

vi.mock('./usingComponentResolver', () => ({
  createUsingComponentPathResolver: createUsingComponentPathResolverMock,
}))

vi.mock('./wevuPreset', () => ({
  resolveWevuDefaultsWithPreset: resolveWevuDefaultsWithPresetMock,
  isWevuMinifyEnabled: isWevuMinifyEnabledMock,
  isAutoSetDataPickEnabledWithPreset: isAutoSetDataPickEnabledWithPresetMock,
}))

it('把 Wevu renderer 选择传入 SFC 编译器', () => {
  const configService = {
    cwd: '/project',
    absoluteSrcRoot: '/project/src',
    platform: 'tt',
    isDev: false,
    inlineConfig: {},
    weappViteConfig: { wevu: { renderer: 'auto' } },
    outputExtensions: {},
    relativeOutputPath: () => 'pages/index',
  } as any
  const options = createCompileVueFileOptions({} as CompilerContext, {}, '/project/src/pages/index.vue', true, false, configService, {
    reExportResolutionCache: new Map(),
    classStyleRuntimeWarned: { value: false },
  })
  expect(options.renderer).toBe('auto')
  expect(options.template.platform.name).toBe('tt')
})

it('把 setup 首帧屏障总开关传入 SFC 编译器', () => {
  const configService = {
    cwd: '/project',
    absoluteSrcRoot: '/project/src',
    platform: 'weapp',
    isDev: false,
    inlineConfig: {},
    weappViteConfig: { wevu: { setupInitialRenderBarrier: false } },
    outputExtensions: {},
    relativeOutputPath: () => 'pages/index',
  } as any
  const options = createCompileVueFileOptions({} as CompilerContext, {}, '/project/src/pages/index.vue', true, false, configService, {
    reExportResolutionCache: new Map(),
    classStyleRuntimeWarned: { value: false },
  })
  expect(options.setupInitialRenderBarrier).toBe(false)
})

it('把项目基础库版本与共享提示状态传入模板编译选项', () => {
  const configService = {
    cwd: '/project',
    absoluteSrcRoot: '/project/src',
    platform: 'weapp',
    isDev: false,
    inlineConfig: {},
    projectConfig: { libVersion: '3.17.2' },
    weappViteConfig: {},
    outputExtensions: {},
    relativeOutputPath: () => 'pages/index',
  } as any
  const options = createCompileVueFileOptions({} as CompilerContext, {}, '/project/src/pages/index.vue', true, false, configService, {
    reExportResolutionCache: new Map(),
    classStyleRuntimeWarned: { value: false },
  })
  expect(options.template.baseLibraryVersion).toBe('3.17.2')
  expect(options.template.baseLibraryHintState).toBe(resolveBaseLibraryHintState(configService))
})

describe('resolveVueTemplatePlatformOptions', () => {
  beforeEach(() => {
    isWevuMinifyEnabledMock.mockClear()
    resolveEntryPathMock.mockReset()
    resolveEntryPathMock.mockResolvedValue(undefined)
  })

  it('resolves template platform and wxs runtime support', () => {
    const weappOptions = resolveVueTemplatePlatformOptions({
      platform: 'weapp',
      wxsEnabled: true,
      wxsExtension: 'wxs',
      classStyleRuntime: 'auto',
      classStyleRuntimeWarned: { value: false },
    })
    expect(weappOptions.templatePlatform.name).toBe('wechat')
    expect(weappOptions.supportsWxs).toBe(true)
    expect(weappOptions.wxsExtension).toBe('wxs')
    expect(weappOptions.classStyleRuntime).toBe('wxs')

    const alipayOptions = resolveVueTemplatePlatformOptions({
      platform: 'alipay',
      wxsEnabled: true,
      wxsExtension: 'sjs',
      classStyleRuntime: 'auto',
      classStyleRuntimeWarned: { value: false },
    })
    expect(alipayOptions.templatePlatform.name).toBe('alipay')
    expect(alipayOptions.supportsWxs).toBe(true)
    expect(alipayOptions.wxsExtension).toBe('sjs')
    expect(alipayOptions.classStyleRuntime).toBe('wxs')

    const ttOptions = resolveVueTemplatePlatformOptions({
      platform: 'tt',
      wxsEnabled: true,
      wxsExtension: 'sjs',
      classStyleRuntime: 'auto',
      classStyleRuntimeWarned: { value: false },
    })
    expect(ttOptions.templatePlatform.name).toBe('tt')
    expect(ttOptions.supportsWxs).toBe(true)
  })

  it('falls back to js runtime when wxs is disabled or unavailable', () => {
    const warned = { value: false }

    const disabledOptions = resolveVueTemplatePlatformOptions({
      platform: 'weapp',
      wxsEnabled: false,
      wxsExtension: 'wxs',
      classStyleRuntime: 'auto',
      classStyleRuntimeWarned: { value: false },
    })
    expect(disabledOptions.templatePlatform.name).toBe('wechat')
    expect(disabledOptions.supportsWxs).toBe(false)
    expect(disabledOptions.wxsExtension).toBeUndefined()
    expect(disabledOptions.classStyleRuntime).toBe('js')

    const fallbackOptions = resolveVueTemplatePlatformOptions({
      platform: 'weapp',
      wxsEnabled: true,
      wxsExtension: undefined,
      classStyleRuntime: 'wxs',
      classStyleRuntimeWarned: warned,
    })
    expect(fallbackOptions.templatePlatform.name).toBe('wechat')
    expect(fallbackOptions.supportsWxs).toBe(false)
    expect(fallbackOptions.wxsExtension).toBeUndefined()
    expect(fallbackOptions.classStyleRuntime).toBe('js')
    expect(warned.value).toBe(true)
  })

  it.each(['weapp', 'alipay'].flatMap(platform => [undefined, true, false].map(removeComments => ({ platform, removeComments }))))('preserves comments through production $platform compilation with legacy removeComments=$removeComments', async ({ platform, removeComments }) => {
    const filename = 'src/pages/comments/index.vue'
    // 此测试仅提供编译选项与平台模板转换实际读取的服务。
    const configService = {
      platform,
      isDev: false,
      outputExtensions: {},
      weappViteConfig: { wxs: false, vue: { template: { removeComments } } },
      relativeOutputPath: () => undefined,
    } as unknown as NonNullable<CompilerContext['configService']>
    const ctx = { configService } as CompilerContext
    const options = createCompileVueFileOptions(
      ctx,
      {},
      filename,
      true,
      false,
      configService,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )
    const result = await compileVueFile(
      '<template><view v-if="ready"><!-- keep > &amp; {{ raw }} --><text>Ready</text></view><!-- branch --><view v-else>Waiting</view></template>',
      filename,
      options,
    )
    const template = normalizeVueTemplateForPlatform(result.template!, {
      platform,
      templateExtension: platform === 'weapp' ? 'wxml' : 'axml',
    })
    const prefix = platform === 'weapp' ? 'wx' : 'a'

    expect(template).toContain('<!-- keep > &amp; {{ raw }} -->')
    expect(template).toContain('<!-- branch -->')
    expect(template).toContain(`${prefix}:else`)
    expect(template).toContain(`${prefix}:if="{{ready}}"`)
    expect(template).not.toContain('v-if')
    expect(template).not.toContain('v-else')
  })

  it('creates compile options with resolved platform helpers', async () => {
    const autoImportResolve = vi.fn(() => ({ value: { name: 'FooCard', from: '/components/foo-card' } }))
    const pluginResolve = vi.fn(async () => ({ id: '/resolved/source.vue' }))
    const options = createCompileVueFileOptions(
      {
        autoImportService: {
          resolve: autoImportResolve,
        },
      } as any,
      {
        resolve: pluginResolve,
      },
      '/project/src/pages/home/index.vue',
      true,
      false,
      {
        platform: 'alipay',
        isDev: true,
        outputExtensions: {
          wxs: 'sjs',
        },
        weappViteConfig: {
          wxs: true,
          json: {
            defaults: {
              page: { navigationBarTitleText: 'demo' },
            },
            mergeStrategy: 'merge',
          },
          vue: {
            template: {
              htmlTagToWxml: {
                div: 'view',
              },
              htmlTagToWxmlTagClass: false,
              scopedSlotsCompiler: 'augmented',
              slotSingleRootNoWrapper: true,
              slotFallbackWrapper: {
                tag: 'cover-view',
                attrs: {
                  class: 'slot-wrapper',
                },
                rules: [
                  {
                    component: 'IssueCard',
                    slot: 'header',
                    tag: 'custom-header',
                    attrs: {
                      class: 'slot-header',
                    },
                  },
                ],
              },
              classStyleRuntime: 'auto',
              functionPropNames: ['handler', /^on[A-Z]/],
            },
          },
        },
        relativeOutputPath: () => 'pages/home/index',
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.template.platform.name).toBe('alipay')
    expect(options.runtimeBindingManifest).toBe('diagnostic')
    expect(options.template.htmlTagToWxml).toEqual({
      div: 'view',
    })
    expect(options.template.htmlTagToWxmlTagClass).toBe(false)
    expect(options.template.classStyleRuntime).toBe('wxs')
    expect(options.template.functionPropNames).toEqual(['handler', /^on[A-Z]/])
    expect(options.template.wxsExtension).toBe('sjs')
    expect(options.template.classStyleWxsSrc).toBe('/virtual/__class_style__.wxs')
    expect(options.template.scopedSlotsRequireProps).toBe(false)
    expect(options.template.slotFallbackWrapperStrategy).toBe('view')
    expect(options.template.slotSingleRootNoWrapper).toBe(true)
    expect(options.template.slotFallbackWrapper).toEqual({
      tag: 'cover-view',
      attrs: {
        class: 'slot-wrapper',
      },
      rules: [
        {
          component: 'IssueCard',
          slot: 'header',
          tag: 'custom-header',
          attrs: {
            class: 'slot-header',
          },
        },
      ],
    })
    expect(options.json).toEqual({
      kind: 'page',
      defaults: {
        page: { navigationBarTitleText: 'demo' },
      },
      mergeStrategy: 'merge',
    })
    expect(options.minify).toBe(false)
    expect(options.wevuDefaults).toEqual({ preset: 'default' })
    expect(createUsingComponentPathResolverMock).toHaveBeenCalled()
    expect(await options.autoImportTags.resolveUsingComponent('FooCard')).toEqual({
      name: 'FooCard',
      from: '/components/foo-card',
      sourceType: 'native',
    })
    expect(autoImportResolve).toHaveBeenCalledWith('FooCard', '/project/src/pages/home/index')
    expect(await options.sfcSrc.resolveId('./source.vue', '/project/src/pages/home/index.vue')).toBe('/resolved/source.vue')
    expect(pluginResolve).toHaveBeenCalledWith('./source.vue', '/project/src/pages/home/index.vue')
    expect(options.sfcSrc.checkMtime).toBe(true)
  })

  it('falls back when compile options lack wxs support or plugin resolve', async () => {
    const state = { value: false }
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: true,
        outputExtensions: {},
        weappViteConfig: {
          wxs: false,
          vue: {
            template: {
              classStyleRuntime: 'wxs',
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: state,
      },
    )

    expect(options.template.classStyleRuntime).toBe('js')
    expect(options.template.wxsExtension).toBeUndefined()
    expect(options.template.classStyleWxsSrc).toBeUndefined()
    expect(options.template.slotSingleRootNoWrapper).toBe(false)
    expect(options.template.slotFallbackWrapperStrategy).toBe('virtual-host')
    expect(options.json.kind).toBe('component')
    expect(options.skipComponentTransform).toBe(true)
    expect(await options.autoImportTags.resolveUsingComponent('Missing')).toBeUndefined()
    expect(await options.sfcSrc.resolveId('./source.vue', '/project/src/components/card.vue')).toBeUndefined()
    expect(state.value).toBe(true)
    expect(loggerWarnMock).toHaveBeenCalled()
  })

  it('keeps module-owned registration for layouts but delegates library components to logical entries', () => {
    const layoutPath = '/project/src/layouts/default.vue'
    const createOptions = (
      vuePath: string,
      overrides: Record<string, unknown> = {},
    ) => createCompileVueFileOptions(
      {
        moduleGraphService: {
          isLogicalLayoutEntry: (id: string) => id === layoutPath,
        },
      } as any,
      {} as any,
      vuePath,
      false,
      false,
      {
        platform: 'weapp',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
        ...overrides,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(createOptions(layoutPath).skipComponentTransform).toBe(false)
    expect(createOptions(layoutPath).runtimeBindingManifest).toBe('compact')
    expect(createOptions('/project/src/components/card.vue', {
      weappLibConfig: { enabled: true },
    }).skipComponentTransform).toBe(true)
  })

  it('uses virtual-host slot fallback wrapper by default only on weapp platform', () => {
    const weappOptions = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {
          i18n: {
            defaultLocale: 'zh-CN',
            functionName: 'translate',
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(weappOptions.template.templateSafeCallNames).toEqual(['translate'])

    const alipayOptions = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'alipay',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(weappOptions.template.slotFallbackWrapperStrategy).toBe('virtual-host')
    expect(alipayOptions.template.slotFallbackWrapperStrategy).toBe('view')
  })

  it('allows slot fallback wrapper strategy to fall back to legacy view output', () => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {
          vue: {
            template: {
              slotFallbackWrapperStrategy: 'view',
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.template.slotFallbackWrapperStrategy).toBe('view')
  })

  it('marks resolver auto-imports that point at local vue sfc files', async () => {
    const autoImportResolve = vi.fn(() => ({
      kind: 'resolver',
      value: {
        name: 'Issue520ResolverSlotCard',
        from: '/components/issue-520/ResolverSlotCard/index.vue',
      },
    }))
    const options = createCompileVueFileOptions(
      {
        autoImportService: {
          resolve: autoImportResolve,
        },
      } as any,
      {} as any,
      '/project/src/pages/issue-520/index.vue',
      true,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        absoluteSrcRoot: '/project/src',
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(await options.autoImportTags.resolveUsingComponent('Issue520ResolverSlotCard')).toEqual({
      name: 'Issue520ResolverSlotCard',
      from: '/components/issue-520/ResolverSlotCard/index.vue',
      sourceType: 'wevu-sfc',
    })
  })

  it('marks resolver auto-imports with extensionless resolvedId when entry resolution finds a vue sfc', async () => {
    const resolvedVueEntry = '/workspace/packages/ui/ResolverCard/index.vue'
    resolveEntryPathMock.mockImplementation(async (value: string) => {
      return value === '/workspace/packages/ui/ResolverCard/index'
        ? resolvedVueEntry
        : undefined
    })
    const autoImportResolve = vi.fn(() => ({
      kind: 'resolver',
      value: {
        name: 'ResolverCard',
        from: '/issue-fixtures/issue-651/ResolverCard/index',
        resolvedId: '/workspace/packages/ui/ResolverCard/index',
      },
    }))
    const options = createCompileVueFileOptions(
      {
        autoImportService: {
          resolve: autoImportResolve,
        },
      } as any,
      {} as any,
      '/project/src/pages/issue-651/index.vue',
      true,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        absoluteSrcRoot: '/project/src',
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    await expect(options.autoImportTags.resolveUsingComponent('ResolverCard')).resolves.toEqual({
      name: 'ResolverCard',
      from: '/issue-fixtures/issue-651/ResolverCard/index',
      resolvedId: resolvedVueEntry,
      sourceType: 'wevu-sfc',
    })
  })

  it.each(['resolvedId', 'relative from'] as const)('resolves descendant auto components relative to their importer via %s', async (kind) => {
    const root = '/project/src/pages/index.vue'
    const descendant = '/project/src/components/nested/Wrapper.vue'
    const autoImportResolve = vi.fn(() => ({
      kind: 'resolver',
      value: {
        name: 'Child',
        from: './Child',
        ...(kind === 'resolvedId' ? { resolvedId: './Child.vue' } : {}),
      },
    }))
    resolveEntryPathMock.mockImplementation(async (value: string) => `${value}.vue`)
    // 只提供本回归使用的自动导入服务和编译配置。
    const ctx = { autoImportService: { resolve: autoImportResolve } } as unknown as CompilerContext
    const configService = {
      platform: 'weapp',
      outputExtensions: {},
      absoluteSrcRoot: '/project/src',
      weappViteConfig: {},
      relativeOutputPath: (id: string) => id.replace('/project/src/', ''),
    } as unknown as CompilerContext['configService']
    const options = createCompileVueFileOptions(
      ctx,
      {},
      root,
      true,
      false,
      configService,
      { reExportResolutionCache: new Map(), classStyleRuntimeWarned: { value: false } },
    )

    await expect(options.autoImportTags.resolveUsingComponent('Child')).resolves.toMatchObject({
      from: '/pages/Child',
      resolvedId: '/project/src/pages/Child.vue',
      sourceType: 'wevu-sfc',
    })
    await expect(options.autoImportTags.resolveUsingComponent('Child', descendant)).resolves.toMatchObject({
      from: '/components/nested/Child',
      resolvedId: '/project/src/components/nested/Child.vue',
      sourceType: 'wevu-sfc',
    })
    await expect(options.autoImportTags.resolveUsingComponent('Child', root)).resolves.toMatchObject({
      from: '/pages/Child',
      resolvedId: '/project/src/pages/Child.vue',
    })
    expect(autoImportResolve.mock.calls).toEqual([
      ['Child', '/project/src/pages/index'],
      ['Child', '/project/src/components/nested/Wrapper'],
    ])
  })

  it('maps external resolver SFCs to stable output paths during compilation', async () => {
    const resolvedVueEntry = '/project/node_modules/@wot-ui/ui/components/wd-button/wd-button.vue'
    const externalComponentEntryMap = new Map<string, string>()
    const options = createCompileVueFileOptions(
      {
        autoImportService: {
          getVersion: () => 1,
          resolve: () => ({
            kind: 'resolver',
            value: {
              name: 'wd-button',
              from: '@wot-ui/ui/components/wd-button/wd-button.vue',
              resolvedId: resolvedVueEntry,
              sourceType: 'wevu-sfc',
            },
          }),
        },
        runtimeState: {
          build: { hmr: { externalComponentEntryMap } },
        },
      } as any,
      {} as any,
      '/project/src/pages/index/index.vue',
      true,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        absoluteSrcRoot: '/project/src',
        weappViteConfig: {},
        relativeOutputPath: (id: string) => id === resolvedVueEntry.replace(/\.vue$/, '')
          ? 'weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button'
          : undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    await expect(options.autoImportTags.resolveUsingComponent('wd-button')).resolves.toEqual({
      name: 'wd-button',
      from: '/weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button',
      resolvedId: resolvedVueEntry,
      sourceType: 'wevu-sfc',
    })
    expect(externalComponentEntryMap.get('weapp_vite_external/@wot-ui/ui/components/wd-button/wd-button')).toBe(resolvedVueEntry)
  })

  it.each([false, true])('emits SFC entries with a single registration owner (library: %s)', async (library) => {
    const resolvedVueEntry = '/project/node_modules/uview-plus/components/u-calendar/header.vue'
    const externalComponentEntryMap = new Map<string, string>()
    const emitFile = vi.fn()
    const resolver = vi.fn(async () => ({
      resolvedId: resolvedVueEntry,
      from: '/weapp_vite_external/uview-plus/components/u-calendar/header',
      sourceType: 'wevu-sfc' as const,
    }))
    createUsingComponentPathResolverMock.mockReturnValueOnce(resolver)

    const options = createCompileVueFileOptions(
      {
        runtimeState: {
          build: { hmr: { externalComponentEntryMap } },
        },
      } as any,
      { emitFile } as any,
      '/project/src/pages/index/index.vue',
      true,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        absoluteSrcRoot: '/project/src',
        weappLibConfig: { enabled: library },
        weappViteConfig: {},
        relativeOutputPath: (id: string) => id === resolvedVueEntry
          ? 'weapp_vite_external/uview-plus/components/u-calendar/header'
          : undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    await expect(options.autoUsingComponents?.resolveUsingComponentPath?.('./header.vue', '/project/src/components/calendar/index.vue', {
      localName: 'uHeader',
      importedName: 'default',
      kind: 'default',
    })).resolves.toEqual({
      resolvedId: resolvedVueEntry,
      from: '/weapp_vite_external/uview-plus/components/u-calendar/header',
      sourceType: 'wevu-sfc',
    })
    expect(externalComponentEntryMap.get('weapp_vite_external/uview-plus/components/u-calendar/header')).toBe(resolvedVueEntry)
    expect(emitFile).toHaveBeenCalledWith({
      type: 'chunk',
      id: createLogicalEntryId(resolvedVueEntry, 'component'),
      fileName: 'weapp_vite_external/uview-plus/components/u-calendar/header.js',
      preserveSignature: 'exports-only',
    })
  })

  it('registers a component once when Windows resolvers alternate between short and long source paths', async () => {
    const longId = 'C:/workspace/project/src/components/SharedCard.vue'
    const shortId = 'C:/WORKSP~1/project/src/components/SharedCard.vue'
    const originalRealpath = realpathSync.native
    const realpathSpy = vi.spyOn(realpathSync, 'native').mockImplementation(((id: string) => {
      return id === shortId || id === longId ? longId : originalRealpath(id)
    }) as typeof realpathSync.native)
    try {
      const registry = new Map<string, string>()
      const emitFile = vi.fn()
      const resolver = vi.fn()
        .mockResolvedValueOnce({ resolvedId: shortId, from: '/components/SharedCard', sourceType: 'wevu-sfc' })
        .mockResolvedValueOnce({ resolvedId: longId, from: '/components/SharedCard', sourceType: 'wevu-sfc' })
      createUsingComponentPathResolverMock.mockReturnValueOnce(resolver)
      const options = createCompileVueFileOptions(
        { runtimeState: { build: { hmr: { externalComponentEntryMap: registry } } } } as any,
        { emitFile },
        'C:/workspace/project/src/pages/index.vue',
        true,
        false,
        { platform: 'weapp', outputExtensions: {}, absoluteSrcRoot: 'C:/workspace/project/src', weappViteConfig: {}, relativeOutputPath: () => 'components/SharedCard.vue' } as any,
        { reExportResolutionCache: new Map(), classStyleRuntimeWarned: { value: false } },
      )
      for (let index = 0; index < 2; index++) {
        await options.autoUsingComponents?.resolveUsingComponentPath?.('./SharedCard.vue', 'C:/workspace/project/src/pages/index.vue', {
          localName: 'SharedCard',
          importedName: 'default',
          kind: 'default',
        })
      }
      expect(emitFile).toHaveBeenCalledTimes(1)
      expect(registry.get('components/SharedCard')).toBe(longId)
    }
    finally {
      realpathSpy.mockRestore()
    }
  })

  it('only registers Options API local SFC entries during bundle asset emission', async () => {
    const resolvedVueEntry = '/project/node_modules/uview-plus/components/u-calendar/header.vue'
    const externalComponentEntryMap = new Map<string, string>()
    const emitFile = vi.fn()
    const resolver = vi.fn(async () => ({
      resolvedId: resolvedVueEntry,
      from: '/weapp_vite_external/uview-plus/components/u-calendar/header',
      sourceType: 'wevu-sfc' as const,
    }))
    createUsingComponentPathResolverMock.mockReturnValueOnce(resolver)

    const options = createCompileVueFileOptions(
      {
        runtimeState: {
          build: { hmr: { externalComponentEntryMap } },
        },
      } as any,
      { emitFile } as any,
      '/project/src/pages/index/index.vue',
      true,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        absoluteSrcRoot: '/project/src',
        weappViteConfig: {},
        relativeOutputPath: (id: string) => id === resolvedVueEntry
          ? 'weapp_vite_external/uview-plus/components/u-calendar/header'
          : undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
        emitResolvedComponentEntries: false,
      },
    )

    await options.autoUsingComponents?.resolveUsingComponentPath?.('./header.vue', '/project/src/components/calendar/index.vue', {
      localName: 'uHeader',
      importedName: 'default',
      kind: 'default',
    })

    expect(externalComponentEntryMap.get('weapp_vite_external/uview-plus/components/u-calendar/header')).toBe(resolvedVueEntry)
    expect(emitFile).not.toHaveBeenCalled()
  })

  it.each([true, false])('keeps a TSX factory callable until selected as a component (dev: %s)', async (isDev) => {
    const filename = '/project/src/render.tsx'
    const source = 'export default () => <text>entry</text>'
    const runtimeState = createRuntimeState()
    // 这里没有 loader，显式提供它持有的真实入口注册表与源码输出映射。
    const configService = {
      cwd: '/project',
      platform: 'weapp',
      isDev,
      absoluteSrcRoot: '/project/src',
      outputExtensions: {},
      weappViteConfig: {},
      relativeOutputPath: () => 'render',
    } as unknown as CompilerContext['configService']
    const ctx = { configService, runtimeState } as CompilerContext
    const plugin = {}
    const state = {
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
      compileOptionsCache: new Map(),
    }
    const compile = () => compileJsxFile(source, filename, createCompileVueFileOptions(
      ctx,
      plugin,
      filename,
      false,
      false,
      configService,
      state,
    ))
    const utility = await compile()
    expect(utility.template).toBeUndefined()
    expect(utility.script).toContain('entry')
    runtimeState.build.hmr.resolvedEntryMap.set(filename, { id: filename })
    const component = await compile()
    expect(component.template).toContain('<text>entry</text>')
    expect(component.script).not.toContain('createWevuComponent(')
  })

  it('emits discovered component chunks with the current transform context after HMR', async () => {
    const resolvedVueEntry = '/project/src/components/card.vue'
    const externalComponentEntryMap = new Map<string, string>()
    const ctx = { runtimeState: { build: { hmr: { externalComponentEntryMap } } } } as any
    const configService = {
      platform: 'weapp',
      outputExtensions: {},
      absoluteSrcRoot: '/project/src',
      weappViteConfig: {},
      relativeOutputPath: () => 'components/card',
    } as any
    const state = {
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
      compileOptionsCache: new Map(),
    }
    createUsingComponentPathResolverMock.mockReturnValue(async () => ({
      resolvedId: resolvedVueEntry,
      from: '/components/card',
      sourceType: 'wevu-sfc' as const,
    }))
    const expiredEmit = vi.fn(() => {
      throw new Error('Cannot emit chunks after the previous transform hook completed')
    })
    createCompileVueFileOptions(
      ctx,
      { emitFile: expiredEmit },
      '/project/src/pages/index.tsx',
      true,
      false,
      configService,
      state,
    )
    const currentEmit = vi.fn()
    const options = createCompileVueFileOptions(
      ctx,
      { emitFile: currentEmit },
      '/project/src/pages/index.tsx',
      true,
      false,
      configService,
      state,
    )

    await expect(options.autoUsingComponents?.resolveUsingComponentPath?.('./card.vue', '/project/src/pages/index.tsx', {
      localName: 'Card',
      importedName: 'default',
      kind: 'default',
    })).resolves.toMatchObject({ resolvedId: resolvedVueEntry })
    expect(expiredEmit).not.toHaveBeenCalled()
    expect(currentEmit).toHaveBeenCalledWith({
      type: 'chunk',
      id: createLogicalEntryId(resolvedVueEntry, 'component'),
      fileName: 'components/card.js',
      preserveSignature: 'exports-only',
    })
  })

  it('does not emit logical component entries without the shared external component registry', async () => {
    const resolvedVueEntry = '/project/src/components/RoutingProbe.vue'
    const emitFile = vi.fn()
    const resolver = vi.fn(async () => ({
      resolvedId: resolvedVueEntry,
      from: '/components/RoutingProbe',
      sourceType: 'wevu-sfc' as const,
    }))
    createUsingComponentPathResolverMock.mockReturnValueOnce(resolver)

    const options = createCompileVueFileOptions(
      {
        runtimeState: {
          build: { hmr: {} },
        },
      } as any,
      { emitFile } as any,
      '/project/src/pages/index/index.vue',
      true,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        absoluteSrcRoot: '/project/src',
        weappViteConfig: {},
        relativeOutputPath: () => 'components/RoutingProbe',
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.autoUsingComponents?.resolveUsingComponentPath).toBe(resolver)
    await options.autoUsingComponents?.resolveUsingComponentPath?.(
      '../../components/RoutingProbe.vue',
      '/project/src/pages/index/index.vue',
      {
        localName: 'RoutingProbe',
        importedName: 'default',
        kind: 'default',
      },
    )

    expect(emitFile).not.toHaveBeenCalled()
  })

  it('defaults plain slots to augmented scoped slot compilation', () => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.template.scopedSlotsCompiler).toBe('auto')
    expect(options.template.scopedSlotsRequireProps).toBe(false)
  })

  it('allows preserving native plain slot output with explicit scopedSlotsRequireProps', () => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: true,
        outputExtensions: {},
        weappViteConfig: {
          vue: {
            template: {
              scopedSlotsRequireProps: true,
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.template.scopedSlotsRequireProps).toBe(true)
  })

  it('passes explicit scopedSlotsCompiler mode through to template compiler', () => {
    const augmented = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: true,
        outputExtensions: {},
        weappViteConfig: {
          vue: {
            template: {
              scopedSlotsCompiler: 'augmented',
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(augmented.template.scopedSlotsCompiler).toBe('augmented')
    expect(augmented.template.scopedSlotsRequireProps).toBe(false)
  })

  it('preserves boolean htmlTagToWxml config when resolving compile options', () => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {
          vue: {
            template: {
              htmlTagToWxml: false,
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.template.htmlTagToWxml).toBe(false)
    expect(options.template.htmlTagToWxmlTagClass).toBe(true)
  })

  it('defaults formatWxml to dev mode and allows explicit overrides', () => {
    const devOptions = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        isDev: true,
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )
    expect(devOptions.template.formatWxml).toBe(true)

    const buildOptions = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        isDev: false,
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )
    expect(buildOptions.template.formatWxml).toBe(false)

    const explicitBuildOptions = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        isDev: false,
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {
          vue: {
            template: {
              formatWxml: true,
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )
    expect(explicitBuildOptions.template.formatWxml).toBe(true)
  })

  it('enables script sourcemaps only when Vite sourcemap is enabled', () => {
    const disabledConfigService = {
      platform: 'weapp',
      isDev: true,
      outputExtensions: {},
      inlineConfig: {
        build: {
          sourcemap: false,
        },
      },
      weappViteConfig: {},
      relativeOutputPath: () => undefined,
    } as any
    const disabledOptions = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      disabledConfigService,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )
    expect(isVueTransformSourceMapEnabled(disabledConfigService)).toBe(false)
    expect(disabledOptions.sourceMap).toBe(false)

    const enabledConfigService = {
      ...disabledConfigService,
      inlineConfig: {
        build: {
          sourcemap: true,
        },
      },
    }
    const enabledOptions = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      enabledConfigService,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )
    expect(isVueTransformSourceMapEnabled(enabledConfigService)).toBe(true)
    expect(enabledOptions.sourceMap).toBe(true)
  })

  it('allows disabling mapped tag class injection in compile options', () => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {
          vue: {
            template: {
              htmlTagToWxmlTagClass: false,
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.template.htmlTagToWxmlTagClass).toBe(false)
  })

  it('reads component allowNullPropInput from weapp.wevu.defaults', () => {
    resolveWevuDefaultsWithPresetMock.mockReturnValueOnce({
      component: {
        allowNullPropInput: true,
      },
    })

    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {
          wevu: {
            defaults: {
              component: {
                allowNullPropInput: true,
              },
            },
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.wevuDefaults).toEqual({
      component: {
        allowNullPropInput: true,
      },
    })
    expect(resolveWevuDefaultsWithPresetMock).toHaveBeenCalledWith({
      wevu: {
        defaults: {
          component: {
            allowNullPropInput: true,
          },
        },
      },
    })
  })

  it('passes the wevu minify flag from config', () => {
    isWevuMinifyEnabledMock.mockReturnValueOnce(true)

    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: false,
        outputExtensions: {},
        weappViteConfig: {
          wevu: {
            minify: true,
          },
        },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.minify).toBe(true)
    expect(isWevuMinifyEnabledMock).toHaveBeenCalledWith({
      wevu: {
        minify: true,
      },
    }, false)
  })

  it('passes dev mode to the wevu minify resolver', () => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: true,
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.minify).toBe(false)
    expect(isWevuMinifyEnabledMock).toHaveBeenCalledWith({}, true)
  })

  it.each([
    ['stateful-experimental', true, false, true],
    ['classic', true, true, false],
    ['auto', true, true, true],
    ['stateful-experimental', false, true, false],
  ] as const)('stabilizes CSS variable runtime for %s in dev=%s with host hot reload=%s', (
    runtime,
    isDev,
    compileHotReLoad,
    expected,
  ) => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev,
        outputExtensions: {},
        projectPrivateConfig: { setting: { compileHotReLoad } },
        weappViteConfig: { hmr: { runtime } },
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.stabilizeCssVarsRuntime).toBe(expected)
  })

  it('uses the default HMR runtime when the weapp config is omitted', () => {
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        isDev: true,
        outputExtensions: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
      },
    )

    expect(options.stabilizeCssVarsRuntime).toBe(false)
  })

  it.each(['auto', 'stateful-experimental'] as const)('uses classic compiler options after %s falls back without rewriting user configuration', (runtime) => {
    const ctx = {} as CompilerContext
    const config = {
      platform: 'weapp',
      isDev: true,
      outputExtensions: {},
      projectPrivateConfig: { setting: { compileHotReLoad: true } },
      weappViteConfig: { hmr: { runtime } },
      relativeOutputPath: () => undefined,
    }
    const state = { reExportResolutionCache: new Map(), classStyleRuntimeWarned: { value: false }, compileOptionsCache: new Map() }
    const compileOptions = () => createCompileVueFileOptions(ctx, {}, 'src/pages/index.vue', true, false, config as any, state)
    expect(compileOptions().stabilizeCssVarsRuntime).toBe(true)
    const session = getHmrRuntimeSession(ctx)
    session.requestClassic({ code: 'patch-shape', message: 'CSS variable registration changed' })
    expect(compileOptions().stabilizeCssVarsRuntime).toBe(false)
    session.markClassic()
    expect(compileOptions().stabilizeCssVarsRuntime).toBe(false)
    expect(config.weappViteConfig.hmr.runtime).toBe(runtime)
    expect(config.projectPrivateConfig.setting.compileHotReLoad).toBe(true)
  })

  it('reuses cached compile options for the same vue entry', () => {
    createUsingComponentPathResolverMock.mockClear()
    createSfcResolveSrcOptionsMock.mockClear()

    const state = {
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
      compileOptionsCache: new Map(),
    }
    const pluginCtx = {}

    const first = createCompileVueFileOptions(
      {} as any,
      pluginCtx,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      state,
    )

    const second = createCompileVueFileOptions(
      {} as any,
      pluginCtx,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      state,
    )

    expect(second).toBe(first)
    expect(createUsingComponentPathResolverMock).toHaveBeenCalledTimes(1)
    expect(createSfcResolveSrcOptionsMock).toHaveBeenCalledTimes(1)
  })

  it('rebinds hook-scoped compile options for every dev transform', () => {
    createSfcResolveSrcOptionsMock.mockClear()

    const state = {
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
      compileOptionsCache: new Map(),
    }
    const pluginCtx = {}
    const configService = {
      platform: 'weapp',
      isDev: true,
      outputExtensions: {},
      weappViteConfig: {},
      relativeOutputPath: () => undefined,
    } as any

    const first = createCompileVueFileOptions(
      {} as any,
      pluginCtx,
      '/project/src/components/card.vue',
      false,
      false,
      configService,
      state,
    )
    const second = createCompileVueFileOptions(
      {} as any,
      pluginCtx,
      '/project/src/components/card.vue',
      false,
      false,
      configService,
      state,
    )

    expect(second).not.toBe(first)
    expect(createSfcResolveSrcOptionsMock).toHaveBeenCalledTimes(2)
  })

  it('passes shared component metadata cache to compile options', () => {
    const componentMetaCache = new Map()
    const options = createCompileVueFileOptions(
      {} as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
        componentMetaCache,
      },
    )

    expect(options.componentMetaCache).toBe(componentMetaCache)
  })

  it('caches auto import tag resolution until service version changes', async () => {
    const autoImportResolve = vi.fn(() => ({ value: { name: 'FooCard', from: '/components/foo-card' } }))
    let version = 1
    const options = createCompileVueFileOptions(
      {
        autoImportService: {
          getVersion: () => version,
          resolve: autoImportResolve,
        },
      } as any,
      {} as any,
      '/project/src/components/card.vue',
      false,
      false,
      {
        platform: 'weapp',
        outputExtensions: {},
        weappViteConfig: {},
        relativeOutputPath: () => undefined,
      } as any,
      {
        reExportResolutionCache: new Map(),
        classStyleRuntimeWarned: { value: false },
        compileOptionsCache: new Map(),
      },
    )

    await options.autoImportTags.resolveUsingComponent('FooCard')
    await options.autoImportTags.resolveUsingComponent('FooCard')
    expect(autoImportResolve).toHaveBeenCalledTimes(1)

    version = 2
    await options.autoImportTags.resolveUsingComponent('FooCard')
    expect(autoImportResolve).toHaveBeenCalledTimes(2)
  })
})

describe('resolveSfcStylePreprocessOptions', () => {
  it('preserves configured Sass options and adds the project node_modules path', () => {
    const result = resolveSfcStylePreprocessOptions({
      cwd: '/project',
      inlineConfig: {
        root: '/project',
        css: {
          preprocessorOptions: {
            scss: {
              additionalData: '$brand-color: red;',
              loadPaths: ['/project/shared-styles'],
            },
          },
        },
      },
    } as any)

    expect(result?.scss).toMatchObject({
      additionalData: '$brand-color: red;',
      loadPaths: ['/project/shared-styles', '/project/node_modules'],
    })
  })
})
