import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import {
  buildClassStyleWxsTag,
  CLASS_STYLE_WXS_FILE,
  CLASS_STYLE_WXS_MODULE,
  getClassStyleWxsSource,
  resolveClassStyleWxsLocation,
} from './classStyleRuntime'

describe('classStyleRuntime helpers', () => {
  it('builds wxs/sjs helper tags', () => {
    expect(buildClassStyleWxsTag('wxs')).toBe(`<wxs module="${CLASS_STYLE_WXS_MODULE}" src="./${CLASS_STYLE_WXS_FILE}.wxs"/>`)
    expect(buildClassStyleWxsTag('.sjs', '/pkg/helper.sjs')).toBe(`<sjs module="${CLASS_STYLE_WXS_MODULE}" src="/pkg/helper.sjs"/>`)
    expect(buildClassStyleWxsTag('sjs', './helper.sjs', 'swan')).toBe(`<import-sjs module="${CLASS_STYLE_WXS_MODULE}" src="./helper.sjs"/>`)
    expect(buildClassStyleWxsTag('sjs', './helper.sjs', 'alipay')).toBe(`<import-sjs name="${CLASS_STYLE_WXS_MODULE}" from="./helper.sjs"/>`)
    expect(buildClassStyleWxsTag('sjs', './helper.sjs', 'tt')).toBe(`<sjs module="${CLASS_STYLE_WXS_MODULE}" src="./helper.sjs"/>`)
  })

  it('resolves class/style runtime file location', () => {
    const rootResult = resolveClassStyleWxsLocation({
      relativeBase: 'pages/index/index.vue',
      extension: 'wxs',
    })
    expect(rootResult.fileName).toBe(`${CLASS_STYLE_WXS_FILE}.wxs`)
    expect(rootResult.src).toBe(`../../${CLASS_STYLE_WXS_FILE}.wxs`)

    const subPackageResult = resolveClassStyleWxsLocation({
      relativeBase: 'packageA/pages/foo/index.vue',
      packageRoot: 'packageA',
      extension: '.sjs',
    })
    expect(subPackageResult.fileName).toBe(`packageA/${CLASS_STYLE_WXS_FILE}.sjs`)
    expect(subPackageResult.src).toBe(`../../${CLASS_STYLE_WXS_FILE}.sjs`)
  })

  it('returns runtime helper source for wxs and sjs', () => {
    const wxs = getClassStyleWxsSource({ extension: 'wxs' })
    const sjs = getClassStyleWxsSource({ extension: 'sjs' })

    expect(wxs).toContain('function normalizeClass')
    expect(wxs).toContain('module.exports')
    expect(sjs).toContain('function normalizeStyle')
    expect(sjs).toContain('export default')
    const tt = getClassStyleWxsSource({ extension: 'sjs', moduleFormat: 'commonjs' })
    expect(tt).toContain('module.exports')
    expect(tt).not.toContain('export default')
  })

  it.each(['wxs', 'sjs'] as const)(
    'enumerates only own class/style keys in %s when Object key helpers are unavailable',
    (extension) => {
      const context = { module: { exports: {} as Record<string, unknown> } }
      runInNewContext('Object.keys = undefined; Object.getOwnPropertyNames = undefined', context)
      runInNewContext(getClassStyleWxsSource({ extension, moduleFormat: 'commonjs' }), context)

      const runtime = context.module.exports as {
        cls: (value: unknown) => string
        style: (value: unknown) => string
      }
      const classValue = Object.assign(Object.create({ inherited: true }), {
        active: true,
        disabled: false,
      })
      const styleValue = Object.assign(Object.create({ inheritedColor: 'red' }), {
        color: 'blue',
      })

      expect(runtime.cls(classValue)).toBe('active')
      expect(runtime.cls({})).toBe('')
      expect(runtime.style(styleValue)).toBe('color:blue')
      expect(runtime.style({})).toBe('')
    },
  )
})
