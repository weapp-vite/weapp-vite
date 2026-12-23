import type { RolldownOutput } from 'rolldown'
import { describe, expect, it } from 'vitest'
import { analyzeComponentUsage, collectAnalyzeComponentJsonConfigs } from './index'

describe('analyze component usage', () => {
  it('tracks nested component usage from subpackage pages', () => {
    const result = analyzeComponentUsage({
      subPackages: [{ root: 'pkgA', independent: false }],
      jsonConfigs: [
        {
          file: 'app.json',
          config: {
            pages: ['pages/home/index'],
            subPackages: [{ root: 'pkgA', pages: ['pages/detail/index'] }],
          },
        },
        {
          file: 'pkgA/pages/detail/index.json',
          config: {
            usingComponents: {
              card: '/components/detail-card',
            },
          },
        },
        {
          file: 'components/detail-card.json',
          config: {
            usingComponents: {
              inner: './inner',
            },
          },
        },
        {
          file: 'components/inner.json',
          config: {},
        },
      ],
    })

    expect(result).toMatchObject([
      {
        component: 'components/detail-card',
        componentPackage: '__main__',
        totalUsageCount: 1,
        pageUsageCount: 1,
        pages: [{ page: 'pkgA/pages/detail/index', packageId: 'pkgA', usageCount: 1 }],
        suggestions: [{ kind: 'move-to-subpackage', targetPackage: 'pkgA' }],
      },
      {
        component: 'components/inner',
        componentPackage: '__main__',
        totalUsageCount: 1,
        pageUsageCount: 1,
        pages: [{ page: 'pkgA/pages/detail/index', packageId: 'pkgA', usageCount: 1 }],
        suggestions: [{ kind: 'move-to-subpackage', targetPackage: 'pkgA' }],
      },
    ])
  })

  it('follows componentGenerics default dependencies', () => {
    const result = analyzeComponentUsage({
      subPackages: [],
      jsonConfigs: [
        {
          file: 'app.json',
          config: { pages: ['pages/index/index'] },
        },
        {
          file: 'pages/index/index.json',
          config: {
            usingComponents: { list: '/components/list' },
          },
        },
        {
          file: 'components/list.json',
          config: {
            component: true,
            componentGenerics: {
              item: { default: './default-item' },
              optional: true,
            },
          },
        },
        {
          file: 'components/default-item.json',
          config: { component: true },
        },
      ],
    })

    expect(result.map(item => item.component)).toEqual([
      'components/default-item',
      'components/list',
    ])
  })

  it('suggests shared package strategy for main package components used by multiple subpackages', () => {
    const result = analyzeComponentUsage({
      subPackages: [
        { root: 'pkgA', independent: false },
        { root: 'pkgB', independent: false },
      ],
      jsonConfigs: [
        {
          file: 'app.json',
          config: {
            subPackages: [
              { root: 'pkgA', pages: ['pages/a'] },
              { root: 'pkgB', pages: ['pages/b'] },
            ],
          },
        },
        {
          file: 'pkgA/pages/a.json',
          config: { usingComponents: { shared: '/components/shared' } },
        },
        {
          file: 'pkgB/pages/b.json',
          config: { usingComponents: { shared: '/components/shared' } },
        },
        {
          file: 'components/shared.json',
          config: {},
        },
      ],
    })

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      component: 'components/shared',
      totalUsageCount: 2,
      pageUsageCount: 2,
      suggestions: [{ kind: 'shared-subpackage-or-placeholder' }],
    })
  })

  it('does not suggest migration when cross-package references are covered by componentPlaceholder', () => {
    const result = analyzeComponentUsage({
      subPackages: [{ root: 'pkgA', independent: false }],
      jsonConfigs: [
        {
          file: 'app.json',
          config: {
            subPackages: [{ root: 'pkgA', pages: ['pages/detail/index'] }],
          },
        },
        {
          file: 'pkgA/pages/detail/index.json',
          config: {
            usingComponents: {
              shared: '/components/shared',
            },
            componentPlaceholder: {
              shared: 'view',
            },
          },
        },
        {
          file: 'components/shared.json',
          config: {},
        },
      ],
    })

    expect(result).toMatchObject([
      {
        component: 'components/shared',
        totalUsageCount: 1,
        suggestions: [],
      },
    ])
  })

  it('does not suppress suggestions when componentPlaceholder value is empty, undeclared, or not immediately available', () => {
    const result = analyzeComponentUsage({
      subPackages: [
        { root: 'pkgA', independent: false },
        { root: 'pkgB', independent: false },
      ],
      jsonConfigs: [
        {
          file: 'app.json',
          config: {
            subPackages: [
              { root: 'pkgA', pages: ['pages/detail/index'] },
              { root: 'pkgB', pages: ['pages/other/index'] },
            ],
          },
        },
        {
          file: 'pkgA/pages/detail/index.json',
          config: {
            usingComponents: {
              emptyHolder: '/components/empty-holder',
              missingHolder: '/components/missing-holder',
              remoteHolder: '/components/remote-holder',
              chainedHolder: '/components/chained-holder',
              validLocalHolder: '/components/valid-local-holder',
              localSkeleton: './local-skeleton',
              remoteSkeleton: '/pkgB/components/remote-skeleton',
            },
            componentPlaceholder: {
              emptyHolder: '',
              missingHolder: 'undeclared-skeleton',
              remoteHolder: 'remoteSkeleton',
              chainedHolder: 'localSkeleton',
              localSkeleton: 'view',
              validLocalHolder: 'view',
            },
          },
        },
        { file: 'components/empty-holder.json', config: {} },
        { file: 'components/missing-holder.json', config: {} },
        { file: 'components/remote-holder.json', config: {} },
        { file: 'components/chained-holder.json', config: {} },
        { file: 'components/valid-local-holder.json', config: {} },
        { file: 'pkgA/pages/detail/local-skeleton.json', config: {} },
        { file: 'pkgB/components/remote-skeleton.json', config: {} },
      ],
    })

    const suggestionsByComponent = Object.fromEntries(
      result.map(item => [item.component, item.suggestions.map(suggestion => suggestion.kind)]),
    )
    expect(suggestionsByComponent['components/empty-holder']).toEqual(['move-to-subpackage'])
    expect(suggestionsByComponent['components/missing-holder']).toEqual(['move-to-subpackage'])
    expect(suggestionsByComponent['components/remote-holder']).toEqual(['move-to-subpackage'])
    expect(suggestionsByComponent['components/chained-holder']).toEqual(['move-to-subpackage'])
    expect(suggestionsByComponent['components/valid-local-holder']).toEqual([])
  })

  it('normalizes windows separators before resolving packages and relative components', () => {
    const result = analyzeComponentUsage({
      subPackages: [{ root: 'pkgA', independent: false }],
      jsonConfigs: [
        {
          file: 'app.json',
          config: {
            subPackages: [{ root: 'pkgA', pages: ['pages/detail/index'] }],
          },
        },
        {
          file: 'pkgA\\pages\\detail\\index.json',
          config: {
            usingComponents: {
              local: './local-card',
            },
          },
        },
        {
          file: 'pkgA\\pages\\detail\\local-card.json',
          config: {},
        },
      ],
    })

    expect(result).toMatchObject([
      {
        component: 'pkgA/pages/detail/local-card',
        componentPackage: 'pkgA',
        pages: [{ page: 'pkgA/pages/detail/index', packageId: 'pkgA', usageCount: 1 }],
        suggestions: [],
      },
    ])
  })

  it('collects json configs from rolldown assets', () => {
    const configs = collectAnalyzeComponentJsonConfigs({
      output: [
        {
          type: 'asset',
          fileName: 'pages/index.json',
          source: '{"usingComponents":{}}',
        },
        {
          type: 'asset',
          fileName: 'pages/index.wxml',
          source: '<view />',
        },
      ],
    } as unknown as RolldownOutput)

    expect(configs).toEqual([
      {
        file: 'pages/index',
        config: {
          usingComponents: {},
        },
      },
    ])
  })
})
