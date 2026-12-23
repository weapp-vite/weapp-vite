import { describe, expect, it, vi } from 'vitest'
import { alipayPlatform, getMiniProgramTemplatePlatform } from '../../compiler/template'
import { compileVueFile } from './index'
import { refreshVueFileJsonConfig } from './jsonOnly'

const filename = '/project/src/pages/home/index.vue'

function cachedResult(overrides: Record<string, any> = {}) {
  return {
    script: 'Component({ cached: true })',
    template: '<view />',
    style: '.page{}',
    meta: {
      jsonConfigCache: {
        autoImportTagsMap: {
          't-button': 'tdesign/button/button',
        },
        autoUsingComponentsMap: {
          AutoCard: '/components/auto-card/index',
        },
      },
      jsonMacroHash: 'old-hash',
      styleBlocks: [],
    },
    componentGenerics: {
      selectable: true as const,
    },
    ...overrides,
  }
}

describe('Skyline navigator diagnostics', () => {
  const template = '<template><navigator><view/><button/></navigator></template>'
  const skyline = '<json>{"renderer":"skyline"}</json>'
  const macro = (renderer: string) => `<script setup>definePageJson({ renderer: '${renderer}' })</script>`

  it('tracks explicit renderer changes without touching generated code or cached diagnostics', async () => {
    const warn = vi.fn()
    const options = { isPage: true, warn }
    const initial = await compileVueFile(template, filename, options)
    expect(warn).not.toHaveBeenCalled()
    const source = `${skyline}\n${template}`
    const enabled = (await refreshVueFileJsonConfig(source, filename, initial, options))!
    expect(enabled.template).toBe(initial.template)
    expect(enabled.script).toBe(initial.script)
    expect(JSON.parse(enabled.config!)).toEqual({ renderer: 'skyline' })
    expect(enabled.diagnostics?.map(d => [d.code, d.loc?.start.offset])).toEqual([
      ['WV1012', source.indexOf('<view')],
      ['WV1012', source.indexOf('<button')],
    ])
    expect(warn).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${filename}:2:22`))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('<text>'))
    const repeated = (await refreshVueFileJsonConfig(source, filename, enabled, options))!
    expect(repeated.diagnostics).toEqual(enabled.diagnostics)
    const disabled = await refreshVueFileJsonConfig(template, filename, repeated, options)
    expect(disabled?.diagnostics).toEqual([])
    expect(enabled.diagnostics).toHaveLength(2)
    expect(warn).toHaveBeenCalledTimes(4)
  })

  it('uses the winning page macro and leaves text, map and reverse nesting alone', async () => {
    const legal = '<button><navigator>去<text>首页</text></navigator></button><map/>'
    const source = `${macro('skyline')}<json>{"renderer":"webview"}</json><template>${legal}<navigator><view/></navigator></template>`
    const result = await compileVueFile(source, filename, { isPage: true })
    expect(result.diagnostics).toMatchObject([{ code: 'WV1012', severity: 'warning', filename, loc: { start: { offset: source.lastIndexOf('<view') } } }])
  })

  it.each([
    ['defaults', '', { isPage: true, json: { defaults: { page: { renderer: 'skyline' } } } }],
    ['webview', `${skyline}${macro('webview')}`, { isPage: true }],
    ['component', skyline, { isPage: false }],
    ['alipay', skyline, { isPage: true, template: { platform: alipayPlatform } }],
    ['compatible WXML', skyline, { isPage: true, template: { platform: getMiniProgramTemplatePlatform('jd') } }],
  ] as const)('stays silent for %s', async (_, config, options) => {
    const warn = vi.fn()
    const result = await compileVueFile(config + template, filename, { ...options, warn })
    expect(result.diagnostics ?? []).toEqual([])
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('refreshVueFileJsonConfig', () => {
  it('returns undefined when the cached compilation predates json config caching', async () => {
    await expect(refreshVueFileJsonConfig(
      '<template><view /></template>',
      filename,
      { script: 'Component({})', template: '<view />' },
      { isPage: true },
    )).resolves.toBeUndefined()
  })

  it('rebuilds json blocks and macros while preserving generated config inputs', async () => {
    const source = `<script setup lang="ts">
definePageJson({
  navigationBarTitleText: '新标题',
  usingComponents: { macroCard: '/components/macro-card/index' },
})
</script>
<template><view /></template>
<json>
{
  "navigationStyle": "custom",
  "usingComponents": {
    "legacy-card": "/components/legacy-card/index"
  }
}
</json>`
    const result = await refreshVueFileJsonConfig(
      source,
      filename,
      cachedResult(),
      {
        isPage: true,
        json: {
          defaults: {
            page: {
              enablePullDownRefresh: true,
            },
          },
        },
      },
    )

    expect(result?.script).toBe('Component({ cached: true })')
    expect(result?.template).toBe('<view />')
    expect(result?.style).toBe('.page{}')
    expect(JSON.parse(result!.config!)).toEqual({
      navigationStyle: 'custom',
      usingComponents: {
        'legacy-card': '/components/legacy-card/index',
        't-button': 'tdesign/button/button',
        'auto-card': '/components/auto-card/index',
        'macro-card': '/components/macro-card/index',
      },
      componentGenerics: {
        selectable: true,
      },
      enablePullDownRefresh: true,
      navigationBarTitleText: '新标题',
    })
    expect(result?.meta?.jsonMacroHash).not.toBe('old-hash')
  })

  it('removes stale config and macro hash when json sources are deleted', async () => {
    const result = await refreshVueFileJsonConfig(
      '<template><view /></template>',
      filename,
      cachedResult({
        componentGenerics: undefined,
        config: '{"navigationBarTitleText":"旧标题"}',
        meta: {
          jsonConfigCache: {
            autoUsingComponentsMap: {},
          },
          jsonMacroHash: 'old-hash',
          styleBlocks: [],
        },
      }),
      { isPage: true },
    )

    expect(result?.config).toBeUndefined()
    expect(result?.meta?.jsonMacroHash).toBeUndefined()
    expect(result?.script).toBe('Component({ cached: true })')
  })

  it('uses the configured merge strategy for every json stage', async () => {
    const stages: string[] = []
    const mergeStrategy = vi.fn((target, source, context) => {
      stages.push(context.stage)
      return { ...target, ...source, lastStage: context.stage }
    })
    const source = `<script setup>
definePageJson({ navigationBarTitleText: '宏标题' })
</script>
<template><view /></template>
<json>{ "navigationStyle": "custom" }</json>`

    const result = await refreshVueFileJsonConfig(
      source,
      filename,
      cachedResult(),
      {
        isPage: true,
        json: {
          defaults: {
            page: { enablePullDownRefresh: true },
          },
          mergeStrategy,
        },
      },
    )

    expect(stages).toEqual([
      'macro',
      'json-block',
      'auto-using-components',
      'component-generics',
      'defaults',
      'macro',
    ])
    expect(JSON.parse(result!.config!)).toMatchObject({
      lastStage: 'macro',
      navigationBarTitleText: '宏标题',
    })
  })

  it('records reusable json config inputs during a full compilation', async () => {
    const result = await compileVueFile(
      `<script setup>definePageJson({ navigationBarTitleText: '首页' })</script>
<template><view /></template>`,
      filename,
      { isPage: true, sourceMap: false },
    )

    expect(result.meta?.jsonConfigCache).toEqual({
      autoImportTagsMap: {},
      autoUsingComponentsMap: {},
    })
    expect(JSON.parse(result.config!)).toEqual({
      navigationBarTitleText: '首页',
    })
  })

  it('reapplies defaults for the resolved json kind', async () => {
    const result = await refreshVueFileJsonConfig(
      '<template><view /></template>',
      '/project/src/components/card/index.vue',
      cachedResult({
        componentGenerics: undefined,
        meta: {
          jsonConfigCache: {
            autoUsingComponentsMap: {},
          },
          styleBlocks: [],
        },
      }),
      {
        json: {
          defaults: {
            component: {
              component: true,
              styleIsolation: 'apply-shared',
            },
          },
        },
      },
    )

    expect(JSON.parse(result!.config!)).toEqual({
      component: true,
      styleIsolation: 'apply-shared',
    })
  })
})
