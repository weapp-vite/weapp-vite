import * as t from '@weapp-vite/ast/babelTypes'
import { describe, expect, it, vi } from 'vitest'
import * as pageFeatureOps from '../../../ast/operations/pageFeatures'
import { collectWevuPageFeatureFlagsFromCode } from '../../../ast/operations/pageFeatures'
import { generate, parseJsLike } from '../../../utils/babel'
import * as babelUtils from '../../../utils/babel'
import { collectWevuPageFeatureFlags, injectWevuPageFeatureFlagsIntoOptionsObject } from './flags'
import * as moduleAnalysis from './moduleAnalysis'
import { collectTargetOptionsObjects } from './optionsObjects'

describe('pageFeatures flags', () => {
  it.each(['babel', 'oxc'] as const)('opts page adapters into native scroll events with %s', (astEngine) => {
    const enabled = collectWevuPageFeatureFlagsFromCode(`
import { usePageScrollRestoration as useDocument } from 'wevu/router'
import * as router from 'wevu/dev/router'
useDocument()
router.usePageScrollRestoration()
    `, { astEngine })
    expect([...enabled]).toEqual(['enableOnPageScroll'])

    const unused = collectWevuPageFeatureFlagsFromCode(`
import { usePageScrollRestoration, useScrollViewRestoration } from 'wevu/router'
useScrollViewRestoration()
    `, { astEngine })
    expect([...unused]).toEqual([])
  })

  it.each(['babel', 'oxc'] as const)('enables pull-down refresh only when the async helper is called with %s', (astEngine) => {
    const imports = 'import { useAsyncPullDownRefresh } from \'wevu\''
    const enabled = collectWevuPageFeatureFlagsFromCode(`${imports}\nuseAsyncPullDownRefresh(async () => {})`, { astEngine })
    expect([...enabled]).toEqual(['enableOnPullDownRefresh'])
    expect([...collectWevuPageFeatureFlagsFromCode(imports, { astEngine })]).toEqual([])
  })

  it('collects flags from named and namespace hook calls', () => {
    const ast = parseJsLike(`
import { onShareTimeline as onTimeline } from 'wevu'
import * as wevu from 'wevu'
onTimeline(() => ({}))
wevu.onPageScroll?.(() => ({}))
    `.trim())

    const enabled = collectWevuPageFeatureFlags(ast)
    expect(enabled.has('enableOnShareTimeline')).toBe(true)
    expect(enabled.has('enableOnPageScroll')).toBe(true)
  })

  it('collects flags from source code with oxc engine', () => {
    const enabled = collectWevuPageFeatureFlagsFromCode(`
import { onShareTimeline as onTimeline } from 'wevu'
import * as wevu from 'wevu'
onTimeline(() => ({}))
wevu.onPageScroll(() => ({}))
    `.trim(), {
      astEngine: 'oxc',
    })

    expect(enabled.has('enableOnShareTimeline')).toBe(true)
    expect(enabled.has('enableOnPageScroll')).toBe(true)
  })

  it('collects hooks inside typed setup functions without losing TypeScript imports', () => {
    const source = `
      import { onPageScroll as watchScroll, useAsyncPullDownRefresh } from 'wevu'
      const logs: string[] = []
      watchScroll((event: any) => logs.push(event.scrollTop))
      useAsyncPullDownRefresh(async () => {})
    `
    expect([...collectWevuPageFeatureFlagsFromCode(source, { astEngine: 'oxc' })])
      .toEqual(['enableOnPageScroll', 'enableOnPullDownRefresh'])
  })

  it('fast rejects unrelated source before babel parsing', () => {
    const parseSpy = vi.spyOn(babelUtils, 'parseJsLike')
    const enabled = collectWevuPageFeatureFlagsFromCode(`
import { ref } from 'vue'

export function useCounter() {
  return ref(1)
}
    `.trim(), {
      astEngine: 'babel',
    })

    expect(enabled.size).toBe(0)
    expect(parseSpy).not.toHaveBeenCalled()

    parseSpy.mockRestore()
  })

  it('collects internal runtime flags with one oxc module analysis pass', () => {
    const analysisSpy = vi.spyOn(moduleAnalysis, 'createModuleAnalysisFromCode')
    const featureSpy = vi.spyOn(pageFeatureOps, 'collectWevuPageFeatureFlagsFromCode')
    const enabled = collectWevuPageFeatureFlagsFromCode(`
import { onPageScroll, onResize } from 'wevu/internal-runtime'

onPageScroll(() => {})
onResize?.(() => {})
    `.trim(), {
      astEngine: 'oxc',
    })

    expect([...enabled].sort()).toEqual([
      'enableOnPageScroll',
      'enableOnResize',
    ])
    expect(analysisSpy).toHaveBeenCalledTimes(1)
    expect(featureSpy).toHaveBeenCalledTimes(1)

    analysisSpy.mockRestore()
    featureSpy.mockRestore()
  })

  it('injects features object before setup and merges existing object', () => {
    const ast = parseJsLike(`
import { defineComponent } from 'wevu'
const ext = { fromExt: true }
defineComponent({
  features: {
    enableOnShareTimeline: false,
    ...ext,
  },
  setup() {},
})
    `.trim())

    const optionsObject = collectTargetOptionsObjects(ast, '/project/src/page.ts').optionsObjects[0]
    const changed = injectWevuPageFeatureFlagsIntoOptionsObject(
      optionsObject,
      new Set(['enableOnShareTimeline', 'enableOnShareAppMessage']),
    )

    expect(changed).toBe(true)
    const code = generate(optionsObject).code
    expect(code).toContain('enableOnShareTimeline: false')
    expect(code).toContain('enableOnShareAppMessage: true')
  })

  it('wraps non-object features expression with injected object and spread', () => {
    const optionsObject = t.objectExpression([
      t.objectProperty(t.identifier('features'), t.identifier('externalFeatures')),
      t.objectMethod('method', t.identifier('setup'), [], t.blockStatement([])),
    ])

    const changed = injectWevuPageFeatureFlagsIntoOptionsObject(
      optionsObject,
      new Set(['enableOnShareTimeline']),
    )

    expect(changed).toBe(true)
    const code = generate(optionsObject).code
    expect(code).toContain('enableOnShareTimeline: true')
    expect(code).toContain('...externalFeatures')
  })
})
