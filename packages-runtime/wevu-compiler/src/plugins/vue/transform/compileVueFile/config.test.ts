import { describe, expect, it, vi } from 'vitest'
import { parse } from 'vue/compiler-sfc'
import { compileConfigPhase } from './config'

describe('compileConfigPhase', () => {
  it('merges json blocks, auto components, defaults, macro config and component generics', async () => {
    const sfc = parse(`
<template>
  <view><t-card /><TButton /></view>
</template>
<json lang="json">
{
  "usingComponents": {
    "LegacyCard": "./legacy"
  }
}
</json>
    `.trim(), { filename: '/project/src/pages/index/index.vue' })

    const autoImportWarn = vi.fn()
    const autoUsingWarn = vi.fn()
    const mergeStages: string[] = []
    const result: any = {
      componentGenerics: {
        genericA: true,
      },
    }

    await compileConfigPhase({
      descriptor: {
        template: sfc.descriptor.template,
        customBlocks: sfc.descriptor.customBlocks,
      } as any,
      filename: '/project/src/pages/index/index.vue',
      autoUsingComponentsMap: {
        TButton: 'tdesign/button/button',
      },
      autoUsingComponents: {
        warn: autoUsingWarn,
      },
      autoImportTags: {
        warn: autoImportWarn,
        resolveUsingComponent: async (tag) => {
          if (tag === 't-card') {
            return { name: 't-card', from: 'tdesign/card/card' }
          }
          if (tag === 'legacy') {
            return { name: 'legacy', from: 'override/legacy' }
          }
          return undefined
        },
      },
      jsonDefaults: {
        navigationBarTitleText: '首页',
      },
      mergeJson: (target, source, stage) => {
        mergeStages.push(stage)
        return { ...target, ...source }
      },
      scriptSetupMacroConfig: {
        enablePullDownRefresh: true,
      },
      result,
      warn: vi.fn(),
    })

    const parsed = JSON.parse(result.config)
    expect(parsed.usingComponents).toEqual({
      'legacy-card': './legacy',
      't-card': 'tdesign/card/card',
      't-button': 'tdesign/button/button',
    })
    expect(parsed.componentGenerics).toEqual({
      genericA: true,
    })
    expect(parsed.navigationBarTitleText).toBe('首页')
    expect(parsed.enablePullDownRefresh).toBe(true)
    expect(mergeStages).toContain('json-block')
    expect(mergeStages).toContain('auto-using-components')
    expect(mergeStages).toContain('component-generics')
    expect(mergeStages).toContain('defaults')
    expect(mergeStages).toContain('macro')
    expect(autoImportWarn).not.toHaveBeenCalled()
    expect(autoUsingWarn).not.toHaveBeenCalled()
  })

  it('uses precomputed auto import tags map without resolving template tags again', async () => {
    const sfc = parse(`
<template>
  <view><t-card /></view>
</template>
    `.trim(), { filename: '/project/src/pages/index/index.vue' })
    const resolveUsingComponent = vi.fn()
    const result: any = {}

    await compileConfigPhase({
      descriptor: {
        template: sfc.descriptor.template,
        customBlocks: sfc.descriptor.customBlocks,
      } as any,
      filename: '/project/src/pages/index/index.vue',
      autoUsingComponentsMap: {},
      autoImportTagsMap: {
        't-card': 'tdesign/card/card',
      },
      autoUsingComponents: undefined,
      autoImportTags: {
        resolveUsingComponent,
      },
      jsonDefaults: undefined,
      mergeJson: (target, source) => ({ ...target, ...source }),
      scriptSetupMacroConfig: undefined,
      result,
      warn: vi.fn(),
    })

    expect(resolveUsingComponent).not.toHaveBeenCalled()
    expect(JSON.parse(result.config).usingComponents).toEqual({
      't-card': 'tdesign/card/card',
    })
  })

  it('normalizes PascalCase componentPlaceholder keys and declared custom placeholder values alongside usingComponents', async () => {
    const sfc = parse(`
<template>
  <view><SubChart /><AsyncModal /></view>
</template>
    `.trim(), { filename: '/project/src/pages/index/index.vue' })
    const result: any = {}

    await compileConfigPhase({
      descriptor: {
        template: sfc.descriptor.template,
        customBlocks: sfc.descriptor.customBlocks,
      } as any,
      filename: '/project/src/pages/index/index.vue',
      autoUsingComponentsMap: {
        SubChart: '/subpackages/charts/components/SubChart',
        AutoSkeleton: '/components/AutoSkeleton',
      },
      autoUsingComponents: undefined,
      autoImportTags: undefined,
      jsonDefaults: undefined,
      mergeJson: (target, source) => ({
        ...target,
        ...source,
        usingComponents: {
          ...(target.usingComponents ?? {}),
          ...(source.usingComponents ?? {}),
        },
      }),
      scriptSetupMacroConfig: {
        usingComponents: {
          AsyncModal: '/subpackages/modal/components/AsyncModal',
          ChartSkeleton: '/components/ChartSkeleton',
        },
        componentPlaceholder: {
          SubChart: 'ChartSkeleton',
          AsyncModal: 'AutoSkeleton',
          NativeTag: 'view',
          UnknownValue: 'NotDeclaredPlaceholder',
        },
      },
      result,
      warn: vi.fn(),
    })

    const parsed = JSON.parse(result.config)
    expect(parsed.usingComponents).toEqual({
      'sub-chart': '/subpackages/charts/components/SubChart',
      'auto-skeleton': '/components/AutoSkeleton',
      'async-modal': '/subpackages/modal/components/AsyncModal',
      'chart-skeleton': '/components/ChartSkeleton',
    })
    expect(parsed.componentPlaceholder).toEqual({
      'sub-chart': 'chart-skeleton',
      'async-modal': 'auto-skeleton',
      'native-tag': 'view',
      'unknown-value': 'NotDeclaredPlaceholder',
    })
  })
})
