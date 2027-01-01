import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { getMiniProgramTemplatePlatform } from '../vue/compiler/template/platforms'
import { compileJsxFile } from './compileJsxFile'

describe('compileJsxFile', () => {
  it('does not report a missing render option for JSX utility modules', async () => {
    const warnings: string[] = []
    await compileJsxFile(
      'export const shared = <view>shared</view>',
      '/project/src/shared.tsx',
      { warn: message => warnings.push(message) },
    )
    expect(warnings).not.toContainEqual(expect.stringContaining('移除 render 选项'))
  })

  it('keeps JSX-owned callback warnings aligned with structured diagnostics', async () => {
    const warnings: string[] = []
    const result = await compileJsxFile(
      'export default {}',
      '/project/src/pages/jsx-warning/index.tsx',
      { warn: message => warnings.push(message) },
    )

    expect(warnings).toEqual(result.diagnostics?.map(diagnostic => diagnostic.message))
    expect(warnings.length).toBeGreaterThan(1)
  })

  it.each([
    ['jsx', 'export const render = () => <Panel v-models={[[foo, "foo"], [bar, "bar"]]} />'],
    ['tsx', 'export default { render() { return <Panel v-models={[[foo, "foo"], [bar, "bar"]]} /> } }'],
  ])('warns once at the legacy v-models attribute without generating setters in %s', async (lang, source) => {
    const warnings: string[] = []
    const filename = `/project/src/legacy.${lang}`
    const result = await compileJsxFile(source, filename, { warn: message => warnings.push(message) })
    const diagnostics = result.diagnostics?.filter(item => item.message.includes('v-models'))
    expect(diagnostics).toMatchObject([{
      source: 'jsx',
      severity: 'warning',
      filename,
      message: expect.stringContaining('v-model:foo={foo} v-model:bar={bar}'),
      loc: { start: { offset: source.indexOf('v-models') }, end: { offset: source.indexOf('v-models') + 'v-models'.length } },
    }])
    expect(warnings.filter(message => message.includes('v-models'))).toEqual(diagnostics?.map(item => item.message))
    expect(result.script).not.toMatch(/onUpdate:(foo|bar)/)
    expect(result.meta?.jsxDynamicIslands).toEqual([])
  })

  it('reports each original v-models location once when expanding a shared JSX factory twice', async () => {
    const shared = `export const panel = value => <Panel v-models={[[value, 'foo']]} />`
    const source = `import { panel } from './shared.tsx'
export default { render() { return <view>{panel(foo)}{panel(bar)}<Panel v-models={[[bar, 'bar']]} /></view> } }`
    const result = await compileJsxFile(source, '/project/src/page.tsx', { jsx: { readFile: () => shared } })
    const diagnostics = result.diagnostics?.filter(item => item.message.includes('v-models'))
    expect(diagnostics?.map(item => item.loc?.start.offset).sort()).toEqual([
      source.indexOf('v-models'),
      shared.indexOf('v-models'),
    ].sort())
  })

  it('retains original JSX diagnostic offsets and macro config when the prepared script has a different length', async () => {
    const source = `import { definePageJson } from 'weapp-vite'
definePageJson({ navigationBarTitleText: '标题' })
export const view = <Panel v-models={[[value, 'name']]} />
export default { render() { return <view>ready</view> } }`
    const result = await compileJsxFile(source, 'page.tsx', { isPage: true })
    expect(JSON.parse(result.config!)).toMatchObject({ navigationBarTitleText: '标题' })
    expect(result.diagnostics?.filter(item => item.message.includes('v-models'))).toMatchObject([
      { filename: 'page.tsx', loc: { start: { offset: source.indexOf('v-models') } } },
    ])
    expect(result.template).toContain('<view>ready</view>')
    expect(result.script).not.toMatch(/definePageJson|onUpdate:name/)
  })

  it('removes an unimported JSON macro even if no JSX needs lowering', async () => {
    const source = `definePageJson({ navigationBarTitleText: 'Home' })
export default { render() { return 'hello' } } as const`
    const result = await compileJsxFile(source, '/src/Home.tsx', { isPage: true })
    expect(result.script).toContain('hello')
    expect(JSON.parse(result.config!)).toMatchObject({ navigationBarTitleText: 'Home' })
    expect(result.script).not.toContain('definePageJson')
  })

  it('keeps named models dynamic without treating text or other directives as legacy models', async () => {
    const source = `let foo = 1, bar = 2
export default { render() { return <view>
  <text v-custom={foo}>v-models</text>
  <Panel v-model:foo={foo} v-model:bar={bar} />
</view> } }`
    const result = await compileJsxFile(source, '/project/src/named.tsx')
    expect(result.template).toContain('data-wv-jsx-island')
    expect(result.script).toContain('onUpdate:foo')
    expect(result.script).toContain('onUpdate:bar')
    expect(result.diagnostics?.some(item => item.message.includes('v-custom'))).toBe(true)
    expect(result.diagnostics?.some(item => item.message.includes('v-models'))).toBe(false)
  })

  it('includes resolver-cycle warnings in JSX diagnostics', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-warning-cycle-'))
    const entry = path.join(root, 'page.tsx')
    await writeFile(path.join(root, 'a.tsx'), 'export { value } from "./b"')
    await writeFile(path.join(root, 'b.tsx'), 'export { value } from "./a"')
    const warnings: string[] = []
    const result = await compileJsxFile(
      'import { value } from "./a"; export default { render() { return value } }',
      entry,
      { warn: message => warnings.push(message) },
    )

    expect(warnings.some(message => message.includes('循环引用'))).toBe(true)
    expect(warnings).toEqual(result.diagnostics?.map(diagnostic => diagnostic.message))
  })

  it('compiles setup-returned static JSX render closures', async () => {
    const source = `
import { defineComponent } from 'wevu'
export default defineComponent({
  setup() {
    return () => <view><text>setup render</text></view>
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/setup/index.tsx', { isPage: true })
    expect(result.template).toBe('<view><text>setup render</text></view>')
    expect(result.script).not.toContain('<view>')
    expect(result.script).not.toContain('createVNode')
  })

  it('falls back parenthesized member access in compiled JSX templates', async () => {
    const source = `
import { defineComponent } from 'wevu'
export default defineComponent({
  render() {
    return <view hidden={(following.data.value ?? []).length === 0}>草稿({(drafts.data.value ?? []).length})</view>
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/issue-987/index.tsx', { isPage: true })
    expect(result.template).not.toMatch(/\)\.length/)
    expect(result.template).toMatch(/hidden="\{\{__wv_bind_\d+\}\}"/)
    expect(result.script).toContain('__wv_bind_0')
  })

  it('returns the typed binding manifest from the direct JSX compiler', async () => {
    const source = `
import { defineComponent, ref } from 'wevu'
export default defineComponent({
  setup() {
    const title = ref('page')
    return () => <view title={title.value}>{title.value}</view>
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/manifest/index.tsx')

    expect(result.bindingManifest).toMatchObject({
      version: 1,
      sourceFile: '/project/src/pages/manifest/index.tsx',
    })
    expect(result.bindingManifest?.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'attribute', outputPath: 'title' }),
      expect.objectContaining({ kind: 'text', outputPath: 'title' }),
    ]))
    expect(result.script).toContain('__wevuBindingManifest')
  })

  it('records JSX bindings with their active loop scope', async () => {
    const source = `
import { defineComponent, ref } from 'wevu'
export default defineComponent({
  setup() {
    const rows = ref([{ title: 'row' }])
    return () => <view>{rows.value.map((row, index) => <text>{row.title + index}</text>)}</view>
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/scopes/index.tsx')
    const binding = result.bindingManifest?.bindings.find((item) => {
      return item.kind === 'text' && item.outputPath === 'rows'
    })

    expect(binding?.dependencies).toEqual([{
      root: 'rows',
      path: 'rows',
      updateMode: 'exact-path',
    }])
    expect(binding?.scopes).toEqual([
      { kind: 'root', depth: 0 },
      { kind: 'for', depth: 1, locals: ['row', 'index'] },
    ])
  })

  it('does not reuse a loop-local dependency filter outside its scope', async () => {
    const source = `export default {render() {
      return <view>{rows.map(row => <text>{row.title}</text>)}<text>{row.title}</text></view>
    }}`
    const { bindingManifest } = await compileJsxFile(source, '/src/list.tsx')
    const text = bindingManifest!.bindings.filter(binding => binding.kind === 'text')
    expect(text.map(binding => binding.sourcePaths)).toEqual([['rows'], ['row.title']])
  })

  it('keeps outer loop dependencies when nested JSX locals shadow their roots', async () => {
    const source = `
import { defineComponent, ref } from 'wevu'
export default defineComponent({
  setup() {
    const items = ref([{ children: [{ name: 'child' }] }])
    return () => (
      <view>
        {items.value.map((rows, rowIndex) => (
          <view>
            {rows.children.map((items, itemIndex) => (
              <text>{items.name + itemIndex + rowIndex}</text>
            ))}
          </view>
        ))}
      </view>
    )
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/nested-scopes/index.tsx')
    const binding = result.bindingManifest?.bindings.find((item) => {
      return item.kind === 'text' && item.outputPath === 'items'
    })

    expect(binding?.dependencies).toEqual([{
      root: 'items',
      path: 'items',
      updateMode: 'exact-path',
    }])
    expect(binding?.scopes).toEqual([
      { kind: 'root', depth: 0 },
      { kind: 'for', depth: 1, locals: ['rows', 'rowIndex'] },
      { kind: 'for', depth: 2, locals: ['items', 'itemIndex'] },
    ])
  })

  it('keeps setup captures required by an extracted JSX template', async () => {
    const source = `
import { defineComponent, ref } from 'wevu'
export default defineComponent({
  setup() {
    const count = ref(1)
    return () => <text>{count.value}</text>
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/setup-capture/index.tsx', { isPage: true })
    expect(result.template).toContain('{{count}}')
    expect(result.script).toMatch(/return\s*\{\s*count\s*\}/)
    expect(result.script).not.toContain('createVNode')
  })

  it('inlines JSX fragments and factories imported from sibling modules', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-shared-'))
    const shared = path.join(root, 'shared.tsx')
    const entry = path.join(root, 'page.tsx')
    await writeFile(shared, `
      export const sss = <><view>sss</view></>
      export const createPanel = (title: string) => <view className="panel"><text>{title}</text></view>
    `)
    await writeFile(entry, `
      import { sss, createPanel } from './shared'
      import { defineComponent } from 'wevu'
      export default defineComponent({ render() { return <view>{sss}{createPanel('标题')}</view> } })
    `)
    const result = await compileJsxFile(await readFile(entry, 'utf8'), entry)
    expect(result.template).toContain('<view>sss</view>')
    expect(result.template).toContain('<view class="panel"><text>{{\'标题\'}}</text></view>')
    expect(result.meta?.jsxDependencies).toEqual([shared])
  })

  it('keeps cross-file JSX binding ownership on the node that supplied the expression', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-binding-owner-'))
    const shared = path.join(root, 'shared.tsx')
    const entry = path.join(root, 'page.tsx')
    await writeFile(shared, [
      'export const sharedView = <text>{sharedState.label}</text>',
      'export const createPanel = value => <view>{value}</view>',
    ].join('\n'))
    const source = `
      import { sharedView, createPanel } from './shared'
      import { defineComponent } from 'wevu'
      export default defineComponent({
        data() { return { localTitle: 'local', sharedState: { label: 'shared' } } },
        render() { return <view>{sharedView}{createPanel(this.localTitle)}</view> },
      })
    `
    await writeFile(entry, source)

    const result = await compileJsxFile(source, entry, {
      bindingManifestSourceFile: 'src/pages/page.tsx',
      runtimeBindingManifest: 'diagnostic',
    })
    const sharedBinding = result.bindingManifest?.bindings.find(binding => binding.sourceRoots.includes('sharedState'))
    const localBinding = result.bindingManifest?.bindings.find(binding => binding.sourceRoots.includes('localTitle'))

    expect(sharedBinding).toMatchObject({
      sourceFile: 'src/pages/shared.tsx',
      sourceLocation: {
        start: expect.objectContaining({ line: 1 }),
      },
    })
    expect(localBinding?.sourceFile).toBeUndefined()
    expect(result.script).toContain('src/pages/shared.tsx')
  })

  it('resolves JSX fragments through re-export modules', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-reexport-'))
    const shared = path.join(root, 'shared.tsx')
    const barrel = path.join(root, 'barrel.tsx')
    const entry = path.join(root, 'page.tsx')
    await writeFile(shared, 'export const sss = <view>re-exported</view>')
    await writeFile(barrel, 'export { sss } from \'./shared\'')
    await writeFile(entry, `import { sss } from './barrel'
      import { defineComponent } from 'wevu'
      export default defineComponent({ render() { return <view>{sss}</view> } })`)
    const result = await compileJsxFile(await readFile(entry, 'utf8'), entry)
    expect(result.template).toContain('<view>re-exported</view>')
    expect(result.meta?.jsxDependencies).toEqual([barrel, shared])
  })

  it('resolves JSX fragments through namespace imports', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-namespace-'))
    const shared = path.join(root, 'shared.tsx')
    const entry = path.join(root, 'page.tsx')
    await writeFile(shared, 'export const sss = <view>namespace</view>')
    await writeFile(entry, `import * as fragments from './shared'
      import { defineComponent } from 'wevu'
      export default defineComponent({ render() { return <view>{fragments.sss}</view> } })`)
    const result = await compileJsxFile(await readFile(entry, 'utf8'), entry)
    expect(result.template).toContain('<view>namespace</view>')
    expect(result.meta?.jsxDynamicIslands).toEqual([])
  })

  it('statically expands imported JSX factory closures', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-island-'))
    const shared = path.join(root, 'shared.tsx')
    const entry = path.join(root, 'page.tsx')
    await writeFile(shared, 'export const createPanel = (factory: () => any) => factory()')
    await writeFile(entry, `import { createPanel } from './shared'
      import { defineComponent } from 'wevu'
      export default defineComponent({ render() { return <view>{createPanel(() => <text>dynamic</text>)}</view> } })`)
    const result = await compileJsxFile(await readFile(entry, 'utf8'), entry)
    expect(result.template).toContain('<view><text>dynamic</text></view>')
    expect(result.template).not.toContain('data-wv-jsx-island')
    expect(result.script).not.toContain('__wv_jsx_islands')
    expect(result.script).not.toContain('from "vue"')
    expect(result.meta?.jsxDynamicIslands).toEqual([])
  })

  it('records free variables and this in dynamic island capture metadata', async () => {
    const source = `
import { defineComponent } from 'wevu'
const renderDynamic = value => value
export default defineComponent({
  render() {
    return <view>{renderDynamic(this.count)}</view>
  },
})`
    const result = await compileJsxFile(source, '/project/src/pages/capture/index.tsx')
    expect(result.meta?.jsxDynamicIslands?.[0]?.captures).toContain('this')
  })
  const defaultPlatform = getMiniProgramTemplatePlatform()

  it('compiles render JSX to wxml template and script wrapper', async () => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  methods: {
    tap() {},
  },
  render() {
    return <view className="box" onTap={this.tap}>hello</view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/index/index.tsx', {
      isPage: true,
    })

    expect(result.template).toContain('<view')
    expect(result.template).toContain('class="box"')
    expect(result.template).toContain('bindtap="tap"')
    expect(result.script).toContain('createWevuComponent')
    expect(result.script).not.toContain('<view')
  })

  it('leaves JSX component registration to the logical entry when requested', async () => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  render() {
    return <view>logical entry component</view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/components/card.tsx', {
      skipComponentTransform: true,
    })

    expect(result.script).toContain('export default')
    expect(result.script).not.toContain('createWevuComponent')
  })

  it('skips json macro metadata when tsx source has no json macro call', async () => {
    const source = `
import { defineComponent } from 'wevu'

const definePageJsonValue = 'not a macro'

export default defineComponent({
  render() {
    return <view>{definePageJsonValue}</view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/no-json-macro/index.tsx', {
      isPage: true,
    })

    expect(result.template).toContain('<view')
    expect(result.meta?.jsonMacroHash).toBeUndefined()
    expect(result.script).toContain('definePageJsonValue')
  })

  it('supports class attribute in tsx render', async () => {
    const source = `
import { defineComponent } from 'vue'

export default defineComponent({
  render() {
    return <view class="panel"><text class="title">ok</text></view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/class/index.tsx', {
      isPage: true,
    })

    expect(result.template).toContain('class="panel"')
    expect(result.template).toContain('class="title"')
  })

  it('compiles map and inline handlers', async () => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  data() {
    return {
      list: [1, 2, 3],
    }
  },
  methods: {
    click(v) {
      return v
    },
  },
  render() {
    return <view>{this.list.map((item, index) => <view key={index} onTap={() => this.click(item)}>{item}</view>)}</view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/list/index.tsx', {
      isPage: true,
    })

    expect(result.template).toContain(`${defaultPlatform.directives.forAttr}=`)
    expect(result.template).toContain('data-wi-tap=')
    expect(result.script).toContain('__weapp_vite_inline_map')
    expect(result.script).not.toContain('<view')
  })

  it('renders spaced mustache when interpolation mode is spaced', async () => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  data() {
    return {
      ok: true,
      list: [1],
    }
  },
  render() {
    return <view hidden={this.ok}>{this.list.map((item, index) => <text key={index}>{item}</text>)}</view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/jsx/mustache.tsx', {
      isPage: true,
      template: {
        mustacheInterpolation: 'spaced',
      },
    })

    expect(result.template).toContain('hidden="{{ ok }}"')
    expect(result.template).toContain(`${defaultPlatform.directives.forAttr}="{{ list }}"`)
    expect(result.template).toContain('{{ item }}')
  })

  it.each([
    ['alipay', 'a:for', 'a:key'],
    ['tt', 'tt:for', 'tt:key'],
  ])('renders %s structural directives for tsx templates', async (platform, forAttr, keyAttr) => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  data() {
    return {
      list: [1, 2],
    }
  },
  render() {
    return <view>{this.list.map((item, index) => <text key={index}>{item}</text>)}</view>
  },
})
`

    const result = await compileJsxFile(source, `/project/src/pages/${platform}/index.tsx`, {
      isPage: true,
      template: {
        platform: getMiniProgramTemplatePlatform(platform as any),
      },
    })

    expect(result.template).toContain(`${forAttr}="{{list}}"`)
    expect(result.template).toContain(`${keyAttr}="index"`)
  })

  it.each([
    [
      'weapp',
      'onGetRealtimePhoneNumber={this.handleRealtimePhone}',
      ['bindgetphonenumber="handlePhone"', 'bindgetrealtimephonenumber="handleRealtimePhone"'],
    ],
    ['tt', '', ['bindgetphonenumber="handlePhone"']],
    ['alipay', '', ['onGetPhoneNumber="handlePhone"']],
  ] as const)('uses the %s catalog event aliases for native JSX attributes', async (platform, extraAttribute, expectedAttrs) => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  render() {
    return <button onGetPhoneNumber={this.handlePhone} ${extraAttribute} />
  },
})
`
    const result = await compileJsxFile(source, `/project/src/pages/${platform}/events.tsx`, {
      template: {
        platform: getMiniProgramTemplatePlatform(platform),
      },
    })

    for (const expectedAttr of expectedAttrs) {
      expect(result.template).toContain(expectedAttr)
    }
  })

  it('preserves exact WeChat host event attribute spellings', async () => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  render() {
    return <view>
      <video onFullScreenChange={this.handleFullScreen} />
      <map onCalloutTap={this.handleCallout} />
      <page-container onBeforeEnter={this.handleBeforeEnter} />
      <button onCreateLiveActivity={this.handleCreateLiveActivity} />
    </view>
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/weapp/exact-events.tsx', {
      template: {
        platform: getMiniProgramTemplatePlatform('weapp'),
      },
    })

    expect(result.template).toContain('bindfullscreenchange="handleFullScreen"')
    expect(result.template).toContain('bindcallouttap="handleCallout"')
    expect(result.template).toContain('bind:beforeenter="handleBeforeEnter"')
    expect(result.template).toContain('createliveactivity="handleCreateLiveActivity"')
  })

  it.each([
    [
      'weapp',
      ['bindtouchstart', 'bindtouchmove', 'bindtouchend', 'bindtouchcancel', 'bindlongpress'],
    ],
    [
      'tt',
      ['bindtouchstart', 'bindtouchmove', 'bindtouchend', 'bindtouchcancel', 'bindlongpress'],
    ],
    [
      'alipay',
      ['onTouchStart', 'onTouchMove', 'onTouchEnd', 'onTouchCancel', 'onLongTap'],
    ],
  ] as const)('maps shared %s host events to executable attributes', async (platform, expectedAttrs) => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  render() {
    return <text
      onTouchStart={this.handleTouchStart}
      onTouchMove={this.handleTouchMove}
      onTouchEnd={this.handleTouchEnd}
      onTouchCancel={this.handleTouchCancel}
      onLongPress={this.handleLongPress}
    />
  },
})
`
    const result = await compileJsxFile(source, `/project/src/pages/${platform}/shared-events.tsx`, {
      template: {
        platform: getMiniProgramTemplatePlatform(platform),
      },
    })

    for (const expectedAttr of expectedAttrs) {
      expect(result.template).toContain(`${expectedAttr}=`)
    }
  })

  it('keeps non-aliased native JSX event casing significant', async () => {
    const source = `
