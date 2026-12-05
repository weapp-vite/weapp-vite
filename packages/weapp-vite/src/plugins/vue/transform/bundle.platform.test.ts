import type { OutputBundle } from 'rolldown'
import type { CompilerContext } from '../../../context'
import os from 'node:os'

import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createModuleGraphService } from '../../../moduleGraph'
import { createLogicalEntryId } from '../../../moduleGraph/protocol'
import { createRuntimeState } from '../../../runtime/runtimeState'
import { scanWxml } from '../../../wxml'
import * as wxmlHandleModule from '../../../wxml/handle'
import { collectNativeEntryAssetOwners } from '../../utils/nativeEntryAssetOwners'
import { SCRIPTLESS_COMPONENT_STUB, SLOT_HOST_SCRIPTLESS_COMPONENT_STUB } from '../../utils/scriptlessComponent'
import { emitVueBundleAssets } from './bundle'
import {
  emitAlipayGenericPlaceholderAssets,
  emitAlipayGenericPlaceholderAssetsByBase,
  emitPlatformConfigSideEffects,
  normalizeVueConfigForPlatform,
  normalizeVueTemplateForPlatform,
  prepareNormalizedVueConfigForPlatform,
  preparePlatformConfigAsset,
  resolveAlipayGenericPlaceholderBase,
  resolveVueBundlePlatformAssetOptions,
  resolveVueBundlePlatformOptions,
  shouldEmitAlipayGenericPlaceholder,
} from './bundle/platform'
import { resetEmittedAssetSourceCacheForTest } from './emitAssets'
import { getPlatformLayoutConditionalDirective } from './pageLayout/shared'

const collectFallbackPageEntryIdsMock = vi.hoisted(() => vi.fn(async () => new Set<string>()))
const injectWevuPageFeaturesInJsWithViteResolverMock = vi.hoisted(() => vi.fn(async (_ctx: any, code: string) => ({
  transformed: false,
  code,
})))
const compileJsxFileMock = vi.hoisted(() => vi.fn(async () => ({
  template: '<view/>',
  config: '{}',
  script: 'Page({})',
})))
const pathExistsCachedMock = vi.hoisted(() => vi.fn(async () => false))
const tempDirs: string[] = []

/** 平台 fixture 显式注册其缓存入口，并用逻辑入口图初始化资产归属。 */
async function emitRegisteredVueBundleAssets(bundle: Parameters<typeof emitVueBundleAssets>[0], state: Parameters<typeof emitVueBundleAssets>[1]) {
  const logicalBundle = Object.fromEntries([...state.compilationCache].map(([id, cached], index) => [index, {
    type: 'chunk',
    facadeModuleId: createLogicalEntryId(id, /[\\/]app\.vue$/.test(id) ? 'app' : cached.isPage ? 'page' : 'component'),
    moduleIds: [],
  }])) as OutputBundle
  return emitVueBundleAssets(bundle, { ...state, nativeEntrySources: collectNativeEntryAssetOwners(logicalBundle) })
}

vi.mock('./fallbackEntries', () => ({
  collectFallbackPageEntryIds: collectFallbackPageEntryIdsMock,
}))

vi.mock('./injectPageFeatures', () => ({
  injectWevuPageFeaturesInJsWithViteResolver: injectWevuPageFeaturesInJsWithViteResolverMock,
}))

vi.mock('../../utils/cache', () => ({
  pathExists: pathExistsCachedMock,
}))

vi.mock('wevu/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('wevu/compiler')>()
  return {
    ...actual,
    compileJsxFile: compileJsxFileMock,
  }
})

