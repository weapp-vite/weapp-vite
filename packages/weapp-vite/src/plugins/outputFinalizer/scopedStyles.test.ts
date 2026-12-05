import type { OutputBundle } from 'rolldown'
import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { createRuntimeState } from '../../runtime/runtimeState'
import { createOutputFinalizerPlugin } from '../outputFinalizer'
import { normalizeClassScopedAssets, normalizeClassScopedStyle, normalizeClassScopedTemplate } from './scopedStyles'

describe('Class-based platform scoped styles', () => {
  it.each([
    { wxml: 'axml', wxss: 'acss' },
    { wxml: 'ttml', wxss: 'ttss' },
  ])('pairs emitted template and style scope markers for $wxml/$wxss', (extensions) => {
    const templateFile = `pages/index/index.${extensions.wxml}`
    const styleFile = `pages/index/index.${extensions.wxss}`
    const bundle = {
      [templateFile]: { type: 'asset', fileName: templateFile, source: '<view data-v-owner="" />' },
      [styleFile]: { type: 'asset', fileName: styleFile, source: '[data-v-owner]{color:red}' },
    } as unknown as OutputBundle
    normalizeClassScopedAssets(bundle, extensions)
    expect((bundle[templateFile] as any).source).toBe('<view class="data-v-owner" data-v-owner="" />')
    expect((bundle[styleFile] as any).source).toBe('.data-v-owner{color:red}')
  })

  it('pairs static, dynamic and slotted scope classes without changing bindings or datasets', () => {
    const source = '<view class="panel {{odd ? \'odd\' : \'\'}}" data-v-owner=""><text data-v-owner="" data-v-child-s="">count</text></view>'
    const template = normalizeClassScopedTemplate(source)
    expect(template).toContain('class="panel {{odd ? \'odd\' : \'\'}} data-v-owner"')
    expect(template).toContain('<text class="data-v-owner data-v-child-s" data-v-owner="" data-v-child-s="">')
    expect(normalizeClassScopedTemplate(template)).toBe(template)
    const style = '.panel.odd[data-v-owner] > text[data-v-child-s]{color:red}.panel[data-v-owner] .deep{color:blue}.global{color:green}'
    expect(normalizeClassScopedStyle(style)).toBe('.panel.odd.data-v-owner > text.data-v-child-s{color:red}.panel.data-v-owner .deep{color:blue}.global{color:green}')
  })

  it('removes leading charset declarations before normalizing WXSS', () => {
    expect(normalizeClassScopedStyle('@charset "UTF-8";\n.a{color:red}'))
      .toBe('.a{color:red}')
    expect(normalizeClassScopedStyle('@CHARSET "utf-8";\n@charset "UTF-8";\n[data-v-owner]{color:red}'))
      .toBe('.data-v-owner{color:red}')
    expect(normalizeClassScopedStyle('/* @charset "UTF-8"; */\n.a{color:red}'))
      .toBe('/* @charset "UTF-8"; */\n.a{color:red}')
  })

  it('does not rewrite text, comments, declaration strings or unrelated attribute selectors', () => {
    const template = '<!-- data-v-example --><text class="a" data-value="data-v-example">data-v-example</text>'
    expect(normalizeClassScopedTemplate(template)).toBe(template)
    const style = '/* [data-v-owner] */.a[data-value="data-v-owner"]{content:"[data-v-owner]"}.b[data-v-owner="value"]{color:red}'
    expect(normalizeClassScopedStyle(style)).toBe(style)
  })

  it('quotes unquoted classes and preserves independently scoped nodes', () => {
    expect(normalizeClassScopedTemplate('<view class=panel data-v-one=""/><view data-v-two=""/>'))
      .toBe('<view class="panel data-v-one" data-v-one=""/><view class="data-v-two" data-v-two=""/>')
    expect(normalizeClassScopedStyle('.panel[data-v-one],.panel[data-v-two]{color:red}'))
      .toBe('.panel.data-v-one,.panel.data-v-two{color:red}')
  })

  it('preserves quoted class bytes, entity spelling and literal XML backslashes', () => {
    const source = String.raw`<view title="tail\" class='a &quot;b&quot;' data-v-one data-v-two=""/>`
    expect(normalizeClassScopedTemplate(source)).toBe(String.raw`<view title="tail\" class='a &quot;b&quot; data-v-one data-v-two' data-v-one data-v-two=""/>`)
  })

  it('preserves escaped quotes in WeChat template attributes and expressions', () => {
    const source = String.raw`<view data-v-owner="" class="tile" title="\"test\"" probe="{{ value === \"a\" ? 1 : 2 }}"/>`
    expect(normalizeClassScopedTemplate(source, 'weapp'))
      .toBe(source.replace('class="tile"', 'class="tile data-v-owner"'))
  })

  it('preserves unescaped quotes inside WeChat interpolations', () => {
    const source = '<view class="{{flag?"a":"b"}}" data-v-owner=""/>'
    expect(normalizeClassScopedTemplate(source, 'weapp'))
      .toBe('<view class="{{flag?"a":"b"}} data-v-owner" data-v-owner=""/>')
    const text = '<view class="{{flag?"a":"b"}}">data-v-example</view>'
    expect(normalizeClassScopedTemplate(text, 'weapp')).toBe(text)
  })

  it('uses the last class attribute independently of earlier quoted or unquoted duplicates', () => {
    expect(normalizeClassScopedTemplate('<view class=first class="last" data-v-one/>'))
      .toBe('<view class=first class="last data-v-one" data-v-one/>')
    expect(normalizeClassScopedTemplate('<view class="first" class=last data-v-one/>'))
      .toBe('<view class="first" class="last data-v-one" data-v-one/>')
    expect(normalizeClassScopedTemplate('<view class data-v-one/>'))
      .toBe('<view class=" data-v-one" data-v-one/>')
  })

  it.each([
    ['alipay', 'import-sjs'],
    ['tt', 'sjs'],
    ['weapp', 'wxs'],
  ] as const)('keeps target %s scripts opaque while traversing ordinary filter components', (platform, tag) => {
    const script = `<${tag}>var html = '<view data-v-fake=""/>';</${tag}>`
    const template = `${script}<!-- <view data-v-comment/> --><filter><view data-v-real=""/></filter>`
    expect(normalizeClassScopedTemplate(template, platform))
      .toBe(`${script}<!-- <view data-v-comment/> --><filter><view class="data-v-real" data-v-real=""/></filter>`)
  })

  it('rejects malformed structure before publishing a partial scope rewrite', () => {
    expect(() => normalizeClassScopedTemplate('<view data-v-one><text></view>')).toThrow('[weapp.wxml] 23:')
  })

  it('keeps native JD script bytes opaque without masking ordinary JDS components on other platforms', () => {
    const script = '<jds>var html = "</jds><view data-v-fake/>";</jds>'
    expect(normalizeClassScopedTemplate(`${script}<view data-v-real/>`, 'jd'))
      .toBe(`${script}<view class="data-v-real" data-v-real/>`)
    expect(normalizeClassScopedTemplate('<jds><view data-v-real/></jds>', 'weapp'))
      .toBe('<jds><view class="data-v-real" data-v-real/></jds>')
  })

  it.each([
    ['.panel', '.panel'],
    ['[data-v-owner]', '.data-v-owner'],
  ])('normalizes emitted WXSS bytes for %s without touching unrelated assets', (input, output) => {
    const filename = 'pages/index/index.wxss'
    const declarations = '{content:\'中文 @charset "UTF-8";\'}'
    const original = `@CHARSET "UTF-8";\r\n@charset "UTF-8";\r\n${input}${declarations}`
    const bytes = Buffer.from(original)
    const style = { type: 'asset', fileName: filename, source: bytes }
    const other = { type: 'asset', fileName: 'other.css', source: bytes }
    const bundle = { [filename]: style, 'other.css': other } as unknown as OutputBundle

    normalizeClassScopedAssets(bundle, { wxml: 'wxml', wxss: 'wxss' }, 'weapp')

    expect(Buffer.from(style.source)).toEqual(Buffer.from(`${output}${declarations}`))
    expect(Buffer.from(other.source)).toEqual(Buffer.from(original))
  })

  it.each(['alipay', 'weapp', 'tt'])('normalizes final output, including style-only updates (%s)', async (platform) => {
    const styleExt = platform === 'alipay' ? 'acss' : platform === 'tt' ? 'ttss' : 'wxss'
    const filename = `pages/index/index.${styleExt}`
    const runtimeState = createRuntimeState()
    runtimeState.glassEasel.detected = false
    const ctx = {
      configService: { platform, isDev: true, outputExtensions: { wxss: styleExt } },
      runtimeState,
    } as any
    const plugin = createOutputFinalizerPlugin(ctx)
    const hook = plugin.generateBundle
    const handler = typeof hook === 'function' ? hook : hook?.handler
    for (const color of ['red', 'blue']) {
      const bundle = {
        [filename]: { type: 'asset', fileName: filename, source: `.panel[data-v-owner]{color:${color}}` },
      } as unknown as OutputBundle
      await handler?.call({ emitFile() {} } as any, {} as any, bundle, false)
      expect((bundle[filename] as any).source).toBe(`.panel.data-v-owner{color:${color}}`)
      runtimeState.build.hmr.isRebuild = true
    }
  })
})