import { defineComponent } from 'wevu'

export default defineComponent({
  render() {
    return <swiper onAnimationfinish={this.handleNative} onAnimationFinish={this.handleCamel} />
  },
})
`
    const result = await compileJsxFile(source, '/project/src/pages/weapp/animation.tsx', {
      template: {
        platform: getMiniProgramTemplatePlatform('weapp'),
      },
    })

    expect(result.template).toContain('bindanimationfinish="handleNative"')
    expect(result.template).toContain('bind:animation-finish="handleCamel"')
  })

  it('erases page route declarations while extracting independent JSON macro config from tsx source', async () => {
    const source = `
import { defineComponent } from 'wevu'
import { definePageJson } from 'weapp-vite'
import { definePage as page } from 'wevu/router'

page({ name: 'jsx', meta: { title: 'JSX route' } })

definePageJson({
  navigationBarTitleText: 'JSX 页面',
})

export default defineComponent({
  render() {
    return <view>json</view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/jsx/index.tsx', {
      isPage: true,
      json: {
        defaults: {
          page: {
            enablePullDownRefresh: true,
          },
        },
      },
    })

    expect(result.config).toBeTruthy()
    const parsed = JSON.parse(result.config!) as Record<string, unknown>
    expect(parsed.navigationBarTitleText).toBe('JSX 页面')
    expect(parsed.enablePullDownRefresh).toBe(true)
    expect(result.script).not.toContain('definePageJson(')
    expect(result.script).not.toMatch(/from\s*['"]weapp-vite['"]/)
    expect(result.script).not.toMatch(/from\s*['"]wevu\/router['"]/)
    expect(result.script).not.toMatch(/\bpage\s*\(/)
    expect(result.script).toContain('virtual:weapp-vite/runtime')
    expect(result.meta?.jsonMacroHash).toBeTruthy()
  })

  it('does not inject invalid page share config keys from wevu share hooks', async () => {
    const source = `
import { defineComponent, onShareAppMessage, onShareTimeline } from 'wevu'
import { definePageJson } from 'weapp-vite'

definePageJson({
  navigationBarTitleText: 'JSX 分享页',
})

export default defineComponent({
  setup() {
    onShareAppMessage(() => ({ title: 'share' }))
    onShareTimeline(() => ({ title: 'timeline' }))
  },
  render() {
    return <view>share</view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/jsx/share.tsx', {
      isPage: true,
    })

    expect(result.config).toBeTruthy()
    const parsed = JSON.parse(result.config!)
    expect(parsed.navigationBarTitleText).toBe('JSX 分享页')
    expect(parsed.enableShareAppMessage).toBeUndefined()
    expect(parsed.enableShareTimeline).toBeUndefined()
  })

  it('infers usingComponents from jsx imports and template tags', async () => {
    const resolveUsingComponentPath = vi.fn(async (_importSource: string, _filename: string, info?: { localName: string }) => {
      if (info?.localName === 'TButton') {
        return 'tdesign-miniprogram/button/button'
      }
      return undefined
    })

    const resolveUsingComponent = vi.fn(async (tag: string) => {
      if (tag === 't-cell-group') {
        return {
          name: tag,
          from: 'tdesign-miniprogram/cell-group/cell-group',
        }
      }
      return undefined
    })

    const source = `
import { defineComponent } from 'wevu'
import TButton from '@/components/TButton'

export default defineComponent({
  render() {
    return <view><TButton /><t-cell-group /></view>
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/jsx/auto.tsx', {
      isPage: true,
      autoUsingComponents: {
        resolveUsingComponentPath,
      },
      autoImportTags: {
        resolveUsingComponent,
      },
    })

    expect(result.config).toBeTruthy()
    expect(JSON.parse(result.config!)).toEqual({
      usingComponents: {
        't-cell-group': 'tdesign-miniprogram/cell-group/cell-group',
        't-button': 'tdesign-miniprogram/button/button',
      },
    })
    expect(resolveUsingComponentPath).toHaveBeenCalledWith(
      '@/components/TButton',
      '/project/src/pages/jsx/auto.tsx',
      expect.objectContaining({
        localName: 'TButton',
        importedName: 'default',
        kind: 'default',
      }),
    )
    expect(resolveUsingComponent).toHaveBeenCalledWith('t-cell-group', '/project/src/pages/jsx/auto.tsx')
  })

  it('prefers autoUsingComponents when resolver conflicts', async () => {
    const autoUsingWarn = vi.fn()

    const source = `
import { defineComponent } from 'wevu'
import TButton from '@/components/TButton'

export default defineComponent({
  render() {
    return <TButton />
  },
})
`

    const result = await compileJsxFile(source, '/project/src/pages/jsx/conflict.tsx', {
      autoUsingComponents: {
        resolveUsingComponentPath: async () => 'tdesign-miniprogram/button/button-from-import',
        warn: autoUsingWarn,
      },
      autoImportTags: {
        resolveUsingComponent: async (tag: string) => {
          if (tag === 'TButton') {
            return {
              name: tag,
              from: 'tdesign-miniprogram/button/button-from-tag',
            }
          }
          return undefined
        },
      },
    })

    expect(result.config).toBeTruthy()
    expect(result.template).toContain('<t-button ')
    expect(JSON.parse(result.config!).usingComponents['t-button']).toBe('tdesign-miniprogram/button/button-from-import')
    expect(autoUsingWarn).toHaveBeenCalledTimes(1)
  })

  it('supports oxc auto-component analysis through compileJsxFile options', async () => {
    const resolveUsingComponentPath = vi.fn(async (_importSource: string, _filename: string, info?: { localName: string }) => {
      if (info?.localName === 'TButton') {
        return 'tdesign-miniprogram/button/button'
      }
      return undefined
    })

    const source = `
import { defineComponent as defineWevuComponent } from 'wevu'
import TButton from '@/components/TButton'

const page = defineWevuComponent({
  render() {
    return <view><TButton /></view>
  },
})

export default page
`

    const result = await compileJsxFile(source, '/project/src/pages/jsx/oxc-auto.tsx', {
      astEngine: 'oxc',
      autoUsingComponents: {
        resolveUsingComponentPath,
      },
    })

    expect(result.config).toBeTruthy()
    expect(JSON.parse(result.config!)).toEqual({
      usingComponents: {
        't-button': 'tdesign-miniprogram/button/button',
      },
    })
    expect(resolveUsingComponentPath).toHaveBeenCalledWith(
      '@/components/TButton',
      '/project/src/pages/jsx/oxc-auto.tsx',
      expect.objectContaining({
        localName: 'TButton',
        importedName: 'default',
        kind: 'default',
      }),
    )
  })
})