describe('emitVueBundleAssets platform output', () => {
  beforeEach(() => {
    resetEmittedAssetSourceCacheForTest()
    collectFallbackPageEntryIdsMock.mockResolvedValue(new Set<string>())
    injectWevuPageFeaturesInJsWithViteResolverMock.mockResolvedValue({
      transformed: false,
      code: 'Page({})',
    })
    compileJsxFileMock.mockResolvedValue({
      template: '<view/>',
      config: '{}',
      script: 'Page({})',
    })
    pathExistsCachedMock.mockResolvedValue(false)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    while (tempDirs.length) {
      const dir = tempDirs.pop()
      if (dir) {
        await fs.remove(dir)
      }
    }
  })

  async function createTempProject() {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-layout-bundle-'))
    tempDirs.push(dir)
    return dir
  }

  it('registers emitted slot fallback wrapper locally when app json is available', async () => {
    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => p.replace('/project/src/', ''),
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const filePath = '/project/src/components/Forwarder/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<Child><weapp-slot-wrapper slot="header"><slot /></weapp-slot-wrapper></Child>',
            config: JSON.stringify({
              component: true,
            }),
            script: 'Component({})',
            slotFallbackWrapperComponent: {
              tagName: 'weapp-slot-wrapper',
              componentBase: 'weapp_vite_internal/slot-wrapper/index',
              template: '<slot></slot>',
              script: 'Component({options:{virtualHost:true,multipleSlots:true}})',
              config: {
                component: true,
              },
            },
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {
      'app.json': {
        type: 'asset',
        fileName: 'app.json',
        source: JSON.stringify({
          pages: ['pages/index/index'],
        }),
      },
    }

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedAssets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      emittedAssets.set(asset.fileName, String(asset.source))
    }

    expect(JSON.parse(bundle['app.json'].source)).toEqual({
      pages: ['pages/index/index'],
    })
    expect(emittedAssets.get('weapp_vite_internal/slot-wrapper/index.wxml')).toBe('<slot></slot>')
    expect(JSON.parse(emittedAssets.get('weapp_vite_internal/slot-wrapper/index.json')!)).toEqual({
      component: true,
    })
    expect(emittedAssets.get('weapp_vite_internal/slot-wrapper/index.js')).toContain('virtualHost:true')

    const componentJson = JSON.parse(emittedAssets.get('components/Forwarder/index.json')!)
    expect(componentJson.usingComponents?.['weapp-slot-wrapper']).toBe('/weapp_vite_internal/slot-wrapper/index')
  })

  it('registers emitted slot fallback wrapper locally when app json is unavailable', async () => {
    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => p.replace('/project/src/', ''),
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const compilationCache = new Map([
      [
        '/project/src/components/ForwarderA/index.vue',
        {
          result: {
            template: '<Child><weapp-slot-wrapper slot="header"><slot /></weapp-slot-wrapper></Child>',
            config: JSON.stringify({
              component: true,
            }),
            script: 'Component({})',
            slotFallbackWrapperComponent: {
              tagName: 'weapp-slot-wrapper',
              componentBase: 'weapp_vite_internal/slot-wrapper/index',
              template: '<slot></slot>',
              script: 'Component({options:{virtualHost:true,multipleSlots:true}})',
              config: {
                component: true,
              },
            },
          },
          isPage: false,
        },
      ],
      [
        '/project/src/components/ForwarderB/index.vue',
        {
          result: {
            template: '<Child><weapp-slot-wrapper slot="header"><slot /></weapp-slot-wrapper></Child>',
            config: JSON.stringify({
              component: true,
            }),
            script: 'Component({})',
            slotFallbackWrapperComponent: {
              tagName: 'weapp-slot-wrapper',
              componentBase: 'weapp_vite_internal/slot-wrapper/index',
              template: '<slot></slot>',
              script: 'Component({options:{virtualHost:true,multipleSlots:true}})',
              config: {
                component: true,
              },
            },
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedAssets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      emittedAssets.set(asset.fileName, String(asset.source))
    }

    const forwarderAJson = JSON.parse(emittedAssets.get('components/ForwarderA/index.json')!)
    const forwarderBJson = JSON.parse(emittedAssets.get('components/ForwarderB/index.json')!)
    expect(forwarderAJson.usingComponents?.['weapp-slot-wrapper']).toBe('/weapp_vite_internal/slot-wrapper/index')
    expect(forwarderBJson.usingComponents?.['weapp-slot-wrapper']).toBe('/weapp_vite_internal/slot-wrapper/index')
    expect(emitFile.mock.calls.filter(call => call[0]?.fileName === 'weapp_vite_internal/slot-wrapper/index.js')).toHaveLength(1)
  })

  it('returns original config/template when direct platform helpers hit fallback branches', () => {
    expect(resolveVueBundlePlatformAssetOptions({
      configService: undefined,
      templateExtension: 'wxml',
    })).toEqual({
      platform: 'weapp',
      templateExtension: 'wxml',
      scriptModuleExtension: undefined,
      dependencies: undefined,
      alipayNpmMode: undefined,
    })
    expect(resolveVueBundlePlatformAssetOptions({
      configService: {
        platform: 'alipay',
        packageJson: {
          dependencies: {
            dayjs: '^1.0.0',
          },
        },
        weappViteConfig: {
          npm: {
            alipayNpmMode: 'node_modules',
          },
        },
      } as any,
      templateExtension: 'axml',
      scriptModuleExtension: 'sjs',
    })).toEqual({
      platform: 'alipay',
      templateExtension: 'axml',
      scriptModuleExtension: 'sjs',
      dependencies: {
        dayjs: '^1.0.0',
      },
      alipayNpmMode: 'node_modules',
    })
    expect(resolveVueBundlePlatformOptions({
      platform: 'weapp',
      scriptModuleExtension: 'sjs',
    })).toEqual({
      normalizeUsingComponents: false,
      normalizeTemplate: false,
      emitGenericPlaceholder: false,
      scriptModuleTag: undefined,
    })
    expect(resolveVueBundlePlatformOptions({
      platform: 'alipay',
      scriptModuleExtension: 'sjs',
    })).toEqual({
      normalizeUsingComponents: true,
      normalizeTemplate: true,
      emitGenericPlaceholder: true,
      scriptModuleTag: 'import-sjs',
    })
    expect(normalizeVueConfigForPlatform(undefined, {
      platform: 'alipay',
    })).toBeUndefined()

    expect(normalizeVueConfigForPlatform('[]', {
      platform: 'alipay',
    })).toBe('[]')

    expect(normalizeVueTemplateForPlatform('<view', {
      platform: 'alipay',
      templateExtension: 'axml',
      scriptModuleExtension: 'sjs',
    })).toBe('<view')
  })

  it('preserves ordinary comments while applying mandatory conditional and platform normalization', () => {
    const template = `
<!-- keep <view> &amp; {{ raw }} -->
<!-- #ifdef weapp -->
<view>WeChat only</view>
<!-- #endif -->
<!-- #ifdef alipay -->
<MyCard wx:if="{{ready}}" bindtap="onTap" />
<!-- #endif -->
<import src="./shared.wxml" />
    `.trim()

    const result = normalizeVueTemplateForPlatform(template, {
      platform: 'alipay',
      templateExtension: 'axml',
      scriptModuleExtension: 'sjs',
    })

    expect(result).toContain('<!-- keep <view> &amp; {{ raw }} -->')
    expect(result).not.toContain('WeChat only')
    expect(result).toContain('<my-card a:if="{{ready}}" onTap="onTap" />')
    expect(result).toContain('<import src="./shared.axml" />')
  })

  it('returns original template when wxml normalization throws internally', () => {
    const handleSpy = vi.spyOn(wxmlHandleModule, 'handleWxml').mockImplementationOnce(() => {
      throw new Error('normalize failed')
    })

    expect(normalizeVueTemplateForPlatform('<view />', {
      platform: 'alipay',
      templateExtension: 'axml',
      scriptModuleExtension: 'sjs',
    })).toBe('<view />')

    handleSpy.mockRestore()
  })

  it('returns early when placeholder config is array-shaped or platform is unsupported', () => {
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    emitAlipayGenericPlaceholderAssets(
      { emitFile },
      bundle,
      'components/demo/index',
      JSON.stringify([]),
      {
        wxml: 'axml',
        json: 'json',
        js: 'js',
      },
      'alipay',
    )

    emitAlipayGenericPlaceholderAssets(
      { emitFile },
      bundle,
      'components/demo/index',
      JSON.stringify({
        componentGenerics: {
          slotA: true,
        },
      }),
      {
        wxml: 'axml',
        json: 'json',
        js: 'js',
      },
      'weapp',
    )

    expect(emitFile).not.toHaveBeenCalled()
  })

  it('resolves generic placeholder base from the current entry directory', () => {
    expect(resolveAlipayGenericPlaceholderBase('components/direct/index'))
      .toBe('components/direct/__weapp_vite_generic_component')
    expect(resolveAlipayGenericPlaceholderBase('index'))
      .toBe('__weapp_vite_generic_component')
  })

  it('detects whether alipay generic placeholder assets should be emitted', () => {
    expect(shouldEmitAlipayGenericPlaceholder(undefined)).toBe(false)
    expect(shouldEmitAlipayGenericPlaceholder('[]')).toBe(false)
    expect(shouldEmitAlipayGenericPlaceholder('{')).toBe(false)
    expect(shouldEmitAlipayGenericPlaceholder(JSON.stringify({
      componentGenerics: {
        slotA: {},
      },
    }))).toBe(false)
    expect(shouldEmitAlipayGenericPlaceholder(JSON.stringify({
      componentGenerics: {
        slotA: true,
      },
    }))).toBe(true)
    expect(shouldEmitAlipayGenericPlaceholder(JSON.stringify({
      componentGenerics: {
        slotA: {
          default: './__weapp_vite_generic_component',
        },
      },
    }))).toBe(true)
  })

  it('prepares normalized vue config through the shared platform helper', () => {
    expect(prepareNormalizedVueConfigForPlatform({
      config: JSON.stringify({
        usingComponents: {
          capsule: 'demo',
        },
      }),
      platform: 'weapp',
    })).toBe(JSON.stringify({
      usingComponents: {
        capsule: 'demo',
      },
    }))
  })

  it('emits placeholder assets from a resolved placeholder base', () => {
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    emitAlipayGenericPlaceholderAssetsByBase(
      { emitFile },
      bundle,
      'components/direct/__weapp_vite_generic_component',
      {
        wxml: 'axml',
        json: 'json',
        js: 'js',
      },
    )

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.axml')
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.json')
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.js')
  })

  it('emits platform config side effects through the shared helper', () => {
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    emitPlatformConfigSideEffects(bundle, {
      pluginCtx: { emitFile },
      relativeBase: 'components/direct/index',
      config: JSON.stringify({
        componentGenerics: {
          slotA: true,
        },
      }),
      outputExtensions: {
        wxml: 'axml',
        json: 'json',
        js: 'js',
      },
      platform: 'alipay',
    })

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.axml')
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.json')
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.js')
  })

  it('emits placeholder assets when direct helper sees boolean componentGenerics', () => {
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    emitAlipayGenericPlaceholderAssets(
      { emitFile },
      bundle,
      'components/direct/index',
      JSON.stringify({
        componentGenerics: {
          slotA: true,
        },
      }),
      {
        wxml: 'axml',
        json: 'json',
        js: 'js',
      },
      'alipay',
    )

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.axml')
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.js')
  })

  it('prepares normalized config and placeholder assets through shared platform helper', () => {
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    const normalizedConfig = preparePlatformConfigAsset(bundle, {
      pluginCtx: { emitFile },
      relativeBase: 'components/direct/index',
      config: JSON.stringify({
        componentGenerics: {
          slotA: true,
        },
        usingComponents: {
          capsule: 'demo',
        },
      }),
      outputExtensions: {
        wxml: 'axml',
        json: 'json',
        js: 'js',
      },
      platform: 'alipay',
    })

    expect(normalizedConfig).toContain('"componentGenerics"')
    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.axml')
    expect(emittedFiles).toContain('components/direct/__weapp_vite_generic_component.js')
  })

  it('uses platform output extensions for template, json, and wxs assets', async () => {
    const configService = {
      isDev: false,
      platform: 'alipay',
      outputExtensions: {
        wxml: 'axml',
        wxss: 'acss',
        wxs: 'sjs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
        vue: {
          template: {
            classStyleWxsShared: true,
          },
        },
      },
      relativeOutputPath: (p: string) => {
        return p.replace('/project/src/', '')
      },
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const scanService = {
      independentSubPackageMap: new Map(),
    } as unknown as CompilerContext['scanService']

    const ctx = {
      configService,
      scanService,
    } as CompilerContext

    const filePath = '/project/src/pages/index/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view/>',
            config: '{}',
            classStyleWxs: true,
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('pages/index/index.axml')
    expect(emittedFiles).toContain('pages/index/index.json')
    expect(emittedFiles).toContain('__weapp_vite_class_style.sjs')
  })

  it('normalizes pascal-case template tags for alipay output', async () => {
    const configService = {
      isDev: false,
      platform: 'alipay',
      outputExtensions: {
        wxml: 'axml',
        wxss: 'acss',
        wxs: 'sjs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => {
        return p.replace('/project/src/', '')
      },
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const scanService = {
      independentSubPackageMap: new Map(),
    } as unknown as CompilerContext['scanService']

    const ctx = {
      configService,
      scanService,
    } as CompilerContext

    const filePath = '/project/src/pages/ability/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view><SectionTitle title="系统信息" /></view>',
            config: '{}',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const templateAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'pages/ability/index.axml')

    expect(templateAsset?.source).toContain('<section-title title="系统信息" />')
    expect(templateAsset?.source).not.toContain('<SectionTitle')
  })

  it('registers vue template tokens for wxs deps in self-closing and non-self-closing forms', async () => {
    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => {
        return p.replace('/project/src/', '')
      },
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const scanService = {
      independentSubPackageMap: new Map(),
    } as unknown as CompilerContext['scanService']

    const tokenMap = new Map()
    const analyze = vi.fn((template: string) => {
      return scanWxml(template, { platform: 'weapp' })
    })

    const ctx = {
      configService,
      scanService,
      wxmlService: {
        analyze,
        tokenMap,
        setWxmlComponentsMap: vi.fn(),
      },
    } as unknown as CompilerContext

    const filePath = '/project/src/components/coupon-card/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view><wxs src="./self.wxs" module="self" /><wxs src="./normal.wxs" module="normal"></wxs></view>',
            config: '{}',
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    expect(analyze).toHaveBeenCalledTimes(1)
    const token = tokenMap.get(filePath)
    const depValues = token?.deps?.map((dep: { value: string }) => dep.value) ?? []
    expect(depValues).toEqual(['./self.wxs', './normal.wxs'])
  })

  it('normalizes vue json usingComponents paths for alipay output', async () => {
    const configService = {
      isDev: false,
      platform: 'alipay',
      packageJson: {
        dependencies: {
          'tdesign-miniprogram': '^1.12.3',
        },
      },
      outputExtensions: {
        wxml: 'axml',
        wxss: 'acss',
        wxs: 'sjs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => {
        return p.replace('/project/src/', '')
      },
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const scanService = {
      independentSubPackageMap: new Map(),
    } as unknown as CompilerContext['scanService']

    const ctx = {
      configService,
      scanService,
      wxmlService: {
        analyze: () => ({ components: {} }),
      },
      autoImportService: {
        resolve: () => undefined,
      },
    } as CompilerContext

    const filePath = '/project/src/pages/index/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view/>',
            config: JSON.stringify({
              usingComponents: {
                't-button': 'tdesign-miniprogram/button/button',
                'KpiBoard': '/components/KpiBoard/index',
              },
            }),
            scopedSlotComponents: [
              {
                id: 'items-0',
                componentName: 'ScopedSlotDemo',
                template: '<view/>',
              },
            ],
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const jsonAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'pages/index/index.json')

    expect(jsonAsset?.source).toContain('"t-button": "/node_modules/tdesign-miniprogram/button/button"')
    expect(jsonAsset?.source).toContain('\"kpi-board\": \"/components/KpiBoard/index\"')

    const scopedSlotJsonAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'pages/index/index.__scoped-slot-items-0.json')

    expect(scopedSlotJsonAsset?.source).not.toContain('\"t-button\": \"/node_modules/tdesign-miniprogram/button/button\"')
  })

  it('emits alipay generic placeholder component when componentGenerics exists', async () => {
    const configService = {
      isDev: false,
      platform: 'alipay',
      outputExtensions: {
        wxml: 'axml',
        wxss: 'acss',
        wxs: 'sjs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => {
        return p.replace('/project/src/', '')
      },
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const scanService = {
      independentSubPackageMap: new Map(),
    } as unknown as CompilerContext['scanService']

    const ctx = {
      configService,
      scanService,
    } as CompilerContext

    const filePath = '/project/src/components/KpiBoard/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view/>',
            config: JSON.stringify({
              component: true,
              componentGenerics: {
                'scoped-slots-items': true,
              },
            }),
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('components/KpiBoard/__weapp_vite_generic_component.axml')
    expect(emittedFiles).toContain('components/KpiBoard/__weapp_vite_generic_component.json')
    expect(emittedFiles).toContain('components/KpiBoard/__weapp_vite_generic_component.js')

    const jsonAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'components/KpiBoard/index.json')

    expect(jsonAsset?.source).toContain('"default": "./__weapp_vite_generic_component"')
  })

  it('emits weapp scoped slot generic placeholder component for internal componentGenerics', async () => {
    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => {
        return p.replace('/project/src/', '')
      },
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const scanService = {
      independentSubPackageMap: new Map(),
    } as unknown as CompilerContext['scanService']

    const ctx = {
      configService,
      scanService,
    } as CompilerContext

    const filePath = '/project/src/components/KpiBoard/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<slot /><scoped-slots-items wx:if="{{__wvSlotOwnerId}}" />',
            config: JSON.stringify({
              component: true,
              componentGenerics: {
                'scoped-slots-items': true,
                'item': true,
              },
            }),
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('components/KpiBoard/__weapp_vite_scoped_slot_generic_component.wxml')
    expect(emittedFiles).toContain('components/KpiBoard/__weapp_vite_scoped_slot_generic_component.json')
    expect(emittedFiles).toContain('components/KpiBoard/__weapp_vite_scoped_slot_generic_component.js')

    const templateAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'components/KpiBoard/__weapp_vite_scoped_slot_generic_component.wxml')
    expect(templateAsset?.source).toBe('<view wx:if="{{false}}" />')
    const placeholderJsonAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'components/KpiBoard/__weapp_vite_scoped_slot_generic_component.json')
    expect(placeholderJsonAsset?.source).toContain('"virtualHost": true')

    const jsonAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'components/KpiBoard/index.json')

    expect(jsonAsset?.source).toContain('"default": "./__weapp_vite_scoped_slot_generic_component"')
    expect(jsonAsset?.source).toContain('"item": true')
  })

  it('recompiles cached jsx entries in dev mode and updates transformed page script', async () => {
    vi.spyOn(fs, 'readFile').mockResolvedValue(`
export default {
  setup() {
    return () => <view>new jsx source</view>
  },
}
` as never)
    injectWevuPageFeaturesInJsWithViteResolverMock.mockResolvedValueOnce({
      transformed: true,
      code: '/* injected page */',
    })

    const configService = {
      isDev: true,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => p.replace('/project/src/', ''),
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      runtimeState: createRuntimeState(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const filePath = '/project/src/pages/dev/index.jsx'
    const cached = {
      source: 'old jsx source',
      result: {
        template: '<view/>',
        config: '{}',
        script: 'Page({ old: true })',
      },
      isPage: true,
    }
    const compilationCache = new Map([[filePath, cached]])
    const emitFile = vi.fn()
    const addWatchFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    expect(addWatchFile).not.toHaveBeenCalled()
    expect(compileJsxFileMock).toHaveBeenCalledTimes(1)
    expect(cached.source).toContain('new jsx source')
    expect(cached.result.script).toBe('/* injected page */')
  })

  it('handles invalid alipay config/template inputs without crashing', async () => {
    const configService = {
      isDev: false,
      platform: 'alipay',
      outputExtensions: {
        wxml: 'axml',
        wxss: 'acss',
        wxs: 'sjs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => p.replace('/project/src/', ''),
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const filePath = '/project/src/pages/bad/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view',
            config: '{ broken json }',
          },
          isPage: true,
        },
      ],
    ])
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const templateAsset = emitFile.mock.calls
      .map(call => call[0])
      .find(asset => asset?.fileName === 'pages/bad/index.axml')
    expect(templateAsset?.source).toBe('<view')
  })

  it('skips generic placeholder emission for unsupported componentGenerics values', async () => {
    const configService = {
      isDev: false,
      platform: 'alipay',
      outputExtensions: {
        wxml: 'axml',
        wxss: 'acss',
        wxs: 'sjs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => p.replace('/project/src/', ''),
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const filePath = '/project/src/components/NoGeneric/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view/>',
            config: JSON.stringify({
              component: true,
              componentGenerics: {
                slotA: 'unsupported',
              },
            }),
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}
    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles.some((name: string) => name?.includes('__weapp_vite_generic_component'))).toBe(false)
  })

  it('updates existing alipay placeholder script asset when source differs', async () => {
    const configService = {
      isDev: false,
      platform: 'alipay',
      outputExtensions: {
        wxml: 'axml',
        wxss: 'acss',
        wxs: 'sjs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => p.replace('/project/src/', ''),
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const filePath = '/project/src/components/Updater/index.vue'
    const compilationCache = new Map([
      [
        filePath,
        {
          result: {
            template: '<view/>',
            config: JSON.stringify({
              component: true,
              componentGenerics: {
                slotA: true,
              },
            }),
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {
      'components/Updater/__weapp_vite_generic_component.js': {
        type: 'asset',
        source: 'old source',
      },
    }

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    expect(bundle['components/Updater/__weapp_vite_generic_component.js'].source).toBe(SCRIPTLESS_COMPONENT_STUB)
  })

  it('emits class-style wxs in fallback page compilation flow', async () => {
    vi.spyOn(fs, 'readFile').mockResolvedValue('export default () => <view />' as never)
    collectFallbackPageEntryIdsMock.mockResolvedValueOnce(new Set(['pages/fallback/index']))
    pathExistsCachedMock.mockImplementation(async (candidate: string) => candidate.endsWith('.jsx'))
    compileJsxFileMock.mockResolvedValueOnce({
      template: '<view/>',
      config: '{}',
      classStyleWxs: true,
      style: '.page{}',
    } as any)

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
        vue: {
          template: {
            classStyleWxsShared: true,
          },
        },
      },
      relativeOutputPath: (p: string) => p.replace('/project/src/', ''),
      absoluteSrcRoot: '/project/src',
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}
    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache: new Map(),
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedFiles = emitFile.mock.calls.map(call => call[0]?.fileName)
    expect(emittedFiles).toContain('__weapp_vite_class_style.wxs')
  })

  it('emits compiler-wrapped page templates for default and named vue layouts', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    await fs.ensureDir(path.join(srcRoot, 'layouts'))
    await fs.writeFile(path.join(srcRoot, 'layouts', 'default.vue'), '<template><slot /></template>', 'utf8')
    await fs.writeFile(path.join(srcRoot, 'layouts', 'admin.vue'), '<template><slot /></template>', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const defaultPage = path.join(srcRoot, 'pages', 'layouts', 'default-demo', 'index.vue')
    const adminPage = path.join(srcRoot, 'pages', 'layouts', 'admin-demo', 'index.vue')
    const noLayoutPage = path.join(srcRoot, 'pages', 'layouts', 'no-layout-demo', 'index.vue')

    const compilationCache = new Map([
      [
        defaultPage,
        {
          source: '<template><view>default page</view></template>',
          result: {
            template: '<weapp-layout-default __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><view>default page</view></weapp-layout-default>',
            config: JSON.stringify({
              navigationBarTitleText: 'default',
              usingComponents: {
                'weapp-layout-default': '/layouts/default',
              },
            }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
      [
        adminPage,
        {
          source: '<script setup>const layoutTitle = computed(() => \'Dashboard\'); definePageMeta({ layout: { name: \'admin\', props: { sidebar: true, title: layoutTitle.value } } })</script><template><view>admin page</view></template>',
          result: {
            template: '<weapp-layout-admin __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" sidebar="{{true}}" title="{{__wv_layout_bind_title}}"><view>admin page</view></weapp-layout-admin>',
            config: JSON.stringify({
              navigationBarTitleText: 'admin',
              usingComponents: {
                'weapp-layout-admin': '/layouts/admin',
              },
            }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
      [
        noLayoutPage,
        {
          source: '<script setup>definePageMeta({ layout: false })</script><template><view>plain page</view></template>',
          result: {
            template: '<view>plain page</view>',
            config: JSON.stringify({ navigationBarTitleText: 'plain' }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const assets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      assets.set(asset.fileName, String(asset.source))
    }

    expect(assets.get('pages/layouts/default-demo/index.wxml')).toContain('<weapp-layout-default __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}">')
    expect(assets.get('pages/layouts/admin-demo/index.wxml')).toContain('<weapp-layout-admin __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" sidebar="{{true}}" title="{{__wv_layout_bind_title}}">')
    expect(assets.get('pages/layouts/no-layout-demo/index.wxml')).toBe('<view>plain page</view>')

    expect(JSON.parse(assets.get('pages/layouts/default-demo/index.json')!)).toEqual({
      navigationBarTitleText: 'default',
      usingComponents: {
        'weapp-layout-default': '/layouts/default',
      },
    })
    expect(JSON.parse(assets.get('pages/layouts/admin-demo/index.json')!)).toEqual({
      navigationBarTitleText: 'admin',
      usingComponents: {
        'weapp-layout-admin': '/layouts/admin',
      },
    })
    expect(JSON.parse(assets.get('pages/layouts/no-layout-demo/index.json')!)).toEqual({
      navigationBarTitleText: 'plain',
    })
  })

  it('emits compiler-wrapped app shell pages without emitting app.wxml', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    await fs.ensureDir(path.join(srcRoot, 'layouts'))
    await fs.writeFile(path.join(srcRoot, 'layouts', 'default.vue'), '<template><slot /></template>', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p).replace(/\\/g, '/'),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const appFile = path.join(srcRoot, 'app.vue')
    const pageFile = path.join(srcRoot, 'pages', 'app-shell', 'index.vue')
    const noLayoutPageFile = path.join(srcRoot, 'pages', 'app-shell-no-layout', 'index.vue')

    const compilationCache = new Map([
      [
        appFile,
        {
          source: '<template><view class="app-shell"><slot /></view></template><style>.app-shell{min-height:100vh}</style>',
          result: {
            template: '<view class="app-shell"><slot /></view>',
            style: '.app-shell{min-height:100vh}',
            config: JSON.stringify({ pages: ['pages/app-shell/index'] }),
            script: 'createApp({})',
          },
          isPage: false,
        },
      ],
      [
        pageFile,
        {
          source: '<template><view>page content</view></template>',
          result: {
            template: '<weapp-app-shell __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><weapp-layout-default __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><view>page content</view></weapp-layout-default></weapp-app-shell>',
            config: JSON.stringify({
              navigationBarTitleText: 'shell',
              usingComponents: {
                'weapp-app-shell': '/__weapp_vite_app_shell',
                'weapp-layout-default': '/layouts/default',
              },
            }),
            script: 'Page({})',
          },
          isPage: true,
        },
      ],
      [
        noLayoutPageFile,
        {
          source: '<script setup>definePageMeta({ layout: false })</script><template><view>plain content</view></template>',
          result: {
            template: '<weapp-app-shell __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><view>plain content</view></weapp-app-shell>',
            config: JSON.stringify({
              navigationBarTitleText: 'plain',
              usingComponents: {
                'weapp-app-shell': '/__weapp_vite_app_shell',
              },
            }),
            script: 'Page({})',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const assets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      assets.set(asset.fileName, String(asset.source))
    }

    expect(assets.has('app.wxml')).toBe(false)
    expect(assets.get('__weapp_vite_app_shell.wxml')).toBe('<view class="app-shell"><slot /></view>')
    expect(assets.has('__weapp_vite_app_shell.wxss')).toBe(false)
    expect(JSON.parse(assets.get('__weapp_vite_app_shell.json')!)).toEqual({
      component: true,
      styleIsolation: 'apply-shared',
    })
    expect(assets.get('__weapp_vite_app_shell.js')).toBe(SLOT_HOST_SCRIPTLESS_COMPONENT_STUB)
    expect(assets.get('pages/app-shell/index.wxml')).toBe('<weapp-app-shell __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><weapp-layout-default __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><view>page content</view></weapp-layout-default></weapp-app-shell>')
    expect(assets.get('pages/app-shell-no-layout/index.wxml')).toBe('<weapp-app-shell __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><view>plain content</view></weapp-app-shell>')
    expect(JSON.parse(assets.get('pages/app-shell/index.json')!)).toEqual({
      navigationBarTitleText: 'shell',
      usingComponents: {
        'weapp-layout-default': '/layouts/default',
        'weapp-app-shell': '/__weapp_vite_app_shell',
      },
    })
    expect(JSON.parse(assets.get('pages/app-shell-no-layout/index.json')!)).toEqual({
      navigationBarTitleText: 'plain',
      usingComponents: {
        'weapp-app-shell': '/__weapp_vite_app_shell',
      },
    })
  })

  it('throws when app.vue template has no default slot', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p).replace(/\\/g, '/'),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const appFile = path.join(srcRoot, 'app.vue')
    await expect(emitRegisteredVueBundleAssets({}, {
      ctx: {
        configService,
        scanService: {
          independentSubPackageMap: new Map(),
        },
      } as CompilerContext,
      pluginCtx: { emitFile: vi.fn(), addWatchFile: vi.fn() },
      compilationCache: new Map([
        [
          appFile,
          {
            source: '<template><view class="app-shell" /></template>',
            result: {
              template: '<view class="app-shell" />',
              config: JSON.stringify({ pages: [] }),
              script: 'createApp({})',
            },
            isPage: false,
          },
        ],
      ]),
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })).rejects.toThrow(`${appFile} 中 app.vue <template> 必须包含默认 <slot />`)
  })

  it('throws when a page layout template has no default slot', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const layoutFile = path.join(srcRoot, 'layouts', 'default.vue')
    await fs.ensureDir(path.dirname(layoutFile))
    await fs.writeFile(layoutFile, '<template><view class="layout-only" /></template>', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p).replace(/\\/g, '/'),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const pageFile = path.join(srcRoot, 'pages', 'layout-no-slot', 'index.vue')
    await expect(emitRegisteredVueBundleAssets({}, {
      ctx: {
        configService,
        moduleGraphService: createModuleGraphService(),
        scanService: {
          independentSubPackageMap: new Map(),
        },
      } as CompilerContext,
      pluginCtx: { emitFile: vi.fn(), addWatchFile: vi.fn() },
      compilationCache: new Map([
        [
          pageFile,
          {
            source: '<template><view>page content</view></template>',
            result: {
              template: '<view>page content</view>',
              config: JSON.stringify({ navigationBarTitleText: 'layout' }),
              script: 'Page({})',
            },
            isPage: true,
          },
        ],
      ]),
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })).rejects.toThrow(`${layoutFile} 对应的 layout template 必须包含默认 <slot />`)
  })

  it('emits a js stub for scriptless vue layouts required by page wrappers', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    await fs.ensureDir(path.join(srcRoot, 'layouts'))
    await fs.writeFile(path.join(srcRoot, 'layouts', 'default.vue'), '<template><slot /></template>', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p).replace(/\\/g, '/'),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const scanService = {
      independentSubPackageMap: new Map(),
    } as unknown as CompilerContext['scanService']

    const ctx = {
      configService,
      scanService,
    } as CompilerContext

    const layoutFile = path.join(srcRoot, 'layouts', 'default.vue')
    const compilationCache = new Map([
      [
        layoutFile,
        {
          source: '<template><slot /></template>',
          result: {
            template: '<view><slot /></view>',
            config: JSON.stringify({ component: true }),
          },
          isPage: false,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const assets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      assets.set(asset.fileName, String(asset.source))
    }

    expect(assets.get('layouts/default.wxml')).toBe('<view><slot /></view>')
    expect(JSON.parse(assets.get('layouts/default.json')!)).toEqual({
      component: true,
    })
    expect(assets.get('layouts/default.js')).toBe(SCRIPTLESS_COMPONENT_STUB)
  })

  it('registers routeRules layout defaults for compiler-wrapped pages', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    await fs.ensureDir(path.join(srcRoot, 'layouts'))
    await fs.writeFile(path.join(srcRoot, 'layouts', 'dashboard.vue'), '<template><slot /></template>', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
        routeRules: {
          '/dashboard': {
            appLayout: {
              name: 'dashboard',
              props: {
                title: 'Rule Layout',
              },
            },
          },
        },
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const routeRulePage = path.join(srcRoot, 'pages', 'dashboard', 'index.vue')
    const compilationCache = new Map([
      [
        routeRulePage,
        {
          source: '<template><view>rule page</view></template>',
          result: {
            template: '<weapp-layout-dashboard __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" title="Rule Layout"><view>rule page</view></weapp-layout-dashboard>',
            config: JSON.stringify({
              navigationBarTitleText: 'route-rule',
              usingComponents: {
                'weapp-layout-dashboard': '/layouts/dashboard',
              },
            }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const assets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      assets.set(asset.fileName, String(asset.source))
    }

    expect(assets.get('pages/dashboard/index.wxml')).toContain('<weapp-layout-dashboard __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" title="Rule Layout">')
    expect(JSON.parse(assets.get('pages/dashboard/index.json')!)).toEqual({
      navigationBarTitleText: 'route-rule',
      usingComponents: {
        'weapp-layout-dashboard': '/layouts/dashboard',
      },
    })
  })

  it('registers the most specific routeRules layout for compiler-wrapped pages', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    await fs.ensureDir(path.join(srcRoot, 'layouts'))
    await fs.writeFile(path.join(srcRoot, 'layouts', 'dashboard.vue'), '<template><slot /></template>', 'utf8')
    await fs.writeFile(path.join(srcRoot, 'layouts', 'admin.vue'), '<template><slot /></template>', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
        routeRules: {
          '/dashboard/**': { appLayout: 'dashboard' },
          '/dashboard/settings': { appLayout: 'admin' },
        },
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const settingsPage = path.join(srcRoot, 'pages', 'dashboard', 'settings', 'index.vue')
    const compilationCache = new Map([
      [
        settingsPage,
        {
          source: '<template><view>settings page</view></template>',
          result: {
            template: '<weapp-layout-admin __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"><view>settings page</view></weapp-layout-admin>',
            config: JSON.stringify({
              navigationBarTitleText: 'settings',
              usingComponents: {
                'weapp-layout-admin': '/layouts/admin',
              },
            }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const assets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      assets.set(asset.fileName, String(asset.source))
    }

    expect(assets.get('pages/dashboard/settings/index.wxml')).toContain('<weapp-layout-admin __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}">')
    expect(JSON.parse(assets.get('pages/dashboard/settings/index.json')!)).toEqual({
      navigationBarTitleText: 'settings',
      usingComponents: {
        'weapp-layout-admin': '/layouts/admin',
      },
    })
  })

  it('emits compiler-generated dynamic layout branches for setPageLayout', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    await fs.ensureDir(path.join(srcRoot, 'layouts'))
    await fs.writeFile(path.join(srcRoot, 'layouts', 'admin.vue'), '<template><slot /></template>', 'utf8')
    await fs.writeFile(path.join(srcRoot, 'layouts', 'dashboard.vue'), '<template><slot /></template>', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      moduleGraphService: createModuleGraphService(),
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const dynamicPage = path.join(srcRoot, 'pages', 'dynamic-layout', 'index.vue')
    const compilationCache = new Map([
      [
        dynamicPage,
        {
          source: '<script setup>import { setPageLayout } from \'wevu\'; setPageLayout(\'dashboard\', { title: dynamicTitle.value, sidebar: true })</script><template><view>dynamic page</view></template>',
          result: {
            template: '<block wx:if="{{__wv_page_layout_name === \'admin\'}}"><weapp-layout-admin __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" sidebar="{{(__wv_page_layout_props&&__wv_page_layout_props.sidebar)}}" title="{{(__wv_page_layout_props&&__wv_page_layout_props.title)}}"><view>dynamic page</view></weapp-layout-admin></block><block wx:elif="{{__wv_page_layout_name === \'dashboard\'}}"><weapp-layout-dashboard __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" sidebar="{{(__wv_page_layout_props&&__wv_page_layout_props.sidebar)}}" title="{{(__wv_page_layout_props&&__wv_page_layout_props.title)}}"><view>dynamic page</view></weapp-layout-dashboard></block><block wx:else><view>dynamic page</view></block>',
            config: JSON.stringify({
              navigationBarTitleText: 'dynamic',
              usingComponents: {
                'weapp-layout-admin': '/layouts/admin',
                'weapp-layout-dashboard': '/layouts/dashboard',
              },
            }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const assets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      assets.set(asset.fileName, String(asset.source))
    }

    const template = assets.get('pages/dynamic-layout/index.wxml')!
    expect(template).toContain(`${getPlatformLayoutConditionalDirective(0, 'weapp')}="{{__wv_page_layout_name === 'admin'}}"`)
    expect(template).toContain(`${getPlatformLayoutConditionalDirective(1, 'weapp')}="{{__wv_page_layout_name === 'dashboard'}}"`)
    expect(template).toContain('<weapp-layout-dashboard __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" sidebar="{{(__wv_page_layout_props&&__wv_page_layout_props.sidebar)}}" title="{{(__wv_page_layout_props&&__wv_page_layout_props.title)}}">')
    expect(template).toContain(`title="{{(__wv_page_layout_props&&__wv_page_layout_props.title)}}"`)
    expect(template).toContain(`sidebar="{{(__wv_page_layout_props&&__wv_page_layout_props.sidebar)}}"`)
    expect(JSON.parse(assets.get('pages/dynamic-layout/index.json')!)).toEqual({
      navigationBarTitleText: 'dynamic',
      usingComponents: {
        'weapp-layout-admin': '/layouts/admin',
        'weapp-layout-dashboard': '/layouts/dashboard',
      },
    })
  })

  it('emits native layout assets when a page selects a native layout', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const nativeLayoutBase = path.join(srcRoot, 'layouts', 'native-shell', 'index')

    await fs.ensureDir(path.dirname(nativeLayoutBase))
    await fs.writeFile(`${nativeLayoutBase}.json`, JSON.stringify({ component: true }, null, 2), 'utf8')
    await fs.writeFile(`${nativeLayoutBase}.wxml`, '<view class="shell"><slot /></view>', 'utf8')
    await fs.writeFile(`${nativeLayoutBase}.wxss`, '.shell { color: #1677ff; }', 'utf8')
    await fs.writeFile(`${nativeLayoutBase}.js`, 'Component({})', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const nativePage = path.join(srcRoot, 'pages', 'layouts', 'native-demo', 'index.vue')
    const compilationCache = new Map([
      [
        nativePage,
        {
          source: '<script setup>const layoutTitle = computed(() => \'Native Dashboard\'); definePageMeta({ layout: { name: \'native-shell\', props: { sidebar: true, title: layoutTitle.value } } })</script><template><view>native page</view></template>',
          result: {
            template: '<weapp-layout-native-shell __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" sidebar="{{true}}" title="{{__wv_layout_bind_title}}"><view>native page</view></weapp-layout-native-shell>',
            config: JSON.stringify({
              navigationBarTitleText: 'native',
              usingComponents: {
                'weapp-layout-native-shell': '/layouts/native-shell/index',
              },
            }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const assets = new Map<string, string>()
    for (const call of emitFile.mock.calls) {
      const asset = call[0]
      if (asset.type === 'asset') {
        assets.set(asset.fileName, String(asset.source))
      }
    }

    expect(assets.get('pages/layouts/native-demo/index.wxml')).toContain('<weapp-layout-native-shell __wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}" sidebar="{{true}}" title="{{__wv_layout_bind_title}}">')
    expect(JSON.parse(assets.get('pages/layouts/native-demo/index.json')!)).toEqual({
      navigationBarTitleText: 'native',
      usingComponents: {
        'weapp-layout-native-shell': '/layouts/native-shell/index',
      },
    })
    expect(JSON.parse(assets.get('layouts/native-shell/index.json')!)).toEqual({
      component: true,
    })
    expect(assets.get('layouts/native-shell/index.wxml')).toContain('<slot />')
    expect(assets.get('layouts/native-shell/index.wxss')).toContain('.shell')
  })

  it('does not emit native layout chunks during bundle emission', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const nativeLayoutBase = path.join(srcRoot, 'layouts', 'native-shell', 'index')

    await fs.ensureDir(path.dirname(nativeLayoutBase))
    await fs.writeFile(`${nativeLayoutBase}.json`, JSON.stringify({ component: true }, null, 2), 'utf8')
    await fs.writeFile(`${nativeLayoutBase}.wxml`, '<view class="shell"><slot /></view>', 'utf8')
    await fs.writeFile(`${nativeLayoutBase}.wxss`, '.shell { color: #1677ff; }', 'utf8')
    await fs.writeFile(`${nativeLayoutBase}.ts`, 'const marker: string = \'ts-layout\'\nComponent({ data: { marker } })', 'utf8')

    const configService = {
      isDev: false,
      platform: 'weapp',
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
        wxs: 'wxs',
        json: 'json',
        js: 'js',
      },
      weappViteConfig: {
        json: {},
      },
      relativeOutputPath: (p: string) => path.relative(srcRoot, p),
      absoluteSrcRoot: srcRoot,
    } as unknown as CompilerContext['configService']

    const ctx = {
      configService,
      scanService: {
        independentSubPackageMap: new Map(),
      },
    } as CompilerContext

    const nativePage = path.join(srcRoot, 'pages', 'layouts', 'native-demo', 'index.vue')
    const compilationCache = new Map([
      [
        nativePage,
        {
          source: '<script setup>definePageMeta({ layout: { name: \'native-shell\' } })</script><template><view>native page</view></template>',
          result: {
            template: '<view>native page</view>',
            config: JSON.stringify({ navigationBarTitleText: 'native' }),
            script: 'export default {}',
          },
          isPage: true,
        },
      ],
    ])

    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    await emitRegisteredVueBundleAssets(bundle, {
      ctx,
      pluginCtx: { emitFile, addWatchFile: vi.fn() },
      compilationCache,
      reExportResolutionCache: new Map(),
      classStyleRuntimeWarned: { value: false },
    })

    const emittedChunks = emitFile.mock.calls
      .map(call => call[0])
      .filter((asset: any) => asset.type === 'chunk')

    expect(emittedChunks).toEqual([])
  })
})
