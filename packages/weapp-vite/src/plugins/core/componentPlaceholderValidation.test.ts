import type { OutputBundle } from 'rolldown'
import type { CorePluginState } from './helpers'
import { describe, expect, it, vi } from 'vitest'
import logger from '../../logger'
import { validateBundleComponentPlaceholders } from './componentPlaceholderValidation'
import { createRequireAnalysisPlugin } from './requireAnalysis'

function jsonAsset(fileName: string, data: Record<string, unknown>) {
  return {
    type: 'asset' as const,
    fileName,
    source: JSON.stringify(data),
  }
}

describe('componentPlaceholder validation', () => {
  it('passes valid weapp cross-subpackage placeholders, normal subpackage -> main refs, plugin:// refs, and app.json globals', () => {
    const bundle = {
      'app.json': jsonAsset('app.json', {
        pages: ['pages/index/index'],
        usingComponents: {
          'global-skeleton': '/components/global-skeleton',
        },
        subPackages: [
          { root: 'pkgA', pages: ['pages/a/index'] },
          { root: 'pkgB', pages: ['pages/b/index'] },
          { root: 'indepA', independent: true, pages: ['pages/i/index'] },
        ],
      }),
      'pages/index/index.json': jsonAsset('pages/index/index.json', {
        usingComponents: {
          'sub-chart': '/pkgA/components/chart',
          'sub-card': '/pkgB/components/card',
          'local-skeleton': '/components/local-skeleton',
          'ext-plugin': 'plugin://myPlugin/widget',
          'van-button': '@vant/weapp/button/index',
        },
        componentPlaceholder: {
          'sub-chart': 'view',
          'sub-card': 'local-skeleton',
          'ext-plugin': 'global-skeleton',
        },
      }),
      'pkgA/pages/a/index.json': jsonAsset('pkgA/pages/a/index.json', {
        usingComponents: {
          'main-header': '/components/header',
          'pkg-b-card': '/pkgB/components/card',
        },
        componentPlaceholder: {
          'pkg-b-card': 'main-header',
        },
      }),
      'indepA/pages/i/index.json': jsonAsset('indepA/pages/i/index.json', {
        usingComponents: {
          'main-header': '/components/header',
          'indep-skeleton': './skeleton',
        },
        componentPlaceholder: {
          'main-header': 'indep-skeleton',
        },
      }),
    } as unknown as OutputBundle

    const diagnostics = validateBundleComponentPlaceholders(bundle, {
      platform: 'weapp',
    })

    expect(diagnostics).toEqual([])
  })

  it('reports missing placeholder across main -> subpackage, subA -> subB, and independent subpackage -> main/subB', () => {
    const bundle = {
      'app.json': jsonAsset('app.json', {
        pages: ['pages/index/index'],
        subPackages: [
          { root: 'pkgA', pages: ['pages/a/index'] },
          { root: 'pkgB', pages: ['pages/b/index'] },
          { root: 'indepA', independent: true, pages: ['pages/i/index'] },
        ],
      }),
      'pages/index/index.json': jsonAsset('pages/index/index.json', {
        usingComponents: {
          'sub-chart': '../../pkgA/components/chart',
        },
      }),
      'pkgA/pages/a/index.json': jsonAsset('pkgA/pages/a/index.json', {
        usingComponents: {
          'pkg-b-card': '/pkgB/components/card',
          'main-card': '/components/card',
        },
      }),
      'indepA/pages/i/index.json': jsonAsset('indepA/pages/i/index.json', {
        usingComponents: {
          'main-card': '/components/card',
          'pkg-b-card': '/pkgB/components/card',
        },
      }),
    } as unknown as OutputBundle

    const diagnostics = validateBundleComponentPlaceholders(bundle, {
      platform: 'weapp',
    })

    expect(diagnostics.map(item => [item.kind, item.file, item.componentName, item.targetPackage])).toEqual([
      ['missing-placeholder', 'pages/index/index.json', 'sub-chart', 'pkgA'],
      ['missing-placeholder', 'pkgA/pages/a/index.json', 'pkg-b-card', 'pkgB'],
      ['missing-placeholder', 'indepA/pages/i/index.json', 'main-card', '__main__'],
      ['missing-placeholder', 'indepA/pages/i/index.json', 'pkg-b-card', 'pkgB'],
    ])
  })

  it('reports orphan keys, invalid values, chained placeholders, and cross-subpackage placeholders', () => {
    const bundle = {
      'app.json': jsonAsset('app.json', {
        pages: ['pages/index/index'],
        usingComponents: {
          'global-skeleton': '/components/global-skeleton',
        },
        subPackages: [
          { root: 'pkgA', pages: ['pages/a/index'] },
          { root: 'indepA', independent: true, pages: ['pages/i/index'] },
        ],
      }),
      'pages/index/index.json': jsonAsset('pages/index/index.json', {
        usingComponents: {
          'sub-a': '/pkgA/components/a',
          'sub-b': '/pkgA/components/b',
          'sub-c': '/pkgA/components/c',
          'sub-d': '/pkgA/components/d',
          'local-c': '/components/local-c',
        },
        componentPlaceholder: {
          'ghost-key': 'view',
          'sub-a': '',
          'sub-b': 'undeclared-skeleton',
          'sub-c': 'local-c',
          'local-c': 'view',
          'sub-d': 'sub-a',
        },
      }),
      'indepA/pages/i/index.json': jsonAsset('indepA/pages/i/index.json', {
        usingComponents: {
          'sub-a': '/pkgA/components/a',
        },
        componentPlaceholder: {
          // 独立分包不能同步依赖 app.json 全局占位组件
          'sub-a': 'global-skeleton',
        },
      }),
    } as unknown as OutputBundle

    const diagnostics = validateBundleComponentPlaceholders(bundle, {
      platform: 'weapp',
    })

    expect(diagnostics.map(item => [item.kind, item.file, item.componentName])).toEqual([
      ['orphan-placeholder', 'pages/index/index.json', 'ghost-key'],
      ['invalid-placeholder-value', 'pages/index/index.json', 'sub-a'],
      ['invalid-placeholder-value', 'pages/index/index.json', 'sub-b'],
      ['unavailable-placeholder', 'pages/index/index.json', 'sub-c'],
      ['unavailable-placeholder', 'pages/index/index.json', 'sub-d'],
      ['invalid-placeholder-value', 'indepA/pages/i/index.json', 'sub-a'],
    ])
  })

  it('skips validation on non-weapp platforms', () => {
    const bundle = {
      'app.json': jsonAsset('app.json', {
        pages: ['pages/index/index'],
        subPackages: [{ root: 'pkgA', pages: ['pages/a/index'] }],
      }),
      'pages/index/index.json': jsonAsset('pages/index/index.json', {
        usingComponents: {
          'sub-chart': '/pkgA/components/chart',
        },
      }),
    } as unknown as OutputBundle

    expect(validateBundleComponentPlaceholders(bundle, { platform: 'alipay' })).toEqual([])
  })

  it('logs non-blocking warnings during requireAnalysis generateBundle for weapp app builds only', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined as any)
    try {
      const makeState = (buildTarget: 'app' | 'plugin', platform: string) => ({
        buildTarget,
        ctx: {
          currentBuildTarget: buildTarget,
          configService: { platform, weappViteConfig: {} },
          scanService: {
            subPackageMap: new Map([['pkgA', {}]]),
            independentSubPackageMap: new Map(),
          },
        },
        requireAsyncEmittedChunks: new Set(),
      }) as unknown as CorePluginState

      const bundle = {
        'pages/index/index.json': jsonAsset('pages/index/index.json', {
          usingComponents: {
            'sub-chart': '/pkgA/components/chart',
          },
        }),
      } as unknown as OutputBundle

      const appGenerate = createRequireAnalysisPlugin(makeState('app', 'weapp')).generateBundle as (
        options: unknown,
        bundle: OutputBundle,
      ) => void
      appGenerate({}, bundle)
      expect(warnSpy).toHaveBeenCalledTimes(1)
      expect(warnSpy.mock.calls[0]?.[0]).toContain('[componentPlaceholder]')
      expect(warnSpy.mock.calls[0]?.[0]).toContain('sub-chart')

      warnSpy.mockClear()
      const pluginGenerate = createRequireAnalysisPlugin(makeState('plugin', 'weapp')).generateBundle as (
        options: unknown,
        bundle: OutputBundle,
      ) => void
      pluginGenerate({}, bundle)
      expect(warnSpy).not.toHaveBeenCalled()
    }
    finally {
      warnSpy.mockRestore()
    }
  })
})
