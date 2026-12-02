import type { ElementNode, TemplateChildNode } from '@vue/compiler-core'
import { runInNewContext } from 'node:vm'
import { baseParse, NodeTypes } from '@vue/compiler-core'
import { describe, expect, it, vi } from 'vitest'
import { buildClassStyleComputedCode } from '../transform/classStyleComputed'
import { compileVueTemplateToWxml, getMiniProgramTemplatePlatform } from './template'

const WHITESPACE_RE = /\s/g
const INLINE_OBJECT_PROP_RE = /prop="\{\{\s*\{[^}]+\}\s*\}\}"/
const DATA_TITLE_BIND_RE = /data-title="\{\{__wv_bind_\d+\}\}"/
const INTERPOLATION_BIND_INDEX_RE = /\{\{__wv_bind_\d+\[[^\]]+\]\}\}/
const DEFAULT_TEMPLATE_PLATFORM = getMiniProgramTemplatePlatform()
const DEFAULT_DIRECTIVES = DEFAULT_TEMPLATE_PLATFORM.directives
const IF_BIND_RE = new RegExp(`${DEFAULT_TEMPLATE_PLATFORM.directives.ifAttr}="\\{\\{__wv_bind_\\d+\\}\\}"`)
const FOR_BIND_RE = new RegExp(`${DEFAULT_TEMPLATE_PLATFORM.directives.forAttr}="\\{\\{__wv_bind_\\d+\\}\\}"`)

function forwardedSlotWrappers(code: string) {
  const attrs = (node: ElementNode) => Object.fromEntries(node.props.flatMap(prop =>
    prop.type === NodeTypes.ATTRIBUTE ? [[prop.name, prop.value?.content ?? '']] : [],
  ))
  const wrappers: Array<{ owner: string, tag: string, attrs: Record<string, string>, slot: Record<string, string> }> = []
  const visit = (nodes: TemplateChildNode[], owner = '') => {
    for (const node of nodes) {
      if (node.type !== NodeTypes.ELEMENT) {
        continue
      }
      const outlet = node.children.find(child => child.type === NodeTypes.ELEMENT && child.tag === 'slot')
      if (outlet?.type === NodeTypes.ELEMENT) {
        wrappers.push({ owner, tag: node.tag, attrs: attrs(node), slot: attrs(outlet) })
      }
      visit(node.children, node.tag)
    }
  }
  visit(baseParse(code).children)
  return wrappers
}

function expectNativeThirdPartySlotOutput(
  template: string,
  expected: string[],
  options?: Parameters<typeof compileVueTemplateToWxml>[2],
) {
  const { code, scopedSlotComponents } = compileVueTemplateToWxml(
    template.trim(),
    '/project/src/pages/third-party-native-slots/index.vue',
    {
      scopedSlotsRequireProps: false,
      ...options,
    },
  )
  const normalizedCode = code.replace(WHITESPACE_RE, '')

  for (const item of expected) {
    expect(normalizedCode).toContain(item.replace(WHITESPACE_RE, ''))
  }
  expect(code).not.toContain('generic:scoped-slots-')
  expect(scopedSlotComponents).toBeUndefined()
}

function buildComputedCode(bindings: NonNullable<ReturnType<typeof compileVueTemplateToWxml>['classStyleBindings']>) {
  return buildClassStyleComputedCode(bindings, {
    normalizeClassName: '__wevuNormalizeClass',
    normalizeStyleName: '__wevuNormalizeStyle',
    unrefName: '__wevuUnref',
  })
}

function expectScopedSlotComputed(
  script: string | undefined,
  _expectedExp: string,
  expectedFragments: string[],
) {
  expect(script).toBeTruthy()
  for (const fragment of expectedFragments) {
    expect(script).toContain(fragment)
  }
  expect(script).not.toContain('this.__wvOwner.func')
}

describe('compileVueTemplateToWxml', () => {
  it('normalizes JavaScript numeric literals for WXML expressions', () => {
    const template = `
<view
  :data-binary="0b1010_0001_1000_0101"
  :data-octal="0o2_2_5_6"
  :data-hex="0xA0_B0_C0"
  :data-bigint="1_000_000_000_000_000_000_000n"
>
  {{ 1_050.95 }}
</view>
<view>{{ 5n / 2n }}</view>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/issue-852/index.vue')

    expect(code).toContain('data-binary="{{41349}}"')
    expect(code).toContain('data-octal="{{1198}}"')
    expect(code).toContain('data-hex="{{10531008}}"')
    expect(code).toContain(`data-bigint="{{'1000000000000000000000'}}"`)
    expect(code).toContain('{{1050.95}}')
    expect(code).toMatch(/\{\{__wv_bind_\d+\}\}/)
    expect(classStyleBindings).toContainEqual(expect.objectContaining({
      exp: '5n / 2n',
      type: 'bind',
    }))
    expect(code).not.toMatch(/(?:\d_\d|0[bxo]|\d+n\b)/i)
  })

  it('rewrites nullish coalescing in bindings', () => {
    const template = `
<t-icon :name="item.icon ?? 'app'" />
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/components/QuickActionGrid/index.vue')

    const normalized = code.replace(WHITESPACE_RE, '')
    expect(normalized).toContain(`name="{{item.icon!=null?item.icon:'app'}}"`)
    expect(code).not.toContain('??')
  })

  it('rewrites optional chaining nested in nullish coalescing bindings', () => {
    const template = `
<view>{{ a?.b?.d ?? 4 }}</view>
<view>{{ a?.b?.d || 4 }}</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/issue-805/index.vue')

    const normalized = code.replace(WHITESPACE_RE, '')
    expect(normalized).not.toContain('?.')
    expect(normalized).not.toContain('??')
    expect(normalized).toContain('a==null?undefined:a.b==null?undefined:a.b.d')
    expect(normalized).toContain('!=null?')
    expect(normalized).toContain(':4')
  })

  it('does not emit parenthesized member access after nullish coalescing', () => {
    const template = `
<view v-if="(following.data.value ?? []).length === 0">empty</view>
<text>草稿({{ (drafts.data.value ?? []).length }})</text>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/drafts/index.vue')
    const normalized = code.replace(WHITESPACE_RE, '')

    expect(code).not.toContain('??')
    expect(normalized).not.toMatch(/\)\.length/)
    expect(code).toMatch(IF_BIND_RE)
    expect(code).toMatch(/\{\{__wv_bind_\d+\}\}/)
  })

  it('does not emit parenthesized member access for logical or ternary objects', () => {
    const templates = [
      '<view v-if="(following.data.value || []).length === 0">x</view>',
      '<view v-if="(ok ? items : []).length === 0">x</view>',
      '<view v-if="(a?.b ?? []).length === 0">x</view>',
      '<view v-if="(a + b).length === 0">x</view>',
      '<view v-if="(items).length === 0">x</view>',
    ]

    for (const template of templates) {
      const { code } = compileVueTemplateToWxml(template, '/project/src/pages/drafts/index.vue')
      const normalized = code.replace(WHITESPACE_RE, '')
      expect(normalized).not.toMatch(/\)\.(?:length|[A-Za-z_$])/)
      expect(normalized).not.toMatch(/\)\[/)
      expect(code).toMatch(IF_BIND_RE)
    }
  })

  it('rewrites optional chaining in template expressions', () => {
    const template = `
<view :title="routeMeta?.title || '首页'">{{ routeMeta?.group || '模块' }}</view>
<view v-if="scene?.kpis">{{ scene?.summary }}</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/components/RetailPageShell/index.vue')
    const normalized = code.replace(WHITESPACE_RE, '')

    expect(normalized).not.toContain('?.')
    expect(normalized).toContain(`routeMeta==null?undefined:routeMeta.title`)
    expect(normalized).toContain(`routeMeta==null?undefined:routeMeta.group`)
    expect(normalized).toContain(`scene==null?undefined:scene.kpis`)
    expect(normalized).toContain(`scene==null?undefined:scene.summary`)
  })

  it('formats generated wxml when enabled without touching default compact output', () => {
    const template = `
<view class="page">
  <view>
    <view />
  </view>
</view>
    `.trim()

    const compact = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')
    const formatted = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue', {
      formatWxml: true,
    })

    expect(compact.code).toBe('<view class="page"><view><view /></view></view>')
    expect(formatted.code).toBe([
      '<view class="page">',
      '  <view>',
      '    <view />',
      '  </view>',
      '</view>',
      '',
    ].join('\n'))
  })

  it('keeps text-bearing elements inline during wxml formatting', () => {
    const template = `
<view>
  <text>Hello {{ name }}</text>
  <view><text>Nested</text></view>
</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue', {
      formatWxml: true,
    })

    expect(code).toContain('  <text>Hello {{name}}</text>\n')
    expect(code).toContain('  <view>\n    <text>Nested</text>\n  </view>\n')
  })

  it('keeps greater-than markers inside attribute values during wxml formatting', () => {
    const template = `
<view>
  <VueCard
    :title="\`页面 -> Vue（\${mode}）\`"
    subtitle="页面 -> Vue 静态链路"
  />
</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/component-interop/index.vue', {
      formatWxml: true,
    })

    expect(code).toContain('title="{{\'页面 -> Vue（\'+mode+\'）\'}}"')
    expect(code).toContain('subtitle="页面 -> Vue 静态链路"')
    expect(code).not.toContain('页面 ->\n')
  })

  it('collects component prop binding paths for auto function prop snapshots', () => {
    const template = `
<view :callback="callback" />
<Child
  :callback="callback"
  :title="title"
  :subtitle="meta.title"
  :on-save="handlers.save"
  :class="classes"
  :ref="childRef"
  :key="id"
  :dynamic="callbacks[id]"
  :handler="callbacks[id]"
  :selected="data.userId"
  @tap="callback"
/>
<van-cell :change="handlers.change" />
    `.trim()

    const result = compileVueTemplateToWxml(
      template,
      '/project/src/components/FunctionProps/index.vue',
      { functionPropNames: [/^(?:handler|on-.+)$/], wevuComponentTags: ['van-cell'] },
    )

    expect(result.code).toContain('subtitle="{{meta.title}}"')
    expect(result.code).toContain('on-save="{{__wv_bind_0}}"')
    expect(result.code).toContain('dynamic="{{callbacks[id]}}"')
    expect(result.code).toContain('handler="{{__wv_bind_1}}"')
    expect(result.code).toContain('selected="{{data.userId}}"')
    expect(result.code).toContain('change="{{handlers.change}}"')
    expect(result.functionPropPaths).toEqual(['callback', 'title', 'meta.title', '__wv_bind_0', '__wv_bind_1', 'data.userId', 'handlers.change'])
    expect(result.classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.exp === 'handlers.save')).toBe(true)
    expect(result.classStyleBindings?.some(binding => binding.name === '__wv_bind_1' && binding.exp === 'callbacks[id]')).toBe(true)
    expect(result.classStyleBindings?.some(binding => binding.exp === 'handlers.change')).toBe(false)
    expect(result.classStyleBindings?.some(binding => binding.exp === 'callbacks[id]' && binding.name !== '__wv_bind_1')).toBe(false)
  })

  it('does not infer runtime function prop bindings from event-like prop names', () => {
    const template = `
<Child
  :on-save="handlers.save"
  :change="handlers.change"
  :handler="callbacks[id]"
/>
    `.trim()

    const result = compileVueTemplateToWxml(
      template,
      '/project/src/components/FunctionProps/index.vue',
    )

    expect(result.code).toContain('on-save="{{handlers.save}}"')
    expect(result.code).toContain('change="{{handlers.change}}"')
    expect(result.code).toContain('handler="{{callbacks[id]}}"')
    expect(result.code).not.toContain('__wv_bind_')
    expect(result.functionPropPaths).toEqual(['handlers.save', 'handlers.change'])
    expect(result.classStyleBindings).toBeUndefined()
  })

  it('inlines static object literal in v-bind attribute expression by default', () => {
    const template = `
<InfoBanner :root="{ name: 'home', active: true, nested: { count: 1 }, items: ['a', 2] }" />
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    const normalized = code.replace(WHITESPACE_RE, '')
    expect(normalized).toContain(`root="{{{name:'home',active:true,nested:{count:1},items:['a',2]}}}"`)
    expect(code).toContain(`root="{{ {`)
    expect(code).not.toContain('root="{{{')
    expect(classStyleBindings).toBeUndefined()
  })

  it('separates trailing object braces from compact mustache delimiters in component bindings', () => {
    const template = `<ResultPreview :preview="preview || { rawValueText: '—', valueText: '—' }" />`

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`preview="{{preview || { rawValueText: '—', valueText: '—' } }}"`)
    expect(code).not.toContain(`preview="{{preview || { rawValueText: '—', valueText: '—' }}}"`)
  })

  it('compacts multiline static object literals for WXML attributes', () => {
    const template = `
<InfoBanner
  :customStyle="{
    backgroundColor: '#fff',
    display: 'flex',
    justifyContent: 'center',
  }"
/>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`custom-style="{{ {backgroundColor:'#fff',display:'flex',justifyContent:'center'} }}"`)
    expect(code).not.toContain('custom-style="{{ {\n')
    expect(classStyleBindings).toBeUndefined()
  })

  it('wraps dynamic object literal in v-bind attribute expression', () => {
    const template = `
<InfoBanner :root="{ a: title }" />
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    const normalized = code.replace(WHITESPACE_RE, '')
    expect(normalized).toContain(`root="{{__wv_bind_0}}"`)
    expect(code).not.toContain('root="{{{')
    expect(classStyleBindings).toBeDefined()
    expect(classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.type === 'bind')).toBe(true)
  })

  it('prefers props named data in generated style computed bindings', () => {
    const template = `
<view :style="{ color: data.color, fontSize: data.size + 'rpx' }" />
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/components/DataProp/index.vue')
    const computedCode = buildComputedCode(classStyleBindings ?? [])

    expect(code).toContain('style="{{__wv_style_0}}"')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"data",this.data)')
    expect(computedCode).not.toContain('this.$state')
  })

  it('rewrites defineProps destructure aliases in template expressions', () => {
    const template = `
<view :class="{ [y]: y }" :data-value="y">{{ y }}</view>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-600/index.vue',
      {
        propsAliases: {
          y: 'x',
        },
      },
    )
    const computedCode = buildComputedCode(classStyleBindings ?? [])

    expect(code).toContain('data-value="{{y}}"')
    expect(code).toContain('{{y}}')
    expect(code).not.toContain('{{x}}')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"x",this.y,true)')
    expect(computedCode).not.toContain('__wevuResolvePropValue(this,"y",this.y)')
  })

  it('keeps props aliases separate from same-name setup bindings', () => {
    const template = `
<view :class="{ [y]: y }" :data-alias="y">{{ y }}</view>
<view :class="{ [x]: x }" :data-setup="x">{{ x }}</view>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-600/index.vue',
      {
        propsAliases: {
          y: 'x',
        },
      },
    )
    const computedCode = buildComputedCode(classStyleBindings ?? [])

    expect(code).toContain('data-alias="{{y}}"')
    expect(code).toContain('data-setup="{{x}}"')
    expect(code).toContain('{{y}}')
    expect(code).toContain('{{x}}')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"x",this.y,true)')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"x",this.x)')
    expect(computedCode).not.toContain('__wevuResolvePropValue(this,"y",this.y)')
  })

  it('uses compact runtime props helper for complex class/style/v-show aliases', () => {
    const template = `
<view
  class="issue600-complex"
  :class="[y && (y + '-alias'), { [x]: x && y, visible: visible && y !== 'hidden' }, y ? ['nested', { ready: x === 'issue-600-setup' }] : []]"
  :style="[{ color: theme.color }, y ? { fontSize: size + 'rpx' } : null]"
  v-show="visible && y !== 'hidden'"
  :data-alias="y"
>
  {{ y }}
</view>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-600/index.vue',
      {
        propsAliases: {
          y: 'x',
        },
      },
    )
    const computedCode = buildComputedCode(classStyleBindings ?? [])

    expect(code).toContain('class="{{__wv_cls_0}}"')
    expect(code).toContain('style="{{__wv_style_0}}"')
    expect(code).toContain('data-alias="{{y}}"')
    expect(computedCode).toContain('issue600-complex')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"x",this.y,true)')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"x",this.x)')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"visible",this.visible)')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"theme",this.theme)')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"size",this.size)')
    expect(computedCode).toContain('__wevuResolvePropValue(this,"x",this.y,true)')
    expect(computedCode).not.toContain('__wevuResolvePropValue(this,"y",this.y)')
  })

  it('inlines object literal in v-bind attribute expression when enabled', () => {
    const template = `
<icon :prop="{ active: props.event.isMyFavorite }" />
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { objectLiteralBindMode: 'inline' },
    )

    expect(code).toMatch(INLINE_OBJECT_PROP_RE)
    expect(code).not.toContain('prop="{{{')
    expect(classStyleBindings).toBeUndefined()
  })

  it('supports wxs change listeners via v-bind argument with namespace', () => {
    const template = `
<wxs module="swipe">
  module.exports = {}
</wxs>
<view
  :closed="closed"
  :leftWidth="leftWidth"
  :change:closed="swipe.onCloseChange"
  :change:leftWidth="swipe.initLeftWidth"
/>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/components/swipeout/index.vue',
    )

    expect(code).toContain('closed="{{closed}}"')
    expect(code).toContain('leftWidth="{{leftWidth}}"')
    expect(code).toContain('change:closed="{{swipe.onCloseChange}}"')
    expect(code).toContain('change:leftWidth="{{swipe.initLeftWidth}}"')
  })

  it('supports Vue 3.4 v-bind shorthand for static props', () => {
    const template = `
<view :visible :foo-bar />
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
    )

    expect(code).toContain('visible="{{visible}}"')
    expect(code).toContain('foo-bar="{{fooBar}}"')
  })

  it('supports Vue 3.4 v-bind shorthand for dynamic component is', () => {
    const template = `
<component :is />
    `.trim()

    const { code, diagnostics } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
    )

    expect(code).toContain('<component data-is="{{is}}"></component>')
    expect(diagnostics).not.toContainEqual(expect.objectContaining({
      message: '<component> 未提供 :is 绑定，将按普通元素处理。',
    }))
  })

  it('renders mustache with spaces when interpolation mode is spaced', () => {
    const template = `
<view v-if="ok" :prop="value" :class="dynamicClass" v-show="visible">{{ text }}</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { mustacheInterpolation: 'spaced' },
    )

    expect(code).toContain(`${DEFAULT_DIRECTIVES.ifAttr}="{{ ok }}"`)
    expect(code).toContain('prop="{{ value }}"')
    expect(code).toContain('class="{{ __wv_cls_0 }}"')
    expect(code).toContain('style="{{ __wv_style_0 }}"')
    expect(code).toContain('{{ text }}')
  })

  it('decodes html entities without falling back template source', () => {
    const template = `
<view v-if="ok" title="a &amp; b">{{ label }} &amp; more</view>
    `.trim()

    const { code, diagnostics } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { mustacheInterpolation: 'spaced' },
    )

    expect(code).toContain(`${DEFAULT_DIRECTIVES.ifAttr}="{{ ok }}"`)
    expect(code).toContain('title="a &amp; b"')
    expect(code).toContain('{{ label }}')
    expect(code).not.toContain('v-if="ok"')
    expect(diagnostics).not.toContainEqual(expect.objectContaining({
      message: expect.stringContaining('decodeEntities'),
    }))
  })

  it('maps common html tags to builtin wxml tags in vue templates', () => {
    const template = `
<div class="card" @tap="onTap">
  <span>{{ title }}</span>
  <img :src="cover" />
  <a url="/pages/detail/index">详情</a>
  <table><tbody><tr><td>单元格</td></tr></tbody></table>
</div>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('<view class="div card" bindtap="onTap">')
    expect(code).toContain('<text class="span">{{title}}</text>')
    expect(code).toContain('<image class="img" src="{{cover}}" />')
    expect(code).toContain('<navigator class="a" url="/pages/detail/index">详情</navigator>')
    expect(code).toContain('<view class="table"><view class="tbody"><view class="tr"><view class="td">单元格</view></view></view></view>')
    expect(code).not.toContain('data-wd-tap')
    expect(code).not.toContain('<div')
    expect(code).not.toContain('<span')
    expect(code).not.toContain('<img')
    expect(code).not.toContain('<a ')
  })

  it('supports overriding html tag mapping per compile option', () => {
    const template = `
<section><span>hello</span></section>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue', {
      htmlTagToWxml: {
        section: 'scroll-view',
        span: 'view',
      },
    })

    expect(code).toContain('<scroll-view class="section"><view class="span">hello</view></scroll-view>')
  })

  it('allows disabling html tag mapping explicitly', () => {
    const template = `
<div><span>hello</span></div>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue', {
      htmlTagToWxml: false,
    })

    expect(code).toContain('<div><span>hello</span></div>')
    expect(code).not.toContain('<view><text>hello</text></view>')
  })

  it('normalizes component tags to kebab-case when html mapping is enabled', () => {
    const template = `
<div>
  <HelloCard />
  <hello-card />
  <HelloCard>
    <template #header><view>Header</view></template>
  </HelloCard>
</div>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue', {
      scopedSlotsRequireProps: false,
    })

    expect(code).toContain('<view class="div">')
    expect(code).toContain('<hello-card />')
    expect(code).toContain('<hello-card />')
    expect(code).toContain('<hello-card ')
    expect(code).not.toContain('<HelloCard')
  })

  it('normalizes scoped slot host component names to match usingComponents keys', () => {
    const template = `
<PascalCard v-slot="{ value }">
  <view>{{ value }}</view>
</PascalCard>
    `.trim()

    const { scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: false,
      },
    )

    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.hostComponentName).toBe('pascal-card')
  })

  it('treats mapped html tags as builtin elements rather than component nodes', () => {
    const template = `
<span @tap="onTap">text</span>
<div layout-host="dialog-host" />
    `.trim()

    const { code, diagnostics, layoutHosts } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('<text class="span" bindtap="onTap">text</text>')
    expect(code).not.toContain('data-wd-tap')
    expect(layoutHosts).toBeUndefined()
    expect(diagnostics).toContainEqual(expect.objectContaining({
      message: 'layout-host 仅支持声明在组件节点上，当前节点已忽略。',
    }))
  })

  it('applies html tag mapping inside structural directives', () => {
    const template = `
<div v-if="ok">
  <span v-for="item in list" :key="item">{{ item }}</span>
</div>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.ifAttr}="{{ok}}"><view class="div">`)
    expect(code).toContain(`<text class="span" ${DEFAULT_DIRECTIVES.forAttr}="{{list}}" ${DEFAULT_DIRECTIVES.forItemAttr}="item"`)
    expect(code).toContain('{{item}}</text>')
    expect(code).not.toContain('<div ')
    expect(code).not.toContain('<span ')
  })

  it('merges partial html tag overrides with the default mapping table', () => {
    const template = `
<div><span>hello</span><img src="/cover.png" /></div>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue', {
      htmlTagToWxml: {
        span: 'view',
      },
    })

    expect(code).toContain('<view class="div"><view class="span">hello</view><image class="img" src="/cover.png" /></view>')
  })

  it('merges mapped tag class with existing static and dynamic class bindings by default', () => {
    const template = `
<h3 class="title" :class="titleClass">标题</h3>
<br />
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
    )

    expect(code).toContain('class="{{__wv_cls_0}}"')
    expect(code).toContain('<view class="br" />')
    const classBinding = classStyleBindings?.find(binding => binding.name === '__wv_cls_0')
    expect(classBinding?.exp).toContain('h3 title')
    expect(classBinding?.exp).toContain('titleClass')
  })

  it('allows disabling mapped tag class injection explicitly', () => {
    const template = `
<h3 class="title" :class="titleClass">标题</h3>
<br />
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { htmlTagToWxmlTagClass: false },
    )

    expect(code).toContain('class="{{__wv_cls_0}}"')
    expect(code).not.toContain('class="br"')
    const classBinding = classStyleBindings?.find(binding => binding.name === '__wv_cls_0')
    expect(classBinding?.exp).toContain('title')
    expect(classBinding?.exp).toContain('titleClass')
    expect(classBinding?.exp).not.toContain('h3 title')
  })

  it('falls back interpolation call expression to runtime binding', () => {
    const template = `
<text>{{ sayHello() }}</text>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('{{__wv_bind_0}}')
    expect(code).not.toContain('sayHello()')
    expect(classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.exp === 'sayHello()')).toBe(true)
  })

  it('preserves configured safe calls without widening other template calls', () => {
    const template = `
<view :title="t('common.title')" v-if="t('common.visible')">
  {{ t('common.greeting', { name }) }}
  {{ t(resolveKey()) }}
  {{ other() }}
</view>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { templateSafeCallNames: ['t'] },
    )

    expect(code).toContain(`title="{{t('common.title')}}"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.ifAttr}="{{t('common.visible')}}"`)
    expect(code).toContain(`{{t('common.greeting', { name })}}`)
    expect(code).not.toContain('t(resolveKey())')
    expect(code).not.toContain('other()')
    expect(classStyleBindings?.some(binding => binding.exp === 't(resolveKey())')).toBe(true)
    expect(classStyleBindings?.some(binding => binding.exp === 'other()')).toBe(true)
  })

  it('falls back v-bind and v-text call expressions to runtime bindings', () => {
    const template = `
<view :title="sayHello()" v-text="sayHello()" />
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')
    const normalized = code.replace(WHITESPACE_RE, '')

    expect(normalized).toContain('title="{{__wv_bind_0}}"')
    expect(normalized).toContain('>{{__wv_bind_1}}</view>')
    expect(classStyleBindings?.filter(binding => binding.exp === 'sayHello()')).toHaveLength(2)
  })

  it('collects static layout-host metadata for component nodes', () => {
    const template = `
<t-toast layout-host="layout-toast" />
<t-dialog class="fixed-host" layout-host="layout-dialog" />
    `.trim()

    const { code, layoutHosts, templateRefs } = compileVueTemplateToWxml(
      template,
      '/project/src/layouts/default.vue',
    )

    expect(code).toContain('id="__wv-layout-host-0"')
    expect(code).toContain('id="__wv-layout-host-1"')
    expect(layoutHosts).toEqual([
      {
        key: 'layout-toast',
        refName: '__wevu_layout_host_0',
        selector: '#__wv-layout-host-0',
        kind: 'component',
      },
      {
        key: 'layout-dialog',
        refName: '__wevu_layout_host_1',
        selector: '#__wv-layout-host-1',
        kind: 'component',
      },
    ])
    expect(templateRefs).toEqual([
      {
        selector: '#__wv-layout-host-0',
        inFor: false,
        name: '__wevu_layout_host_0',
        kind: 'component',
      },
      {
        selector: '#__wv-layout-host-1',
        inFor: false,
        name: '__wevu_layout_host_1',
        kind: 'component',
      },
    ])
  })

  it('projects nested v-for keys without changing direct key fast paths', () => {
    const nested = compileVueTemplateToWxml(`
<GalleryCard
  v-for="entry in column"
  :key="entry.item.id"
  @tap="select(entry)"
/>
    `.trim(), '/project/src/components/Gallery.vue')

    expect(nested.code).toContain(
      `${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_0}}" `
      + `${DEFAULT_DIRECTIVES.forItemAttr}="entry" `
      + `${DEFAULT_DIRECTIVES.forIndexAttr}="__wv_index_0" `
      + `${DEFAULT_DIRECTIVES.keyAttr}="__wv_key_0"`,
    )
    expect(nested.code).not.toContain(`${DEFAULT_DIRECTIVES.keyAttr}="item"`)
    expect(nested.diagnostics).toEqual([])
    expect(nested.classStyleBindings).toContainEqual(expect.objectContaining({
      name: '__wv_bind_0',
      type: 'bind',
      exp: 'v-for :key entry.item.id',
      forStack: [],
    }))
    const computedCode = buildComputedCode(nested.classStyleBindings ?? [])
    expect(computedCode).toContain('Object.assign')
    expect(computedCode).toContain('__wv_key_0')
    expect(computedCode).toContain('entry.item')
    expect(computedCode).toContain('[wevu]')
    expect(nested.inlineExpressions?.[0]?.scopeResolvers).toEqual(expect.arrayContaining([
      expect.objectContaining({
        key: 'entry',
        expression: expect.stringContaining('path:"column"'),
      }),
    ]))

    const direct = compileVueTemplateToWxml(
      '<GalleryCard v-for="entry in column" :key="entry.id" />',
      '/project/src/components/Gallery.vue',
    )
    expect(direct.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{column}}"`)
    expect(direct.code).toContain(`${DEFAULT_DIRECTIVES.keyAttr}="id"`)
    expect(direct.classStyleBindings).toBeUndefined()
  })

  it('only keeps simple key identifiers on native paths when they belong to the loop scope', () => {
    const external = compileVueTemplateToWxml(
      '<GalleryCard v-for="entry in column" :key="externalKey" />',
      '/project/src/components/Gallery.vue',
    )
    expect(external.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_0}}"`)
    expect(external.code).toContain(`${DEFAULT_DIRECTIVES.keyAttr}="__wv_key_0"`)
    expect(external.classStyleBindings).toContainEqual(expect.objectContaining({
      exp: 'v-for :key externalKey',
    }))

    const destructured = compileVueTemplateToWxml(
      '<GalleryCard v-for="{ id } in column" :key="id" />',
      '/project/src/components/Gallery.vue',
    )
    expect(destructured.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{column}}"`)
    expect(destructured.code).toContain(`${DEFAULT_DIRECTIVES.keyAttr}="id"`)
    expect(destructured.classStyleBindings).toBeUndefined()

    const keyAlias = compileVueTemplateToWxml(
      '<GalleryCard v-for="(entry, key, index) in column" :key="key" />',
      '/project/src/components/Gallery.vue',
    )
    expect(keyAlias.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{column}}"`)
    expect(keyAlias.code).toContain(`${DEFAULT_DIRECTIVES.forIndexAttr}="index"`)
    expect(keyAlias.code).toContain(DEFAULT_TEMPLATE_PLATFORM.keyAttr(DEFAULT_TEMPLATE_PLATFORM.keyThisValue))
    expect(keyAlias.classStyleBindings).toBeUndefined()
  })

  it('emits unique ancestor indexes for nested key projections in wxs mode', () => {
    const compiled = compileVueTemplateToWxml(`
<view v-for="group in groups" :key="group.id">
  <GalleryCard
    v-for="entry in group.column"
    :key="entry.item.id"
    @tap="select(entry)"
  />
</view>
    `.trim(), '/project/src/components/NestedGallery.vue', {
      classStyleRuntime: 'wxs',
      wxsExtension: 'wxs',
    })

    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.forIndexAttr}="__wv_index_0"`)
    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_0[__wv_index_0]}}"`)
    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.forIndexAttr}="__wv_index_1"`)
    expect(compiled.code).toContain('data-wv-i0="{{__wv_index_0}}"')
    expect(compiled.code).toContain('data-wv-i1="{{__wv_index_1}}"')
  })
  it('falls back to JS runtime when object literals sit inside conditional class/style arrays in wxs mode', () => {
    const classCompiled = compileVueTemplateToWxml(
      `<view :class="[1 ? { active: true } : 'x']" />`,
      '/project/src/pages/index/index.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    expect(classCompiled.code).not.toContain('__weapp_vite.cls(')
    expect(classCompiled.classStyleBindings?.some(binding => binding.type === 'class')).toBe(true)

    const styleCompiled = compileVueTemplateToWxml(
      `<view :style="[1 ? { color: 'red' } : '']" />`,
      '/project/src/pages/index/index.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    expect(styleCompiled.code).not.toContain('__weapp_vite.style(')
    expect(styleCompiled.classStyleBindings?.some(binding => binding.type === 'style')).toBe(true)

    const callValueCompiled = compileVueTemplateToWxml(
      `<view :class="{ active: getActive() }" :style="{ color: getColor() }" />`,
      '/project/src/pages/index/index.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    expect(callValueCompiled.code).not.toContain('getActive()')
    expect(callValueCompiled.code).not.toContain('getColor()')
    const callValueBindings = callValueCompiled.classStyleBindings ?? []
    expect(callValueBindings.map(binding => binding.type).sort()).toEqual(['class', 'style'])
    expect(callValueBindings.some(binding => binding.exp.includes('getActive'))).toBe(true)
    expect(callValueBindings.some(binding => binding.exp.includes('getColor'))).toBe(true)
    const callValueComputedCode = buildComputedCode(callValueBindings)
    expect(callValueComputedCode).toContain('getActive')
    expect(callValueComputedCode).toContain('getColor')
    const callValueGetters = runInNewContext(`(${callValueComputedCode})`, {
      __wevuUnref: (value: unknown) => value,
      __wevuResolvePropValue: (_context: object, _name: string, value: unknown) => value,
      __wevuNormalizeClass: (value: Record<string, unknown>) => Object.keys(value).filter(key => value[key]).join(' '),
      __wevuNormalizeStyle: (value: Record<string, unknown>) => Object.entries(value).map(([key, item]) => `${key}:${item};`).join(''),
    }) as Record<string, (this: object) => unknown>
    const callCounters = { active: 0, color: 0 }
    const callValueContext = {
      getActive: () => {
        callCounters.active += 1
        return true
      },
      getColor: () => {
        callCounters.color += 1
        return 'red'
      },
    }
    expect(callValueGetters.__wv_cls_0.call(callValueContext)).toBe('active')
    expect(callValueGetters.__wv_style_0.call(callValueContext)).toBe('color:red;')
    expect(callCounters).toEqual({ active: 1, color: 1 })

    const callKeyCompiled = compileVueTemplateToWxml(
      `<view :class="{ [getKey()]: true }" />`,
      '/project/src/pages/index/index.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    expect(callKeyCompiled.code).not.toContain('getKey()')
    const callKeyBindings = callKeyCompiled.classStyleBindings ?? []
    expect(callKeyBindings.some(binding => binding.type === 'class' && binding.exp.includes('getKey'))).toBe(true)
    const callKeyComputedCode = buildComputedCode(callKeyBindings)
    expect(callKeyComputedCode).toContain('getKey')
    const callKeyGetters = runInNewContext(`(${callKeyComputedCode})`, {
      __wevuUnref: (value: unknown) => value,
      __wevuResolvePropValue: (_context: object, _name: string, value: unknown) => value,
      __wevuNormalizeClass: (value: Record<string, unknown>) => Object.keys(value).filter(key => value[key]).join(' '),
      __wevuNormalizeStyle: (value: Record<string, unknown>) => Object.entries(value).map(([key, item]) => `${key}:${item};`).join(''),
    }) as Record<string, (this: object) => unknown>
    const keyCounter = { value: 0 }
    expect(callKeyGetters.__wv_cls_0.call({
      getKey: () => {
        keyCounter.value += 1
        return 'active'
      },
    })).toBe('active')
    expect(keyCounter.value).toBe(1)
  })

  it('evaluates nested key projections without mutating source items', () => {
    const compiled = compileVueTemplateToWxml(
      '<GalleryCard v-for="entry in column" :key="entry.item.id" />',
      '/project/src/components/Gallery.vue',
    )
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    expect(computedCode).toBeTruthy()

    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console,
    }) as {
      __wv_bind_0: (this: {
        $state: { column: Array<{ item: { id: string }, label: string }> }
        __wevuProps: Record<string, unknown>
        column: Array<{ item: { id: string }, label: string }>
      }) => Array<{ __wv_key_0: string, item: { id: string }, label: string }>
    }
    const column = [
      { item: { id: 'gallery-a' }, label: 'A' },
      { item: { id: 'gallery-b' }, label: 'B' },
    ]
    const projected = computed.__wv_bind_0.call({
      $state: { column },
      __wevuProps: {},
      column,
    })

    expect(projected).toEqual([
      { __wv_key_0: 'gallery-a', __wv_value_0: column[0], item: column[0]?.item, label: 'A' },
      { __wv_key_0: 'gallery-b', __wv_value_0: column[1], item: column[1]?.item, label: 'B' },
    ])
    expect(projected).not.toBe(column)
    expect(projected[0]).not.toBe(column[0])
    expect(Object.prototype.hasOwnProperty.call(column[0] ?? {}, '__wv_key_0')).toBe(false)
  })

  it('warns before reserved projection fields override user fields', () => {
    const compiled = compileVueTemplateToWxml(
      '<GalleryCard v-for="entry in column" :key="entry.item.id" />',
      '/project/src/components/Gallery.vue',
    )
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    const warn = vi.fn()
    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console: {
        error: vi.fn(),
        warn,
      },
    }) as {
      __wv_bind_0: (this: Record<string, unknown>) => Array<Record<string, unknown>>
    }
    const column = [
      {
        __wv_key_0: 'user-key',
        __wv_value_0: 'user-value',
        item: { id: 'gallery-collision' },
      },
    ]
    const projected = computed.__wv_bind_0.call({
      $state: { column },
      __wevuProps: {},
      column,
    })

    expect(projected[0]?.__wv_key_0).toBe('gallery-collision')
    expect(projected[0]?.__wv_value_0).toBe(column[0])
    expect(column[0]?.__wv_key_0).toBe('user-key')
    expect(column[0]?.__wv_value_0).toBe('user-value')
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('内部字段冲突'),
      column[0],
    )
  })

  it('reuses runtime v-for sources when projecting nested keys', () => {
    const compiled = compileVueTemplateToWxml(
      '<GalleryCard v-for="entry in getColumn()" :key="entry.item.id" />',
      '/project/src/components/Gallery.vue',
    )

    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_1}}"`)
    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.keyAttr}="__wv_key_1"`)
    expect(compiled.classStyleBindings).toEqual([
      expect.objectContaining({
        name: '__wv_bind_0',
        exp: 'getColumn()',
      }),
      expect.objectContaining({
        name: '__wv_bind_1',
        exp: 'v-for :key entry.item.id',
      }),
    ])
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    expect(computedCode).toContain('this.__wv_bind_0')
  })

  it('projects complex keys across parent, child, wrapper, and sibling loops', () => {
    const compiled = compileVueTemplateToWxml(`
<view v-for="group in groups" :key="group.meta.id">
  <view>
    <GalleryCard
      v-for="entry in group.left"
      :key="entry.item?.meta?.id ?? entry.fallbackId"
      @tap="select(group, entry)"
    />
    <GalleryCard
      v-for="entry in group.right"
      :key="entry.items[0].id"
      @tap="select(entry)"
    />
  </view>
</view>
    `.trim(), '/project/src/components/NestedGallery.vue')

    expect(compiled.diagnostics).toEqual([])
    expect(compiled.code).toContain(
      `${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_0}}" `
      + `${DEFAULT_DIRECTIVES.forItemAttr}="group" `
      + `${DEFAULT_DIRECTIVES.forIndexAttr}="__wv_index_0" `
      + `${DEFAULT_DIRECTIVES.keyAttr}="__wv_key_0"`,
    )
    expect(compiled.code).toContain(
      `${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_1[__wv_index_0]}}" `
      + `${DEFAULT_DIRECTIVES.forItemAttr}="entry" `
      + `${DEFAULT_DIRECTIVES.forIndexAttr}="__wv_index_1" `
      + `${DEFAULT_DIRECTIVES.keyAttr}="__wv_key_1"`,
    )
    expect(compiled.code).toContain(
      `${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_2[__wv_index_0]}}" `
      + `${DEFAULT_DIRECTIVES.forItemAttr}="entry" `
      + `${DEFAULT_DIRECTIVES.forIndexAttr}="__wv_index_2" `
      + `${DEFAULT_DIRECTIVES.keyAttr}="__wv_key_2"`,
    )
    expect(compiled.classStyleBindings?.map(binding => ({
      exp: binding.exp,
      depth: binding.forStack.length,
    }))).toEqual([
      { exp: 'v-for :key group.meta.id', depth: 0 },
      { exp: 'v-for :key entry.item?.meta?.id ?? entry.fallbackId', depth: 1 },
      { exp: 'v-for :key entry.items[0].id', depth: 1 },
    ])

    const firstResolvers = compiled.inlineExpressions?.[0]?.scopeResolvers ?? []
    expect(firstResolvers).toContainEqual(expect.objectContaining({
      key: 'group',
      expression: expect.stringContaining('path:"groups"'),
    }))
    const firstEntryResolver = firstResolvers.find(resolver => resolver.key === 'entry')?.expression ?? ''
    expect(firstEntryResolver).toContain('.groups')
    expect(firstEntryResolver).toContain('.__wv_i0')
    expect(firstEntryResolver).toContain('.left')
    expect(firstEntryResolver).toContain('.__wv_i1')

    const secondEntryResolver = compiled.inlineExpressions?.[1]?.scopeResolvers
      ?.find(resolver => resolver.key === 'entry')
      ?.expression ?? ''
    expect(secondEntryResolver).toContain('.groups')
    expect(secondEntryResolver).toContain('.right')
    expect(secondEntryResolver).toContain('.__wv_i1')
  })

  it('restores destructured child aliases under object-map parent loops', () => {
    const compiled = compileVueTemplateToWxml(`
<view v-for="(group, groupName) in groupMap" :key="group.meta.id">
  <GalleryCard
    v-for="({ item }, childIndex) in group.column"
    :key="item.meta.id"
    @tap="select(item)"
  />
</view>
    `.trim(), '/project/src/components/NestedGallery.vue')

    expect(compiled.diagnostics).toEqual([])
    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_0}}"`)
    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.forIndexAttr}="groupName"`)
    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_1[groupName]}}"`)
    expect(compiled.code).toContain(`${DEFAULT_DIRECTIVES.keyAttr}="__wv_key_1"`)
    const itemResolver = compiled.inlineExpressions?.[0]?.scopeResolvers
      ?.find(resolver => resolver.key === 'item')
      ?.expression ?? ''
    expect(itemResolver).toContain('.groupMap')
    expect(itemResolver).toContain('.__wv_i0')
    expect(itemResolver).toContain('.column')
    expect(itemResolver).toContain('.__wv_i1')
    expect(itemResolver).toContain('.item')
  })

  it('evaluates nested key projections for object v-for sources', () => {
    const compiled = compileVueTemplateToWxml(`
<view v-for="(group, groupName) in groupMap" :key="group.meta.id">
  <GalleryCard
    v-for="entry in group.column"
    :key="entry.item.meta.id"
  />
</view>
    `.trim(), '/project/src/components/NestedGallery.vue')
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    expect(computedCode).toBeTruthy()

    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console,
    }) as {
      __wv_bind_0: (this: Record<string, unknown>) => Record<string, Record<string, unknown>>
      __wv_bind_1: (this: Record<string, unknown>) => Record<string, Array<Record<string, unknown>>>
    }
    const groupMap = {
      alpha: {
        meta: { id: 'group-alpha' },
        column: [
          { item: { meta: { id: 'entry-alpha' } } },
        ],
      },
      beta: {
        meta: { id: 'group-beta' },
        column: [
          { item: { meta: { id: 'entry-beta' } } },
        ],
      },
    }
    const context = {
      $state: { groupMap },
      __wevuProps: {},
      groupMap,
    }
    const projectedGroups = computed.__wv_bind_0.call(context)
    const projectedColumns = computed.__wv_bind_1.call(context)

    expect(projectedGroups.alpha?.__wv_key_0).toBe('group-alpha')
    expect(projectedGroups.beta?.__wv_key_0).toBe('group-beta')
    expect(projectedColumns.alpha?.[0]?.__wv_key_1).toBe('entry-alpha')
    expect(projectedColumns.beta?.[0]?.__wv_key_1).toBe('entry-beta')
    expect(Object.prototype.hasOwnProperty.call(groupMap.alpha, '__wv_key_0')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(groupMap.alpha.column[0] ?? {}, '__wv_key_1')).toBe(false)
  })

  it('evaluates parent-child projections as parallel nested arrays', () => {
    const compiled = compileVueTemplateToWxml(`
<view v-for="group in groups" :key="group.meta.id">
  <GalleryCard
    v-for="entry in group.column"
    :key="entry.item.meta.id"
  />
</view>
    `.trim(), '/project/src/components/NestedGallery.vue')
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    expect(computedCode).toBeTruthy()

    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console,
    }) as {
      __wv_bind_0: (this: Record<string, unknown>) => Array<Record<string, unknown>>
      __wv_bind_1: (this: Record<string, unknown>) => Array<Array<Record<string, unknown>>>
    }
    const groups = [
      {
        meta: { id: 'group-a' },
        column: [
          { item: { meta: { id: 'entry-a' } } },
          { item: { meta: { id: 'entry-b' } } },
        ],
      },
    ]
    const context = {
      $state: { groups },
      __wevuProps: {},
      groups,
    }
    const projectedGroups = computed.__wv_bind_0.call(context)
    const projectedColumns = computed.__wv_bind_1.call(context)

    expect(projectedGroups[0]?.__wv_key_0).toBe('group-a')
    expect(projectedColumns[0]?.map(entry => entry.__wv_key_1)).toEqual(['entry-a', 'entry-b'])
    expect(Object.prototype.hasOwnProperty.call(groups[0] ?? {}, '__wv_key_0')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(groups[0]?.column[0] ?? {}, '__wv_key_1')).toBe(false)
  })

  it('falls back structural call expressions to runtime bindings', () => {
    const template = `
<view v-if="isVisible()">A</view>
<view v-for="item in getItems()" :key="item.id">{{ item }}</view>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`${DEFAULT_DIRECTIVES.ifAttr}="{{__wv_bind_0}}"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{__wv_bind_1}}"`)
    expect(classStyleBindings?.some(binding => binding.exp === 'isVisible()')).toBe(true)
    expect(classStyleBindings?.some(binding => binding.exp === 'getItems()')).toBe(true)
  })

  it('falls back complex multi-arg call expressions across bind/if/for/interpolation', () => {
    const template = `
<view :data-title="sayHello(1, 'root', dasd)" />
<view v-if="shouldRenderList()">
  <view v-for="item in getRows()" :key="item.id">
    <text>{{ sayHello(1, item.label, dasd) }}</text>
  </view>
</view>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toMatch(DATA_TITLE_BIND_RE)
    expect(code).toMatch(IF_BIND_RE)
    expect(code).toMatch(FOR_BIND_RE)
    expect(code).toMatch(INTERPOLATION_BIND_INDEX_RE)
    expect(code).not.toContain('sayHello(1, item.label, dasd)')
    expect(classStyleBindings?.some(binding => binding.exp === `sayHello(1, 'root', dasd)`)).toBe(true)
    expect(classStyleBindings?.some(binding => binding.exp === 'shouldRenderList()')).toBe(true)
    expect(classStyleBindings?.some(binding => binding.exp === 'getRows()')).toBe(true)
    expect(classStyleBindings?.some(binding => binding.exp === 'sayHello(1, item.label, dasd)')).toBe(true)
  })

  it('supports v-for tuple destructuring aliases in template expressions', () => {
    const template = `
<view v-for="([key, value], index) in entries" :key="index">
  {{ index + 1 }}. {{ key }} = {{ value }}
</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{entries}}"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forItemAttr}="__wv_item_0"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forIndexAttr}="index"`)
    expect(code).toContain(DEFAULT_TEMPLATE_PLATFORM.keyAttr('index'))
    expect(code).toContain('{{__wv_item_0[0]}}')
    expect(code).toContain('{{__wv_item_0[1]}}')
    expect(code).not.toContain('{{key}}')
    expect(code).not.toContain('{{value}}')
  })

  it('supports v-for tuple destructuring aliases in inline events', () => {
    const template = `
<view v-for="([key, value], index) in entries" :key="index" @tap="onTap(key, value, index)">
  {{ key }}
</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('bindtap="__weapp_vite_inline"')
    expect(code).toContain('data-wv-s0="{{__wv_item_0[0]}}"')
    expect(code).toContain('data-wv-s1="{{__wv_item_0[1]}}"')
    expect(code).toContain('data-wv-s2="{{index}}"')
  })

  it('supports v-for object-pattern destructuring aliases in template expressions', () => {
    const template = `
<view v-for="({ key, value }, index) in rows" :key="index">
  {{ index + 1 }}. {{ key }} = {{ value }}
</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{rows}}"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forItemAttr}="__wv_item_0"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forIndexAttr}="index"`)
    expect(code).toContain('{{__wv_item_0.key}}')
    expect(code).toContain('{{__wv_item_0.value}}')
    expect(code).not.toContain('{{ key }}')
    expect(code).not.toContain('{{ value }}')
  })

  it('supports v-for over object map with key alias', () => {
    const template = `
<view v-for="(value, key) in summaryMap" :key="key">
  {{ key }} = {{ value }}
</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{summaryMap}}"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forItemAttr}="value"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forIndexAttr}="key"`)
    expect(code).toContain(DEFAULT_TEMPLATE_PLATFORM.keyAttr('key'))
    expect(code).toContain('{{key}} = {{value}}')
  })

  it('preserves nested member paths in v-for keys', () => {
    const template = `
<GalleryCard v-for="entry in column" :key="entry.item.id" />
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/issue-868/index.vue')

    expect(code).toContain('wx:for="{{__wv_bind_0}}"')
    expect(code).toContain('wx:for-item="entry"')
    expect(code).toContain('wx:key="__wv_key_0"')
    expect(code).not.toContain('wx:key="item.id"')
  })

  it('projects primitive loop items while preserving their template value', () => {
    const compiled = compileVueTemplateToWxml(
      '<view v-for="item in values" :key="item + \'-key\'">{{ item }}</view>',
      '/project/src/pages/issue-868/index.vue',
    )

    expect(compiled.code).toContain('wx:for="{{__wv_bind_0}}"')
    expect(compiled.code).toContain('{{item.__wv_value_0}}')
    expect(compiled.code).toContain('wx:key="__wv_key_0"')

    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console,
    }) as {
      __wv_bind_0: (this: Record<string, unknown>) => Array<Record<string, unknown>>
    }
    const values = ['a', 'b']
    const projected = computed.__wv_bind_0.call({
      $state: { values },
      __wevuProps: {},
      values,
    })

    expect(projected).toEqual([
      { __wv_key_0: 'a-key', __wv_value_0: 'a' },
      { __wv_key_0: 'b-key', __wv_value_0: 'b' },
    ])
  })

  it('falls back to *this for statically known primitive key sources', () => {
    const compiled = compileVueTemplateToWxml(
      '<view v-for="item in [\'a\', \'b\']" :key="item + \'-key\'">{{ item }}</view>',
      '/project/src/pages/issue-868/index.vue',
    )

    expect(compiled.code).toContain('wx:for="{{[\'a\', \'b\']}}"')
    expect(compiled.code).toContain('wx:key="*this"')
  })

  it('projects mixed static object and primitive loop sources', () => {
    const compiled = compileVueTemplateToWxml(
      '<view v-for="item in [{ id: \'a\' }, \'b\']" :key="item.id ?? item">{{ item }}</view>',
      '/project/src/pages/issue-868/index.vue',
    )

    expect(compiled.code).toContain('wx:for="{{__wv_bind_0}}"')
    expect(compiled.code).toContain('wx:key="__wv_key_0"')
    expect(compiled.code).toContain('{{item.__wv_value_0}}')
    expect(compiled.code).not.toContain('wx:key="*this"')
  })

  it('keeps sparse dynamic loop items safe during key projection', () => {
    const compiled = compileVueTemplateToWxml(
      '<view v-for="item in values" :key="item.id || item.index">{{ item }}</view>',
      '/project/src/pages/issue-868/index.vue',
    )
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    const consoleError = () => {
      throw new Error('unexpected key projection error')
    }
    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console: { error: consoleError },
    }) as {
      __wv_bind_0: (this: Record<string, unknown>) => Array<Record<string, unknown>>
    }
    const values = [{ id: 'a' }, undefined]
    const projected = computed.__wv_bind_0.call({
      $state: { values },
      __wevuProps: {},
      values,
    })

    expect(projected[0]?.__wv_key_0).toBe('a')
    expect(projected[1]?.__wv_key_0).toBeUndefined()
    expect(projected[1]?.__wv_value_0).toBeUndefined()
  })

  it('evaluates safe fallback keys for null and undefined loop items', () => {
    const compiled = compileVueTemplateToWxml(
      '<view v-for="(item, key) in values" :key="item?.id ?? key">{{ item }}</view>',
      '/project/src/pages/issue-868/index.vue',
    )
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console: { error: () => undefined },
    }) as {
      __wv_bind_0: (this: Record<string, unknown>) => Array<Record<string, unknown>>
    }
    const values = [null, undefined, { id: 'entry-c' }]
    const projected = computed.__wv_bind_0.call({
      $state: { values },
      __wevuProps: {},
      values,
    })

    expect(projected.map(item => item?.__wv_key_0)).toEqual([0, 1, 'entry-c'])
    expect(projected[0]?.__wv_value_0).toBeNull()
    expect(projected[1]?.__wv_value_0).toBeUndefined()
  })

  it('projects dynamic primitive keys without losing item values', () => {
    const compiled = compileVueTemplateToWxml(
      '<view v-for="item in values" :key="String(item)">{{ item }}</view>',
      '/project/src/pages/issue-868/index.vue',
    )
    const computedCode = buildComputedCode(compiled.classStyleBindings ?? [])
    const computed = runInNewContext(`(${computedCode})`, {
      __wevuUnref: (value: unknown) => value,
      console,
    }) as {
      __wv_bind_0: (this: Record<string, unknown>) => Array<Record<string, unknown>>
    }
    const values = [0, false, '']
    const projected = computed.__wv_bind_0.call({
      $state: { values },
      __wevuProps: {},
      values,
    })

    expect(projected.map(item => item?.__wv_key_0)).toEqual(['0', 'false', ''])
    expect(projected.map(item => item?.__wv_value_0)).toEqual(values)
  })

  it('rewrites component simple event handlers to inline payload handlers', () => {
    const template = `
<CompatAltPanel @run="onPanelRun" />
    `.trim()

    const { code, inlineExpressions } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('bindrun="__weapp_vite_inline"')
    expect(code).toContain('data-wd-run="1"')
    expect(code).toContain('data-wi-run="i0"')
    expect(code).not.toContain('bindrun="onPanelRun"')
    const [inlineExpression] = inlineExpressions ?? []
    expect(inlineExpression?.expression).toBe(
      `${inlineExpression.parameterNames.context}.onPanelRun(${inlineExpression.parameterNames.event})`,
    )
  })

  it('preserves component click as a custom event while native nodes map click to tap', () => {
    const template = `
<view @click="onNativeClick" />
<CompatAltPanel @click="onPanelClick" @tap="onPanelTap" />
    `.trim()

    const { code, inlineExpressions } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('<view bindtap="onNativeClick" />')
    expect(code).toContain('bindclick="__weapp_vite_inline"')
    expect(code).toContain('bindtap="__weapp_vite_inline"')
    expect(code).toContain('data-wd-click="1"')
    expect(code).toContain('data-wd-tap="1"')
    expect(inlineExpressions?.[0]?.expression).toBe(
      `${inlineExpressions?.[0]?.parameterNames.context}.onPanelClick(${inlineExpressions?.[0]?.parameterNames.event})`,
    )
    expect(inlineExpressions?.[1]?.expression).toBe(
      `${inlineExpressions?.[1]?.parameterNames.context}.onPanelTap(${inlineExpressions?.[1]?.parameterNames.event})`,
    )
  })

  it('marks component inline events to use detail payload semantics', () => {
    const template = `
<CompatAltPanel @run="onPanelRun($event)" />
    `.trim()

    const { code, inlineExpressions } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('bindrun="__weapp_vite_inline"')
    expect(code).toContain('data-wd-run="1"')
    expect(code).toContain('data-wi-run="i0"')
    const [inlineExpression] = inlineExpressions ?? []
    expect(inlineExpression?.expression).toBe(
      `${inlineExpression.parameterNames.context}.onPanelRun(${inlineExpression.parameterNames.event})`,
    )
  })

  it('emits event-scoped inline attrs for multiple component listeners', () => {
    const template = `
<CompatAltPanel @run="onPanelRun" @runevent="onPanelRunEvent($event)" />
    `.trim()

    const { code, inlineExpressions } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('bindrun="__weapp_vite_inline"')
    expect(code).toContain('bindrunevent="__weapp_vite_inline"')
    expect(code).toContain('data-wi-run="i0"')
    expect(code).toContain('data-wi-runevent="i1"')
    expect(code).toContain('data-wd-run="1"')
    expect(code).toContain('data-wd-runevent="1"')
    expect(code).not.toContain('data-wv-inline-id="')
    expect(inlineExpressions?.[0]?.expression).toBe(
      `${inlineExpressions?.[0]?.parameterNames.context}.onPanelRun(${inlineExpressions?.[0]?.parameterNames.event})`,
    )
    expect(inlineExpressions?.[1]?.expression).toBe(
      `${inlineExpressions?.[1]?.parameterNames.context}.onPanelRunEvent(${inlineExpressions?.[1]?.parameterNames.event})`,
    )
  })

  it('uses colon event bindings for kebab-case component events', () => {
    const template = `
<CompatAltPanel @overlay-click="onOverlayClick" />
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('bind:overlay-click="__weapp_vite_inline"')
    expect(code).toContain('data-wd-overlay-click="1"')
    expect(code).toContain('data-wi-overlay-click="i0"')
    expect(code).not.toContain('bindoverlay-click=')
  })

  it('accepts camelCase and kebab-case component boundary names with identical output', () => {
    const camelTemplate = `
<RetailCartItem
  maxQuantity="9"
  :selectedQuantity="quantity"
  :modelValue="modelValue"
  :onQuantityChange="handlers.quantityChange"
  @quantityChange="onQuantityChange"
/>
    `.trim()
    const kebabTemplate = `
<retail-cart-item
  max-quantity="9"
  :selected-quantity="quantity"
  :model-value="modelValue"
  :on-quantity-change="handlers.quantityChange"
  @quantity-change="onQuantityChange"
/>
    `.trim()

    const camelResult = compileVueTemplateToWxml(camelTemplate, '/project/src/pages/cart/index.vue')
    const kebabResult = compileVueTemplateToWxml(kebabTemplate, '/project/src/pages/cart/index.vue')
    const code = camelResult.code
    const countMatches = (pattern: RegExp) => code.match(pattern)?.length ?? 0

    expect(camelResult.code).toBe(kebabResult.code)
    expect(countMatches(/<retail-cart-item(?=[\s/>])/g)).toBe(1)
    expect(countMatches(/(?:^|\s)max-quantity=/g)).toBe(1)
    expect(countMatches(/(?:^|\s)selected-quantity=/g)).toBe(1)
    expect(countMatches(/(?:^|\s)model-value=/g)).toBe(1)
    expect(countMatches(/(?:^|\s)on-quantity-change=/g)).toBe(1)
    expect(countMatches(/(?:^|\s)bind:quantity-change=/g)).toBe(1)
    expect(countMatches(/(?:^|\s)data-wd-quantity-change=/g)).toBe(1)
    expect(countMatches(/(?:^|\s)data-wi-quantity-change=/g)).toBe(1)
    expect(code).toContain('bind:quantity-change="__weapp_vite_inline"')
    expect(code).toContain('data-wd-quantity-change="1"')
    expect(code).toContain('data-wi-quantity-change="i0"')
    expect(code).toContain('max-quantity="9"')
    expect(code).toContain('selected-quantity="{{quantity}}"')
    expect(code).toContain('model-value="{{modelValue}}"')
    expect(code).toContain('on-quantity-change="{{handlers.quantityChange}}"')
    expect(code).not.toContain(' maxQuantity=')
    expect(code).not.toContain(' selectedQuantity=')
    expect(code).not.toContain(' modelValue=')
    expect(code).not.toContain(' onQuantityChange=')
    expect(code).not.toContain('<RetailCartItem')
    expect(code).not.toContain('bind:quantityChange')
    expect(code).not.toContain('bind:quantitychange')
    expect(code).not.toContain('bindquantityChange')
    expect(code).not.toContain('bindquantitychange')
    expect(code).not.toContain('data-wd-quantitychange')
    expect(code).not.toContain('data-wi-quantitychange')
  })

  it('emits array-based scoped slot props', () => {
    const template = `
<slot name="item" :item="card.item" :index="card.index" />
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/components/KpiBoard/index.vue')

    expect(code).toContain('<scoped-slots-item wx:if="{{__wvSlotOwnerId}}"')
    expect(code).toContain('<block wx:if="{{!__wvSlotOwnerId}}"><slot name="item" /></block>')
    expect(code).toContain(`__wvSlotProps="{{['item',card.item,'index',card.index]}}"`)
    expect(code).not.toContain(`__wvSlotProps="{{{`)
  })

  it('lowers function-valued scoped slot props to serializable inline tokens', () => {
    const template = `
<slot name="actions" :confirm="() => toggleModal('confirm')" />
    `.trim()

    const result = compileVueTemplateToWxml(template, '/project/src/components/Dialog/index.vue')

    expect(result.diagnostics).toEqual([])
    expect(result.code).toContain(`__wvSlotProps="{{['confirm',['__wv_slot_function__','i0',[],[]]]}}"`)
    expect(result.code).not.toContain('=>')
    expect(result.inlineExpressions).toHaveLength(1)
    const [inlineExpression] = result.inlineExpressions ?? []
    expect(inlineExpression?.expression).toContain(
      `${inlineExpression.parameterNames.context}.toggleModal('confirm')`,
    )
    expect(inlineExpression?.expression).toContain(`...${inlineExpression.parameterNames.event}`)
  })

  it('keeps native slot outlet fallback for scoped named slot props', () => {
    const template = `
<slot name="main" :list="back.state.list" />
<slot name="footer" :list="back.state.list" />
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/components/BackList/index.vue')

    expect(code).toContain('<scoped-slots-main wx:if="{{__wvSlotOwnerId}}"')
    expect(code).toContain('<block wx:if="{{!__wvSlotOwnerId}}"><slot name="main" /></block>')
    expect(code).toContain('<scoped-slots-main wx:if="{{__wvSlotOwnerId}}"')
    expect(code).toContain(`__wvSlotProps="{{['list',back.state.list]}}"`)
    expect(code).toContain('<scoped-slots-footer wx:if="{{__wvSlotOwnerId}}"')
    expect(code).toContain('<block wx:if="{{!__wvSlotOwnerId}}"><slot name="footer" /></block>')
    expect(code).toContain('<scoped-slots-footer wx:if="{{__wvSlotOwnerId}}"')
  })

  it('preserves v-for on scoped slot outlets', () => {
    const template = `
<slot
  v-for="(item, index) in rows"
  :key="item.id"
  :item="item"
  :index="index"
/>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/components/ListScopedCell/index.vue',
    )

    expect(code).toContain('<block wx:for="{{rows}}" wx:for-item="item" wx:for-index="index" wx:key="id">')
    expect(code).toContain(`<scoped-slots-default ${DEFAULT_DIRECTIVES.ifAttr}="{{__wvSlotOwnerId}}"`)
    expect(code).toContain(`__wvSlotProps="{{['item',item,'index',index]}}"`)
    expect(code).toContain('__wvSlotScope="{{__wvSlotScope}}"')
    expect(code).not.toContain('<slot />')
    expect(code).not.toContain('<slot /><scoped-slots-default')
    expect(code).not.toContain(`'key',item.id`)
  })

  it('keeps structural directives on slot outlet elements', () => {
    const template = `
<slot v-if="abc" />
<slot v-else-if="efg" />
<slot v-else />
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-502/index.vue',
      { isPage: true, scopedSlotsRequireProps: false },
    )

    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.ifAttr}="{{abc}}"><scoped-slots-default ${DEFAULT_DIRECTIVES.ifAttr}="{{__wvSlotOwnerId}}"`)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.elifAttr}="{{efg}}"><scoped-slots-default ${DEFAULT_DIRECTIVES.ifAttr}="{{__wvSlotOwnerId}}"`)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.elseAttr}><scoped-slots-default ${DEFAULT_DIRECTIVES.ifAttr}="{{__wvSlotOwnerId}}"`)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.elseAttr}><slot /></block>`)
    expect(code).not.toContain('v-if')
    expect(code).not.toContain('v-else')
  })

  it('emits array-based slot scope mapping', () => {
    const template = `
<Child v-for="(item, index) in list" :key="index">
  <template #default="{ value }">
    <view>{{ value }}</view>
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`__wvSlotScope="{{['item',item,'index',index]}}"`)
    expect(code).not.toContain(`__wvSlotScope="{{{`)
  })

  it('augments direct wevu default component children to keep provider scope', () => {
    const template = `
<Provider>
  <Leaf />
</Provider>
    `.trim()

    const { code, scopedSlotComponents, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        scopedSlotsRequireProps: false,
        wevuComponentTags: ['Provider', 'Leaf'],
      },
    )

    expect(code).toContain('<provider')
    expect(code).not.toContain('<leaf />')
    expect(code).toContain('generic:scoped-slots-default="')
    expect(code).toContain(`vue-slots="{{ {default:true} }}"`)
    expect(classStyleBindings?.some(binding => binding.exp === `{['default']:true}`)).not.toBe(true)
    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.slotKey).toBe('default')
    expect(scopedSlotComponents?.[0]?.template).toContain('<leaf />')
  })

  it('assigns template refs inside augmented slots to the scoped slot asset', () => {
    const template = `
<Provider>
  <Leaf ref="leaf" />
</Provider>
    `.trim()

    const { code, scopedSlotComponents, templateRefs } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        scopedSlotsRequireProps: false,
        wevuComponentTags: ['Provider', 'Leaf'],
      },
    )

    expect(code).toContain('generic:scoped-slots-default="')
    expect(templateRefs).toBeUndefined()
    expect(scopedSlotComponents?.[0]?.template).toContain('class="__wv-ref-0"')
    expect(scopedSlotComponents?.[0]?.script).toContain('selector:".__wv-ref-0"')
    expect(scopedSlotComponents?.[0]?.script).toContain('name:"leaf"')
    expect(scopedSlotComponents?.[0]?.script).toContain('kind:"component"')
  })

  it('keeps unknown plain default component children native when augmented slots require no props', () => {
    const template = `
<Provider>
  <Leaf />
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        scopedSlotsRequireProps: false,
        wevuComponentTags: [],
      },
    )

    expect(code).toContain('<provider')
    expect(code).toContain('<leaf />')
    expect(code).not.toContain('vue-slots=')
    expect(code).not.toContain('generic:scoped-slots-default="')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('augments scoped slot components when props are declared', () => {
    const template = `
<Provider v-slot="{ item }">
  <Leaf :item="item" />
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain('generic:scoped-slots-default="')
    expect(code).toContain(`vue-slots="{{ {default:true} }}"`)
    expect(code).toContain('__wvSlotOwnerId="{{__wvOwnerId || \'\'}}"')
    expect(code).not.toContain('<leaf')
    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.slotKey).toBe('default')
    expect(scopedSlotComponents?.[0]?.template).toContain('<leaf item="{{__wvSlotPropsData.item}}" />')
  })

  it('keeps plain named template slots native when default component children are augmented', () => {
    const template = `
<Provider>
  <template #header>
    <view>Header</view>
  </template>
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain('<view slot="header"><view>Header</view></view>')
    expect(code).not.toContain('generic:scoped-slots-header')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps plain template slot content in source order with implicit default children', () => {
    const template = `
<van-cell>
  <div />
  <template #footer1>
    <view />
  </template>
  <template #footer2>
    <text />
  </template>
</van-cell>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-574/index.vue',
      {
        scopedSlotsRequireProps: false,
        slotSingleRootNoWrapper: true,
        wevuComponentTags: ['van-cell'],
      },
    )

    const defaultContentIndex = code.indexOf('<view class="div" />')
    const footer1Index = code.indexOf('<view slot="footer1" />')
    const footer2Index = code.indexOf('<text slot="footer2" />')

    expect(code).toContain(`van-cell vue-slots="{{ {footer1:true,footer2:true,default:true} }}"`)
    expect(defaultContentIndex).toBeGreaterThan(-1)
    expect(footer1Index).toBeGreaterThan(defaultContentIndex)
    expect(footer2Index).toBeGreaterThan(footer1Index)
  })

  it('keeps explicit default template slots native when default component children are augmented', () => {
    const template = `
<Provider>
  <template #default>
    <view>Default</view>
  </template>
</Provider>
    `.trim()

    const { code, scopedSlotComponents, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain(`<provider vue-slots="{{ {default:true} }}"><view>Default</view></provider>`)
    expect(code).not.toContain('vue-slot-flags')
    expect(code).not.toContain('generic:scoped-slots-default')
    expect(classStyleBindings?.some(binding => binding.exp === `{['default']:true}`)).not.toBe(true)
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps implicit default native when direct children are native elements', () => {
    const template = `
<Provider>
  <view>
    <Leaf />
  </view>
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain(`<provider vue-slots="{{ {default:true} }}"><view><leaf /></view></provider>`)
    expect(code).not.toContain('vue-slot-flags')
    expect(code).not.toContain('generic:scoped-slots-default')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps wrapped plain default children native without mini program component metadata', () => {
    const template = `
<Provider>
  <view>
    <Leaf />
  </view>
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsCompiler: 'augmented' },
    )

    expect(code).toContain('<provider')
    expect(code).toContain('<view><leaf /></view>')
    expect(code).not.toContain('generic:scoped-slots-default="')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('augments wrapped mini program component default children when explicitly augmented', () => {
    const template = `
<Provider>
  <view>
    <Leaf />
  </view>
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        miniProgramComponentTags: ['Leaf'],
      },
    )

    expect(code).toContain('generic:scoped-slots-default="')
    expect(code).not.toContain('<view><leaf /></view>')
    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.template).toContain('<view><leaf /></view>')
  })

  it('augments wrapped wevu component default children when explicitly augmented', () => {
    const template = `
<up-index-list>
  <template v-for="item in cityList">
    <up-index-item />
  </template>
</up-index-list>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/components/city-locate.vue',
      {
        scopedSlotsCompiler: 'augmented',
        wevuComponentTags: ['up-index-list', 'up-index-item'],
      },
    )

    expect(code).toContain('generic:scoped-slots-default="')
    expect(code).toContain('__wvSlotOwnerId="{{__wvOwnerId || \'\'}}"')
    expect(code).not.toContain('<up-index-item')
    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.template).toContain('<up-index-item')
  })

  it('keeps plain default slot runtime call bindings on the owner component', () => {
    const template = `
<Cell>
  <text>{{ func(text) }}</text>
</Cell>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-558/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: false,
      },
    )

    expect(code).toBe('<cell vue-slots="{{ {default:true} }}"><text>{{__wv_bind_0}}</text></cell>')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('uses owner proxy across augmented default, named, scoped and nested slots', () => {
    const template = `
<Cell>
  <text>{{ func(text) }}</text>
</Cell>
<NamedSlotCard>
  <template #header>
    <text>{{ func(headerText) }}</text>
  </template>
  <template #default>
    <text>{{ func(defaultText) }}</text>
  </template>
  <template #footer="{ suffix }">
    <text>{{ func(text + suffix) }}</text>
  </template>
</NamedSlotCard>
<DefaultScopedCell v-slot="{ label, count }">
  <text v-if="visible">{{ func(label + '-' + count + '-' + text) }}</text>
</DefaultScopedCell>
<ListScopedCell v-slot="{ item, index }">
  <text>{{ func(item.label + '-' + index + '-' + text) }}</text>
</ListScopedCell>
<Issue558NestedSlotGroup>
  <Issue558NestedSlotCell>
    <text>{{ func(nestedText) }}</text>
  </Issue558NestedSlotCell>
</Issue558NestedSlotGroup>
    `.trim()

    const { code, scopedSlotComponents, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-558/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: false,
      },
    )

    expect(code).toContain('generic:scoped-slots-header="')
    expect(code).toContain('generic:scoped-slots-default="')
    expect(code).toContain('generic:scoped-slots-footer="')
    expect(code).toContain('<cell vue-slots="{{ {default:true} }}"><text>{{__wv_bind_0}}</text></cell>')
    expect(code).not.toContain('slot="header"')
    expect(code).toContain('<issue558-nested-slot-cell vue-slots="{{ {default:true} }}"><text>{{__wv_bind_1}}</text></issue558-nested-slot-cell>')
    expect(classStyleBindings?.some(binding => binding.exp === 'func(text)')).toBe(true)
    expect(classStyleBindings?.some(binding => binding.exp === 'func(nestedText)')).toBe(true)
    expect(scopedSlotComponents).toHaveLength(5)

    const defaultSlots = scopedSlotComponents?.filter(slot => slot.slotKey === 'default') ?? []
    const footerSlot = scopedSlotComponents?.find(slot => slot.slotKey === 'footer')
    const headerSlot = scopedSlotComponents?.find(slot => slot.slotKey === 'header')
    const explicitDefault = defaultSlots.find(slot => slot.script.includes('this.__wvOwnerProxy.defaultText'))
    const defaultScoped = defaultSlots.find(slot => slot.script.includes('this.__wvSlotPropsData.label'))
    const listScoped = defaultSlots.find(slot => slot.script.includes('this.__wvSlotPropsData.item'))

    expect(headerSlot?.template).toContain('<text>{{__wv_bind_0}}</text>')
    expect(explicitDefault?.template).toContain('<text>{{__wv_bind_0}}</text>')
    expect(footerSlot?.template).toContain('<text>{{__wv_bind_0}}</text>')
    expect(defaultScoped?.template).toMatch(/<block wx:if="\{\{(__wv_bind_\d+)\}\}"><text>\{\{(?!\1\}\})__wv_bind_\d+\}\}<\/text><\/block>/)
    expect(listScoped?.template).toContain('<text>{{__wv_bind_0}}</text>')
    expectScopedSlotComputed(headerSlot?.script, 'func(headerText)', [
      'this.__wvOwnerProxy.func',
      'this.__wvOwnerProxy.headerText',
    ])
    expectScopedSlotComputed(explicitDefault?.script, 'func(defaultText)', [
      'this.__wvOwnerProxy.func',
      'this.__wvOwnerProxy.defaultText',
    ])
    expectScopedSlotComputed(footerSlot?.script, 'func(text + suffix)', [
      'this.__wvOwnerProxy.func',
      'this.__wvOwnerProxy.text',
      'this.__wvSlotPropsData.suffix',
    ])
    expectScopedSlotComputed(defaultScoped?.script, 'func(label + \'-\' + count + \'-\' + text)', [
      'this.__wvOwnerProxy.func',
      'this.__wvOwnerProxy.text',
      'this.__wvSlotPropsData.label',
      'this.__wvSlotPropsData.count',
    ])
    expectScopedSlotComputed(defaultScoped?.script, 'visible', [
      'this.__wvOwnerProxy.visible',
    ])
    expectScopedSlotComputed(listScoped?.script, 'func(item.label + \'-\' + index + \'-\' + text)', [
      'this.__wvOwnerProxy.func',
      'this.__wvOwnerProxy.text',
      'this.__wvSlotPropsData.item',
      'this.__wvSlotPropsData.index',
    ])
  })

  it('augments nested mini program component default children when explicitly augmented', () => {
    const template = `
<MyCellGroup>
  <MyCell>
    <MyImage />
  </MyCell>
</MyCellGroup>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-547/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        miniProgramComponentTags: ['MyCell', 'MyImage'],
      },
    )

    expect(code).toContain('generic:scoped-slots-default="')
    expect(code).not.toContain('<my-cell ')
    expect(scopedSlotComponents).toHaveLength(2)
    expect(scopedSlotComponents?.[0]?.template).toContain('<my-cell generic:scoped-slots-default=')
    expect(scopedSlotComponents?.[1]?.template).toContain('<my-image />')
  })

  it('retains owner fields used by augmented scoped slot templates', () => {
    const { bindingManifest, scopedSlotComponents } = compileVueTemplateToWxml(
      '<Provider><Cell :value="selectList" /></Provider>',
      '/project/src/components/select-picker.vue',
      {
        scopedSlotsCompiler: 'augmented',
        wevuComponentTags: ['Provider', 'Cell'],
      },
    )

    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.bindingManifest.bindings.some((binding) => {
      return binding.outputPath === '__wvOwner.selectList'
    })).toBe(true)
    expect(bindingManifest.bindings.some((binding) => {
      return binding.outputPath === 'selectList'
        && binding.dependencies?.some(dependency => dependency.path === 'selectList')
    })).toBe(true)
  })

  it('augments nested wevu component default children when explicitly augmented', () => {
    const template = `
<Provider>
  <Cell>
    <Leaf />
  </Cell>
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/nested-wevu/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        wevuComponentTags: ['Provider', 'Cell', 'Leaf'],
      },
    )

    expect(code).toContain('generic:scoped-slots-default="')
    expect(code).toContain('__wvSlotOwnerId="{{__wvOwnerId || \'\'}}"')
    expect(code).not.toContain('<cell ')
    expect(scopedSlotComponents).toHaveLength(2)
    expect(scopedSlotComponents?.[0]?.template).toContain('<cell generic:scoped-slots-default=')
    expect(scopedSlotComponents?.[0]?.template).toContain('__wvSlotOwnerId="{{__wvSlotOwnerId || __wvOwnerId || \'\'}}"')
    expect(scopedSlotComponents?.[1]?.template).toContain('<leaf />')
  })

  it('keeps default content with a forwarded slot outlet on its owner component', () => {
    const template = `
<Transition>
  <view>
    <slot />
    <Icon />
  </view>
</Transition>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/components/popup.vue',
      {
        scopedSlotsCompiler: 'augmented',
        wevuComponentTags: ['Transition', 'Icon'],
      },
    )

    expect(code).toContain('<transition vue-slots="{{ {default:true} }}"><view><slot /><icon /></view></transition>')
    expect(code).not.toContain('generic:scoped-slots-default=')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('augments native component default slots while keeping nested native content inline', () => {
    const template = `
<native-tabbar>
  <native-tabbar-item
    v-for="{ label, icon, to } in tabItems"
    :key="label"
    :icon="icon"
    :name="to.name"
  >
    {{ label }}
  </native-tabbar-item>
</native-tabbar>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/custom-tab-bar/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        wevuComponentTags: [],
      },
    )

    expect(code).toContain('<native-tabbar generic:scoped-slots-default=')
    expect(code).not.toContain('<native-tabbar-item wx:for="{{tabItems}}"')
    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.template).toContain('<native-tabbar-item wx:for="{{__wv_bind_0}}"')
    expect(scopedSlotComponents?.[0]?.template).toContain('>{{__wv_item_0.label}}</native-tabbar-item>')
    expect(scopedSlotComponents?.[0]?.template).not.toContain('generic:scoped-slots-default=')
  })

  it('keeps native-only nested default content inline inside scoped slot components', () => {
    const template = `
<Tabbar>
  <template #default="slotProps">
    <TabbarItem
      v-for="item in list"
      :key="item.label"
      :data-ready="slotProps ? 'ready' : 'missing'"
    >
      <text :data-label="item.label">{{ item.label }}</text>
    </TabbarItem>
  </template>
</Tabbar>
    `.trim()

    const { scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-615/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: false,
      },
    )

    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.template).toContain('<tabbar-item wx:for="{{__wv_bind_0}}"')
    expect(scopedSlotComponents?.[0]?.template).toContain('<text data-label="{{item.label}}">{{item.label}}</text>')
    expect(scopedSlotComponents?.[0]?.template).not.toContain('generic:scoped-slots-default')
    expect(scopedSlotComponents?.[0]?.componentGenerics).toBeUndefined()
  })

  it('keeps wrapped plain default children native when explicit require props wins over augmented mode', () => {
    const template = `
<Provider>
  <view>
    <Leaf />
  </view>
</Provider>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: true,
      },
    )

    expect(code).toContain('<provider vue-slots="{{ {default:true} }}"><view><leaf /></view></provider>')
    expect(code).not.toContain('generic:scoped-slots-default')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps implicit default native for kebab-case mini program components', () => {
    const template = `
<t-cell-group>
  <t-cell title="Composition API" />
</t-cell-group>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain('<t-cell-group><t-cell title="Composition API" /></t-cell-group>')
    expect(code).not.toContain('generic:scoped-slots-default')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps third-party kebab-case component slots native even when slot content uses Vue components', () => {
    const template = `
<t-button>
  <MyIcon />
  保存
</t-button>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        scopedSlotsRequireProps: false,
        wevuComponentTags: ['MyIcon', 'my-icon'],
      },
    )

    expect(code).toContain('<t-button>')
    expect(code).toContain('<my-icon />')
    expect(code).toContain('保存')
    expect(code).toContain('</t-button>')
    expect(code).not.toContain('generic:scoped-slots-default')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps common third-party mini program slot patterns native', () => {
    expectNativeThirdPartySlotOutput(
      `
<t-button>保存</t-button>
      `,
      ['<t-button>保存</t-button>'],
    )

    expectNativeThirdPartySlotOutput(
      `
<t-cell-group>
  <t-cell title="Composition API" />
</t-cell-group>
      `,
      ['<t-cell-group><t-cell title="Composition API" /></t-cell-group>'],
    )

    expectNativeThirdPartySlotOutput(
      `
<van-cell>
  <template #title>
    <MyTitle />
  </template>
  <template #label>
    说明
  </template>
</van-cell>
      `,
      [
        '<van-cell>',
        '<view slot="title"><my-title /></view>',
        '<view slot="label">说明</view>',
        '</van-cell>',
      ],
      { wevuComponentTags: ['MyTitle', 'my-title'] },
    )

    expectNativeThirdPartySlotOutput(
      `
<van-tabbar>
  <van-tabbar-item
    v-for="{ label, icon, to } in tabItems"
    :key="label"
    :icon="icon"
    :name="to.name"
  >
    {{ label }}
  </van-tabbar-item>
</van-tabbar>
      `,
      [
        '<van-tabbar>',
        '<van-tabbar-item wx:for="{{tabItems}}"',
        '>{{__wv_item_0.label}}</van-tabbar-item>',
        '</van-tabbar>',
      ],
    )
  })

  it('ignores comments when checking implicit default slot children', () => {
    const template = `
<map>
  <!-- eslint-disable-next-line vue/valid-v-slot -->
  <template #callout>
    <cover-view>Callout</cover-view>
  </template>
</map>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain('<view slot="callout"><cover-view>Callout</cover-view></view>')
    expect(code).not.toContain('generic:scoped-slots-default')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps native element children inline when plain default scoped slots are enabled', () => {
    const template = `
<view>
  <Leaf />
</view>
    `.trim()

    const { code, scopedSlotComponents } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain('<view><leaf /></view>')
    expect(code).not.toContain('generic:scoped-slots-default')
    expect(scopedSlotComponents).toBeUndefined()
  })

  it('keeps plain named slot outlet native when default scoped slots are enabled', () => {
    const { code, componentGenerics } = compileVueTemplateToWxml(
      '<slot name="action" />',
      '/project/src/components/provider/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toBe('<slot name="action" />')
    expect(componentGenerics?.['scoped-slots-action']).toBeUndefined()
  })

  it('compiles slot fallback content to presence-guarded branches', () => {
    const template = `
<slot name="header"><view>Fallback header</view></slot>
<slot><text>{{ fallbackDefault }}</text></slot>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/components/provider/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain(`<block wx:if="{{vueSlots&&vueSlots.header}}">`)
    expect(code).toContain(`<slot name="header" /></block><block wx:else><view>Fallback header</view></block>`)
    expect(code).toContain(`<block wx:if="{{vueSlots&&vueSlots.default}}">`)
    expect(code).toContain(`<slot /></block><block wx:else><text>{{fallbackDefault}}</text></block>`)
    expect(code).not.toContain('vueSlots[')
    expect(code).not.toContain('<slot name="header"><view>Fallback header</view></slot>')
    expect(code).not.toContain('<slot><text>{{fallbackDefault}}</text></slot>')
  })

  it('compiles scoped slot fallback content to presence-guarded branches', () => {
    const template = `
<slot :item="card.item" :index="card.index">
  <view class="fallback">{{ fallbackDefault }}</view>
</slot>
    `.trim()

    const { code, diagnostics, componentGenerics } = compileVueTemplateToWxml(
      template,
      '/project/src/components/provider/index.vue',
    )

    expect(code).toContain(`<block wx:if="{{vueSlots&&vueSlots.default}}">`)
    expect(code).not.toContain(`<block wx:else><slot /></block>`)
    expect(code).toContain(`<scoped-slots-default wx:if="{{__wvSlotOwnerId}}" __wvSlotOwnerId="{{__wvSlotOwnerId}}" __wvSlotProps="{{['item',card.item,'index',card.index]}}" __wvSlotScope="{{__wvSlotScope}}" />`)
    expect(code).toContain(`</block><block wx:else><view class="fallback">{{fallbackDefault}}</view></block>`)
    expect(code).not.toContain('不支持作用域插槽的兜底内容')
    expect(diagnostics.some(message => message.message.includes('不支持作用域插槽的兜底内容'))).toBe(false)
    expect(componentGenerics?.['scoped-slots-default']).toBe(true)
  })

  it('keeps slot fallback branches nested inside v-if chains', () => {
    const template = `
<slot v-if="a" name="header"><view>A fallback</view></slot>
<slot v-else-if="b" name="header"><view>B fallback</view></slot>
<slot v-else name="header"><view>C fallback</view></slot>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/components/provider/index.vue',
      { scopedSlotsRequireProps: false },
    )

    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.ifAttr}="{{a}}"><block ${DEFAULT_DIRECTIVES.ifAttr}="{{vueSlots&&vueSlots.header}}">`)
    expect(code).toContain(`<slot name="header" /></block><block ${DEFAULT_DIRECTIVES.elseAttr}><view>A fallback</view></block></block>`)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.elifAttr}="{{b}}"><block ${DEFAULT_DIRECTIVES.ifAttr}="{{vueSlots&&vueSlots.header}}">`)
    expect(code).toContain(`<slot name="header" /></block><block ${DEFAULT_DIRECTIVES.elseAttr}><view>B fallback</view></block></block>`)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.elseAttr}><block ${DEFAULT_DIRECTIVES.ifAttr}="{{vueSlots&&vueSlots.header}}">`)
    expect(code).toContain(`<slot name="header" /></block><block ${DEFAULT_DIRECTIVES.elseAttr}><view>C fallback</view></block></block>`)
    expect(code).not.toContain('vueSlots[')
  })

  it('warns when component v-slot and template v-slot are mixed, preferring component slot', () => {
    const template = `
<Child v-slot="{ item }">
  <view>{{ item }}</view>
  <template #extra>
    <view>extra</view>
  </template>
</Child>
    `.trim()

    const { code, diagnostics, scopedSlotComponents } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(diagnostics.some(message => message.message.includes('组件上的 v-slot 与 <template v-slot> 不能同时使用'))).toBe(true)
    expect(code).toContain('vue-slots=')
    expect(scopedSlotComponents).toHaveLength(1)
    expect(scopedSlotComponents?.[0]?.template).toContain('__wvSlotPropsData.item')
    expect(scopedSlotComponents?.[0]?.template).toContain('<view>extra</view>')
  })

  it('falls back to plain slot rendering when scoped slot compiler is disabled', () => {
    const template = `
<Child>
  <template #header="{ title }">
    <view>{{ title }}</view>
  </template>
</Child>
<slot :item="card.item"><view>fallback</view></slot>
    `.trim()

    const { code, diagnostics, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsCompiler: 'off' },
    )

    expect(diagnostics.some(message => message.message.includes('已禁用作用域插槽参数'))).toBe(true)
    expect(code).toContain('<view slot="header"><view>{{title}}</view></view>')
    expect(code).toContain(`vue-slots="{{ {header:true} }}"`)
    expect(classStyleBindings?.some(binding => binding.exp === `{['header']:true}`)).not.toBe(true)
    expect(code).not.toContain('__wvSlotProps=')
  })

  it('keeps plain named slot single child wrapped by default', () => {
    const template = `
<Child>
  <template #icon>
    <img class="probe" src="/cover.png" />
  </template>
</Child>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('<view slot="icon"><image class="img probe" src="/cover.png" /></view>')
    expect(code).toContain(`vue-slots="{{ {icon:true} }}"`)
    expect(classStyleBindings?.some(binding => binding.exp === `{['icon']:true}`)).not.toBe(true)
  })

  it('keeps forwarded slot outlet plain inside wrapped named slot content', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'view', attrs: { slot: 'header' } }])
    expect(code).not.toContain('<slot slot="header"')
    expect(code).not.toContain('<scoped-slots-default')
  })

  it('uses virtual-host slot fallback wrapper strategy when enabled', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
</Child>
    `.trim()

    const { code, slotFallbackWrapperComponent } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapperStrategy: 'virtual-host',
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'weapp-slot-wrapper', attrs: { slot: 'header' } }])
    expect(slotFallbackWrapperComponent).toEqual({
      tagName: 'weapp-slot-wrapper',
      componentBase: 'weapp_vite_internal/slot-wrapper/index',
      template: '<slot></slot>',
      script: 'Component({options:{virtualHost:true,multipleSlots:true}})',
      config: {
        component: true,
      },
    })
  })

  it('keeps legacy view wrapper when virtual-host strategy is disabled', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
</Child>
    `.trim()

    const { code, slotFallbackWrapperComponent } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapperStrategy: 'view',
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'view', attrs: { slot: 'header' } }])
    expect(code).not.toContain('<weapp-slot-wrapper')
    expect(slotFallbackWrapperComponent).toBeUndefined()
  })

  it('lets explicit slot fallback wrapper override virtual-host strategy', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
</Child>
    `.trim()

    const { code, slotFallbackWrapperComponent } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapperStrategy: 'virtual-host',
        slotFallbackWrapper: 'view',
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'view', attrs: { slot: 'header' } }])
    expect(code).not.toContain('<weapp-slot-wrapper')
    expect(slotFallbackWrapperComponent).toBeUndefined()
  })

  it('uses configured global slot fallback wrapper tag', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'cover-view',
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'cover-view', attrs: { slot: 'header' } }])
  })

  it('uses component and slot matched fallback wrapper rules for multiple named slots', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
<Other>
  <template #header>
    <slot />
  </template>
</Other>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: {
          tag: 'view',
          rules: [
            { component: 'Child', slot: 'header', tag: 'cover-view' },
            { component: 'Child', slot: 'footer', tag: 'text' },
            { component: 'Other', slot: 'header', tag: 'custom-header' },
          ],
        },
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([
      { owner: 'child', tag: 'cover-view', attrs: { slot: 'header' } },
      { owner: 'child', tag: 'text', attrs: { slot: 'footer' } },
      { owner: 'other', tag: 'custom-header', attrs: { slot: 'header' } },
    ])
  })

  it('uses resolved defineOptions component name for fallback wrapper rules', () => {
    const template = `
<child-alias>
  <template #header>
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</child-alias>
<OtherAlias>
  <template #header>
    <slot />
  </template>
</OtherAlias>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        componentNameMap: {
          'child-alias': 'HelloWorld',
          'OtherAlias': 'HelloWorld',
        },
        slotFallbackWrapper: {
          tag: 'view',
          rules: [
            { componentName: 'HelloWorld', slot: 'header', tag: 'cover-view' },
            { component: 'child-alias', componentName: 'HelloWorld', slot: 'footer', tag: 'text' },
          ],
        },
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([
      { owner: 'child-alias', tag: 'cover-view', attrs: { slot: 'header' } },
      { owner: 'child-alias', tag: 'text', attrs: { slot: 'footer' } },
      { owner: 'other-alias', tag: 'cover-view', attrs: { slot: 'header' } },
    ])
  })

  it('uses component-level and slot-specific local fallback wrapper config', () => {
    const template = `
<Child slot-wrapper="cover-view" slot-wrapper-footer="text">
  <template #header>
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    expect(code).toContain('<child')
    expect(code).not.toContain('slot-wrapper=')
    expect(code).not.toContain('slot-wrapper-footer=')
    expect(forwardedSlotWrappers(code)).toMatchObject([
      { tag: 'cover-view', attrs: { slot: 'header' } },
      { tag: 'text', attrs: { slot: 'footer' } },
    ])
  })

  it('passes configured attrs to slot fallback wrappers', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: {
          tag: 'view',
          attrs: {
            'class': 'slot-wrapper',
            'data-role': 'fallback',
          },
          rules: [
            {
              component: 'Child',
              slot: 'footer',
              attrs: {
                class: 'footer-wrapper',
              },
            },
          ],
        },
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([
      { tag: 'view', attrs: { 'slot': 'header', 'class': 'slot-wrapper', 'data-role': 'fallback' } },
      { tag: 'view', attrs: { 'slot': 'footer', 'class': 'footer-wrapper', 'data-role': 'fallback' } },
    ])
  })

  it('uses component-level and slot-specific local fallback wrapper class and style', () => {
    const template = `
<Child
  slot-wrapper="cover-view"
  slot-wrapper-class="slot-default"
  slot-wrapper-style="padding: 8px"
  slot-wrapper-footer="view"
  slot-wrapper-footer-class="slot-footer"
  slot-wrapper-footer-style="margin-top: 12px"
>
  <template #header>
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([
      { tag: 'cover-view', attrs: { slot: 'header', class: 'slot-default', style: 'padding: 8px' } },
      { tag: 'view', attrs: { slot: 'footer', class: 'slot-footer', style: 'margin-top: 12px' } },
    ])
  })

  it('uses template-level fallback wrapper config as nearest slot override', () => {
    const template = `
<Child
  slot-wrapper="cover-view"
  slot-wrapper-class="slot-default"
  slot-wrapper-style="padding: 8px"
  slot-wrapper-header="view"
  slot-wrapper-header-class="slot-header-owner"
>
  <template
    #header
    slot-wrapper="text"
    slot-wrapper-class="slot-header-template"
    slot-wrapper-style="margin-top: 12px"
  >
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([
      { tag: 'text', attrs: { slot: 'header', class: 'slot-header-template', style: 'margin-top: 12px' } },
      { tag: 'cover-view', attrs: { slot: 'footer', class: 'slot-default', style: 'padding: 8px' } },
    ])
    expect(code).not.toContain('slot-wrapper=')
    expect(code).not.toContain('slot-wrapper-header=')
  })

  it('supports dynamic template-level fallback wrapper class and style', () => {
    const template = `
<Child :slot-wrapper-class="ownerClass">
  <template
    #header
    slot-wrapper="cover-view"
    :slot-wrapper-class="headerClass"
    :slot-wrapper-style="headerStyle"
  >
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    const binding = (expression: string) => classStyleBindings!.find(entry => entry.exp.includes(expression))!.name
    expect(forwardedSlotWrappers(code)).toMatchObject([
      { tag: 'cover-view', attrs: { slot: 'header', class: `{{${binding('headerClass')}}}`, style: `{{${binding('headerStyle')}}}` } },
      { tag: 'view', attrs: { slot: 'footer', class: `{{${binding('ownerClass')}}}` } },
    ])
  })

  it('supports dynamic local fallback wrapper class and style', () => {
    const template = `
<Child
  :slot-wrapper-class="headerClass"
  :slot-wrapper-style="headerStyle"
  :slot-wrapper-footer-class="footerClass"
>
  <template #header>
    <slot />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    const wrappers = forwardedSlotWrappers(code)
    expect(wrappers).toMatchObject([
      { tag: 'view', attrs: { slot: 'header' } },
      { tag: 'view', attrs: { slot: 'footer' } },
    ])
    for (const [index, property, expression] of [[0, 'class', 'headerClass'], [0, 'style', 'headerStyle'], [1, 'class', 'footerClass'], [1, 'style', 'headerStyle']] as const) {
      const name = wrappers[index]!.attrs[property]!.slice(2, -2)
      expect(classStyleBindings!.find(binding => binding.name === name)?.exp).toContain(expression)
    }
  })

  it('supports colon-style local fallback wrapper config for compatibility', () => {
    const template = `
<Child slot-wrapper:footer="text">
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    expect(code).not.toContain('slot-wrapper:footer=')
    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'text', attrs: { slot: 'footer' } }])
  })

  it('uses configured single-root no-wrapper strategy per component slot', () => {
    const template = `
<Child>
  <template #header>
    <image src="/cover.png" />
  </template>
  <template #footer>
    <image src="/footer.png" />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        slotFallbackWrapper: {
          tag: 'view',
          rules: [
            { component: 'Child', slot: 'header', singleRootNoWrapper: true },
            { component: 'Child', slot: 'footer', tag: 'cover-view' },
          ],
        },
      },
    )

    expect(code).toContain('<image slot="header" src="/cover.png" />')
    expect(code).toContain('<cover-view slot="footer"><image src="/footer.png" /></cover-view>')
  })

  it('projects fallback wrapper attrs when single-root no-wrapper succeeds', () => {
    const template = `
<Child slot-wrapper-class="slot-icon" slot-single-root-no-wrapper-icon>
  <template #icon>
    <image src="/cover.png" />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    expect(code).toContain('<image slot="icon" class="slot-icon" src="/cover.png" />')
  })

  it('projects template-level fallback wrapper attrs when single-root no-wrapper succeeds', () => {
    const template = `
<Child slot-wrapper-class="owner-icon">
  <template #icon slot-wrapper-class="template-icon" slot-single-root-no-wrapper>
    <image src="/cover.png" />
  </template>
  <template #footer>
    <slot />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      {
        slotFallbackWrapper: 'view',
      },
    )

    expect(code).toContain('<image slot="icon" class="template-icon" src="/cover.png" />')
    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'view', attrs: { slot: 'footer', class: 'owner-icon' } }])
  })

  it('allows explicit block slot fallback wrapper', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
</Child>
    `.trim()

    const { code, diagnostics } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      {
        slotFallbackWrapper: 'block',
      },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([{ tag: 'block', attrs: { slot: 'header' } }])
    expect(diagnostics).toEqual([])
  })

  it('emits slot presence metadata for implicit default slots', () => {
    const template = `
<Child>
  <view>default content</view>
</Child>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`vue-slots="{{ {default:true} }}"`)
    expect(classStyleBindings?.some(binding => binding.exp === `{['default']:true}`)).not.toBe(true)
  })

  it('emits slot presence metadata for implicit default slots inside v-for components', () => {
    const template = `
<MyCell v-for="{ key, src } in items" :key="key">
  <image :src="src" />
</MyCell>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('<my-cell ')
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{items}}"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forItemAttr}="__wv_item_0"`)
    expect(code).toContain(`${DEFAULT_DIRECTIVES.keyAttr}="key"`)
    expect(code).toContain(`vue-slots="{{__wv_bind_0[__wv_index_1]}}"`)
    expect(code).toContain('<image src="{{__wv_item_0.src}}" />')
    expect(classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.exp === `{['default']:true}`)).toBe(true)
  })

  it('keeps implicit default slot metadata runtime-bound inside v-for components when scoped slot compiler is disabled', () => {
    const template = `
<MyCell v-for="{ key, src } in items" :key="key">
  <image :src="src" />
</MyCell>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { scopedSlotsCompiler: 'off' },
    )

    expect(code).toContain('<my-cell ')
    expect(code).toContain(`${DEFAULT_DIRECTIVES.forAttr}="{{items}}"`)
    expect(code).toContain(`vue-slots="{{__wv_bind_0[__wv_index_1]}}"`)
    expect(code).not.toContain('vue-slots="{{ {default:true} }}"')
    expect(classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.exp === `{['default']:true}`)).toBe(true)
  })

  it('guards plain slot metadata and fallback content with template v-if', () => {
    const template = `
<Child>
  <template #header v-if="showHeader">
    <view>Header</view>
  </template>
</Child>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`vue-slots="{{__wv_bind_0}}"`)
    expect(code).not.toContain('vue-slot-flags')
    expect(classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.exp === `{['header']:(showHeader)}`)).toBe(true)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.ifAttr}="{{showHeader}}"><view slot="header">`)
  })

  it('keeps repeated conditional slot templates in slot metadata order', () => {
    const template = `
<Child>
  <template #header v-if="showPrimary">
    <view>Primary</view>
  </template>
  <template #header v-if="showSecondary">
    <view>Secondary</view>
  </template>
</Child>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`vue-slots="{{__wv_bind_0}}"`)
    expect(code).not.toContain('vue-slot-flags')
    expect(classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.exp === `{['header']:(showPrimary)||(showSecondary)}`)).toBe(true)
  })

  it('keeps v-if and v-else named slot branches intact', () => {
    const template = `
<Card>
  <template #header v-if="abc">
    <view />
  </template>
  <template #header v-else>
    <text />
  </template>
</Card>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`<card vue-slots="{{ {header:true} }}">`)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.ifAttr}="{{abc}}"><view slot="header"><view /></view></block>`)
    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.elseAttr}><view slot="header"><text /></view></block>`)
    expect(code).not.toContain('<view slot="header"><text /></view></Card>')
    expect(classStyleBindings?.some(binding => binding.exp === `{['header']:true}`)).not.toBe(true)
  })

  it('keeps non-identifier static slot names in runtime metadata binding', () => {
    const template = `
<Card>
  <template #foo-bar>
    <view />
  </template>
</Card>
    `.trim()

    const { code, classStyleBindings } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain(`<card vue-slots="{{__wv_bind_0}}">`)
    expect(code).toContain('<view slot="foo-bar"><view /></view>')
    expect(code).not.toContain('vue-slots="{{ {foo-bar:true} }}"')
    expect(classStyleBindings?.some(binding => binding.name === '__wv_bind_0' && binding.exp === `{['foo-bar']:true}`)).toBe(true)
  })

  it('projects plain named slot single child without synthetic view wrapper when enabled', () => {
    const template = `
<Child>
  <template #icon>
    <img class="probe" src="/cover.png" />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { slotSingleRootNoWrapper: true },
    )

    expect(code).toContain('<image slot="icon" class="img probe" src="/cover.png" />')
    expect(code).not.toContain('<view slot="icon">')
  })

  it('keeps forwarded slot outlet wrapped inside plain named slot when default slot augmentation is enabled', () => {
    const template = `
<Child>
  <template #header>
    <slot />
  </template>
  <template #footer>
    <slot name="footer" />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/issue-613/index.vue',
      { slotSingleRootNoWrapper: true },
    )

    expect(forwardedSlotWrappers(code)).toMatchObject([
      { tag: 'view', attrs: { slot: 'header' } },
      { tag: 'view', attrs: { slot: 'footer' }, slot: { name: 'footer' } },
    ])
    expect(code).not.toContain('<slot slot="header"')
    expect(code).not.toContain('<slot slot="footer"')
    expect(code).not.toContain('<scoped-slots-default slot="header"')
  })

  it('projects plain named slot v-if single child without putting slot on block when enabled', () => {
    const template = `
<Child>
  <template #text>
    <text v-if="value" v-text="value" />
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { slotSingleRootNoWrapper: true },
    )

    expect(code).toContain(`<block ${DEFAULT_DIRECTIVES.ifAttr}="{{value}}"><text slot="text">{{value}}</text></block>`)
    expect(code).not.toContain('<block slot="text"')
    expect(code).not.toContain('<view slot="text">')
  })

  it('keeps plain named slot multiple children wrapped when enabled', () => {
    const template = `
<Child>
  <template #header>
    <view>A</view>
    <view>B</view>
  </template>
</Child>
    `.trim()

    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { slotSingleRootNoWrapper: true },
    )

    expect(code).toContain('<view slot="header"><view>A</view><view>B</view></view>')
    expect(code).not.toContain('<block slot="header">')
  })

  it.each([
    ['weapp', 'bindtap'],
    ['alipay', 'onTap'],
    ['tt', 'bindtap'],
    ['swan', 'bindtap'],
    ['jd', 'bindtap'],
    ['xhs', 'bindtap'],
  ])('applies platform template attrs for %s', (platform, expectedEventAttr) => {
    const template = `
<view v-if="ok">A</view>
<view v-else-if="other">B</view>
<view v-else>C</view>
<view v-for="(item, index) in list" :key="item.id" @tap="onTap">{{ item.name }}</view>
    `.trim()

    const templatePlatform = getMiniProgramTemplatePlatform(platform as any)
    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { platform: templatePlatform },
    )

    expect(code).toContain(templatePlatform.directives.ifAttr)
    expect(code).toContain(templatePlatform.directives.elifAttr)
    expect(code).toContain(templatePlatform.directives.elseAttr)
    expect(code).toContain(templatePlatform.directives.forAttr)
    expect(code).toContain(templatePlatform.directives.keyAttr)
    expect(code).toContain(expectedEventAttr)
  })

  it.each([
    ['weapp', '@tap="onTap"', 'bindtap="onTap"'],
    ['weapp', '@tap.stop="onTap"', 'catchtap="onTap"'],
    ['weapp', '@tap.catch="onTap"', 'catchtap="onTap"'],
    ['weapp', '@tap.capture="onTap"', 'capture-bind:tap="onTap"'],
    ['weapp', '@tap.capture.stop="onTap"', 'capture-catch:tap="onTap"'],
    ['weapp', '@tap.stop.capture="onTap"', 'capture-catch:tap="onTap"'],
    ['weapp', '@tap.capture.catch="onTap"', 'capture-catch:tap="onTap"'],
    ['weapp', '@tap.mut="onTap"', 'mut-bind:tap="onTap"'],
    ['weapp', '@tap.catch.capture="onTap"', 'capture-catch:tap="onTap"'],
    ['weapp', '@tap.prevent="onTap"', 'bindtap="onTap"'],
    ['weapp', '@tap.once="onTap"', 'bindtap="onTap"'],
    ['weapp', '@tap.self="onTap"', 'bindtap="onTap"'],
    ['weapp', '@tap.passive="onTap"', 'bindtap="onTap"'],
    ['weapp', '@tap.stop.prevent="onTap"', 'catchtap="onTap"'],
    ['weapp', '@click.catch="onTap"', 'catchtap="onTap"'],
    ['weapp', '@overlay-click="onTap"', 'bind:overlay-click="onTap"'],
    ['weapp', '@overlay-click.stop="onTap"', 'catch:overlay-click="onTap"'],
    ['weapp', '@quantityChange="onTap"', 'bind:quantity-change="onTap"'],
    ['tt', '@tap.stop="onTap"', 'catchtap="onTap"'],
    ['tt', '@tap.catch="onTap"', 'catchtap="onTap"'],
    ['tt', '@overlay-click="onTap"', 'bind:overlay-click="onTap"'],
    ['tt', '@quantityChange="onTap"', 'bind:quantity-change="onTap"'],
    ['swan', '@tap.stop="onTap"', 'catchtap="onTap"'],
    ['swan', '@tap.catch="onTap"', 'catchtap="onTap"'],
    ['swan', '@overlay-click="onTap"', 'bind:overlay-click="onTap"'],
    ['swan', '@quantityChange="onTap"', 'bind:quantity-change="onTap"'],
    ['alipay', '@tap="onTap"', 'onTap="onTap"'],
    ['alipay', '@tap.stop="onTap"', 'catchTap="onTap"'],
    ['alipay', '@tap.capture.stop="onTap"', 'captureCatchTap="onTap"'],
    ['alipay', '@tap.catch="onTap"', 'catchTap="onTap"'],
    ['alipay', '@tap.capture="onTap"', 'captureTap="onTap"'],
    ['alipay', '@tap.capture.catch="onTap"', 'captureCatchTap="onTap"'],
    ['alipay', '@tap.prevent="onTap"', 'onTap="onTap"'],
    ['alipay', '@tap.once="onTap"', 'onTap="onTap"'],
    ['alipay', '@tap.mut="onTap"', 'onTap="onTap"'],
    ['alipay', '@quantityChange="onTap"', 'onQuantityChange="onTap"'],
  ])('maps event modifiers for %s template events: %s', (platform, eventDirective, expectedAttr) => {
    const template = `<view ${eventDirective}>Tap</view>`
    const { code } = compileVueTemplateToWxml(
      template,
      '/project/src/pages/index/index.vue',
      { platform: getMiniProgramTemplatePlatform(platform as any) },
    )

    expect(code).toContain(expectedAttr)
  })

  it('transforms v-model for input-like elements', () => {
    const template = `
      <input type="checkbox" v-model="checked" />
      <select v-model="selected" />
    `
    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('checked="{{checked}}"')
    expect(code).toContain('value="{{selected}}"')
    expect(code).toContain('bindchange="__weapp_vite_model"')
    expect(code).toContain('data-wv-model="checked"')
    expect(code).toContain('data-wv-model="selected"')
  })

  it('transforms component v-model arguments to matching prop and update event', () => {
    const template = `<UseModelFeature v-model:panelTitle.trim="panelTitle" v-model.trim="childModelValue" />`
    const { code, inlineExpressions, diagnostics } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('panel-title="{{panelTitle}}"')
    expect(code).toContain('panel-title-modifiers=')
    expect(code).toContain('model-value="{{childModelValue}}"')
    expect(code).toContain('model-modifiers=')
    expect(code).toContain('bind:update-paneltitle="__weapp_vite_inline"')
    expect(code).toContain('bind:update-modelvalue="__weapp_vite_inline"')
    expect(code).toContain('data-wd-update-paneltitle="1"')
    expect(code).toContain('data-wi-update-paneltitle="i0"')
    expect(code).toContain('data-wd-update-modelvalue="1"')
    expect(code).toContain('data-wi-update-modelvalue="i1"')
    expect(inlineExpressions?.[0]?.expression).toBe(
      `${inlineExpressions?.[0]?.parameterNames.context}.panelTitle=${inlineExpressions?.[0]?.parameterNames.event}`,
    )
    expect(inlineExpressions?.[1]?.expression).toBe(
      `${inlineExpressions?.[1]?.parameterNames.context}.childModelValue=${inlineExpressions?.[1]?.parameterNames.event}`,
    )
    expect(diagnostics).toEqual([])
  })

  it('warns for v-model arguments on native mini-program elements', () => {
    const template = `<input v-model:abc="xyz" />`
    const { code, diagnostics } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('<input />')
    expect(code).not.toContain('value="{{xyz}}"')
    expect(code).not.toContain('data-wv-model="xyz"')
    expect(diagnostics).toContainEqual(expect.objectContaining({
      message: '原生小程序元素不支持 v-model 参数，已忽略该 v-model。',
    }))
  })

  it('warns for unsupported v-model host while keeping fallback binding', () => {
    const template = `<custom-input v-model="value" />`
    const { code, diagnostics } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('model-value="{{value}}"')
    expect(code).toContain('bind:update-modelvalue="__weapp_vite_inline"')
    expect(diagnostics).toEqual([])
  })

  it('treats input as void tag even without explicit self-closing slash', () => {
    const template = `
<view>
  <input class="a" :value="name">
  <view class="b">{{ name }}</view>
</view>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('<input class="a" value="{{name}}" />')
    expect(code).not.toContain('</input>')
    expect(code).toContain('<view class="b">{{name}}</view>')
  })

  it('handles custom directives with and without expression', () => {
    const withExp = compileVueTemplateToWxml(
      `<view v-track="eventId" />`,
      '/project/src/pages/index/index.vue',
    )
    expect(withExp.code).toContain('data-v-track="{{eventId}}"')

    const withoutExp = compileVueTemplateToWxml(
      `<view v-analytics />`,
      '/project/src/pages/index/index.vue',
    )
    expect(withoutExp.code).toContain('data-v-analytics')
    expect(withoutExp.diagnostics.some(message => message.message.includes('v-analytics'))).toBe(true)
  })

  it('transforms keep-alive and transition builtin tags', () => {
    const keepAlive = compileVueTemplateToWxml(
      `<keep-alive><view>A</view></keep-alive>`,
      '/project/src/pages/index/index.vue',
    )
    expect(keepAlive.code).toContain('<block data-keep-alive="true">')
    expect(keepAlive.code).toContain('<view>A</view>')

    const transition = compileVueTemplateToWxml(
      `<transition><view>B</view></transition>`,
      '/project/src/pages/index/index.vue',
    )
    expect(transition.code).toContain('<view>B</view>')
    expect(transition.code).not.toContain('<transition')
    expect(transition.diagnostics.some(message => message.message.includes('<transition>'))).toBe(true)
  })

  it('maps Teleport to root-portal on WeChat', () => {
    const mapped = compileVueTemplateToWxml(
      `<Teleport to="body"><view class="modal">A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(mapped.code).toContain('<root-portal enable="{{true}}">')
    expect(mapped.code).toContain('<view class="modal">A</view>')
    expect(mapped.code).not.toContain('to="body"')
    expect(mapped.code).not.toContain('Teleport')
    expect(mapped.diagnostics).toHaveLength(1)
    expect(mapped.diagnostics[0]).toMatchObject({ code: 'WV1010', severity: 'warning', source: 'template' })

    const lowercase = compileVueTemplateToWxml(
      `<teleport to="#app" defer><view>B</view></teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(lowercase.code).toContain('<root-portal enable="{{true}}">')
    expect(lowercase.code).not.toContain('defer')

    for (const target of ['html', '#root', 'BODY']) {
      const result = compileVueTemplateToWxml(
        `<Teleport to="${target}"><view>C</view></Teleport>`,
        '/project/src/pages/index/index.vue',
      )
      expect(result.code).toBe('<root-portal enable="{{true}}"><view>C</view></root-portal>')
      expect(result.diagnostics[0]?.code).toBe('WV1010')
    }
  })

  it('maps Teleport disabled to reversed root-portal enable', () => {
    const staticDisabled = compileVueTemplateToWxml(
      `<Teleport to="body" disabled><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(staticDisabled.code).toContain('<root-portal enable="{{false}}">')

    const literalTrue = compileVueTemplateToWxml(
      `<Teleport to="body" :disabled="true"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(literalTrue.code).toContain('<root-portal enable="{{false}}">')

    const literalFalse = compileVueTemplateToWxml(
      `<Teleport to="body" :disabled="false"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(literalFalse.code).toContain('<root-portal enable="{{true}}">')

    const dynamic = compileVueTemplateToWxml(
      `<Teleport to="body" :disabled="isInline"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(dynamic.code).toContain('<root-portal enable="{{!(isInline)}}">')

    const compound = compileVueTemplateToWxml(
      `<Teleport to="body" :disabled="a && !b"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(compound.code).toContain('enable="{{!(a && !b)}}"')
  })

  it('falls back to runtime binding for Teleport disabled expressions', () => {
    const { code } = compileVueTemplateToWxml(
      `<Teleport to="body" :disabled="check(value)"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(code).toMatch(/enable="\{\{__wv_bind_\d+\}\}"/)
  })

  it('keeps structural directives when mapping Teleport', () => {
    const conditional = compileVueTemplateToWxml(
      `<Teleport v-if="show" to="body"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(conditional.code).toContain(`${DEFAULT_TEMPLATE_PLATFORM.directives.ifAttr}="{{show}}"`)
    expect(conditional.code).toContain('<root-portal enable="{{true}}">')

    const loop = compileVueTemplateToWxml(
      `<Teleport v-for="item in list" :key="item.id" to="body" :disabled="item.hidden"><view>{{ item.name }}</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(loop.code).toContain(`${DEFAULT_TEMPLATE_PLATFORM.directives.forAttr}="{{list}}"`)
    expect(loop.code).toContain('enable="{{!(item.hidden)}}"')
    expect(loop.code).toContain('<root-portal')
  })

  it('degrades Teleport when target or platform is unsupported', () => {
    const anchorTarget = compileVueTemplateToWxml(
      `<Teleport to="#inner-target"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(anchorTarget.code).toBe('<view>A</view>')
    const anchorDiagnostic = anchorTarget.diagnostics.find(message => message.message.includes('#inner-target'))
    expect(anchorDiagnostic).toMatchObject({
      code: 'WV1007',
      filename: '/project/src/pages/index/index.vue',
      severity: 'warning',
      source: 'template',
    })
    expect(anchorDiagnostic?.loc).toBeDefined()

    const dynamicTarget = compileVueTemplateToWxml(
      `<Teleport :to="target"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(dynamicTarget.code).toBe('<view>A</view>')
    expect(dynamicTarget.diagnostics.some(message => message.message.includes('动态 :to'))).toBe(true)

    const missingTarget = compileVueTemplateToWxml(
      `<Teleport><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(missingTarget.code).toBe('<view>A</view>')
    expect(missingTarget.diagnostics.some(message => message.message.includes('缺少必需的 to'))).toBe(true)

    const conditionalDegrade = compileVueTemplateToWxml(
      `<Teleport v-if="show" to="#inner-target"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(conditionalDegrade.code).toContain(`${DEFAULT_TEMPLATE_PLATFORM.directives.ifAttr}="{{show}}"`)
    expect(conditionalDegrade.code).toContain('<view>A</view>')
    expect(conditionalDegrade.code).not.toContain('root-portal')

    const alipay = compileVueTemplateToWxml(
      `<Teleport to="body"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
      { platform: getMiniProgramTemplatePlatform('alipay') },
    )
    expect(alipay.code).toBe('<view>A</view>')
    expect(alipay.diagnostics.some(message => message.message.includes('仅在微信平台'))).toBe(true)

    const jd = compileVueTemplateToWxml(
      `<Teleport to="body"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
      { platform: getMiniProgramTemplatePlatform('jd') },
    )
    expect(jd.code).toBe('<view>A</view>')
    expect(jd.diagnostics.some(message => message.message.includes('仅在微信平台'))).toBe(true)

    for (const platform of ['tt', 'swan'] as const) {
      const result = compileVueTemplateToWxml(
        `<Teleport to="body"><view>A</view></Teleport>`,
        '/project/src/pages/index/index.vue',
        { platform: getMiniProgramTemplatePlatform(platform) },
      )
      expect(result.code).toBe('<view>A</view>')
      expect(result.diagnostics.some(message => message.message.includes('仅在微信平台'))).toBe(true)
    }
  })

  it('matches Teleport tags case-insensitively and reports unsupported errors', () => {
    const upperCase = compileVueTemplateToWxml(
      `<TELEPORT to="body"><view>A</view></TELEPORT>`,
      '/project/src/pages/index/index.vue',
    )
    expect(upperCase.code).toBe('<root-portal enable="{{true}}"><view>A</view></root-portal>')
    expect(upperCase.diagnostics[0]?.code).toBe('WV1010')

    const mixedCase = compileVueTemplateToWxml(
      `<tElEpOrT to="#app"><view>B</view></tElEpOrT>`,
      '/project/src/pages/index/index.vue',
    )
    expect(mixedCase.code).toBe('<root-portal enable="{{true}}"><view>B</view></root-portal>')
    expect(mixedCase.diagnostics[0]?.code).toBe('WV1010')

    const unsupportedError = compileVueTemplateToWxml(
      `<Teleport to="#inner"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
      { teleport: { unsupported: 'error' } },
    )
    expect(unsupportedError.code).toBe('<view>A</view>')
    expect(unsupportedError.diagnostics[0]).toMatchObject({
      code: 'WV1007',
      severity: 'error',
      source: 'template',
    })
    expect(unsupportedError.diagnostics[0]?.loc).toBeDefined()
  })

  it('keeps degraded Teleport children inside the outer root-portal', () => {
    const { code, diagnostics } = compileVueTemplateToWxml(
      `<Teleport to="body"><view class="outer"><Teleport to="#inner"><view>inner</view></Teleport></view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(code).toContain('<root-portal enable="{{true}}">')
    expect(code).toContain('<view class="outer"><view>inner</view></view>')
    expect(diagnostics.some(message => message.message.includes('#inner'))).toBe(true)
  })

  it('degrades Teleport spread v-bind with a dedicated diagnostic', () => {
    const objectLiteral = compileVueTemplateToWxml(
      `<Teleport v-bind="{ to: 'body' }"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(objectLiteral.code).toBe('<view>A</view>')
    expect(objectLiteral.diagnostics).toHaveLength(1)
    expect(objectLiteral.diagnostics[0]?.message).toContain('v-bind')
    expect(objectLiteral.diagnostics[0]?.message).not.toContain('缺少必需的 to')

    const spreadAttrs = compileVueTemplateToWxml(
      `<Teleport v-bind="attrs"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(spreadAttrs.code).toBe('<view>A</view>')
    expect(spreadAttrs.diagnostics[0]?.message).toContain('v-bind')
    expect(spreadAttrs.diagnostics[0]?.message).not.toContain('缺少必需的 to')
  })

  it('emits stable Teleport diagnostic codes for every degrade reason', () => {
    const cases: Array<[string, string]> = [
      ['<Teleport><view>A</view></Teleport>', 'WV1004'],
      ['<Teleport :to="target"><view>A</view></Teleport>', 'WV1005'],
      ['<Teleport v-bind="attrs"><view>A</view></Teleport>', 'WV1006'],
      ['<Teleport to=""><view>A</view></Teleport>', 'WV1007'],
      ['<Teleport to="#inner"><view>A</view></Teleport>', 'WV1007'],
    ]
    for (const [template, code] of cases) {
      const { diagnostics } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')
      expect(diagnostics[0]?.code).toBe(code)
      expect(diagnostics[0]?.severity).toBe('warning')
    }

    const alipay = compileVueTemplateToWxml(
      `<Teleport to="body"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
      { platform: getMiniProgramTemplatePlatform('alipay') },
    )
    expect(alipay.diagnostics[0]?.code).toBe('WV1008')
  })

  it('warns when Teleport class/style lands on the root-portal host', () => {
    const withClass = compileVueTemplateToWxml(
      `<Teleport to="body" class="overlay" :style="{ zIndex: 2 }"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(withClass.code).toContain('class="overlay"')
    expect(withClass.diagnostics.find(message => message.code === 'WV1009')).toMatchObject({
      severity: 'warning',
      source: 'template',
    })

    const withoutClass = compileVueTemplateToWxml(
      `<Teleport to="body"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(withoutClass.diagnostics.some(message => message.code === 'WV1009')).toBe(false)
  })

  it('disables Teleport mapping globally', () => {
    const globalOff = compileVueTemplateToWxml(
      `<Teleport to="body"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
      { teleport: { enabled: false } },
    )
    expect(globalOff.code).toBe('<view>A</view>')
    expect(globalOff.diagnostics).toHaveLength(0)
  })

  it('skips the root-portal base library hint when the configured version satisfies it', () => {
    for (const version of ['2.26.1', '2.32.3', '3.10.2', ' v2.26.1 ', 'V3.17.2']) {
      const satisfied = compileVueTemplateToWxml(
        `<Teleport to="body"><view>A</view></Teleport>`,
        '/project/src/pages/index/index.vue',
        { baseLibraryVersion: version },
      )
      expect(satisfied.code).toBe('<root-portal enable="{{true}}"><view>A</view></root-portal>')
      expect(satisfied.diagnostics.filter(item => item.code === 'WV1010')).toHaveLength(0)
    }
  })

  it('reports the root-portal base library hint once per shared hint state', () => {
    const hintState = { reported: new Set<string>() }
    const first = compileVueTemplateToWxml(
      `<Teleport to="body"><view>A</view></Teleport>`,
      '/project/src/pages/first/index.vue',
      { baseLibraryVersion: '2.25.2', baseLibraryHintState: hintState },
    )
    const second = compileVueTemplateToWxml(
      `<Teleport to="body"><view>B</view></Teleport>`,
      '/project/src/pages/second/index.vue',
      { baseLibraryVersion: '2.25.2', baseLibraryHintState: hintState },
    )
    expect(first.diagnostics.filter(item => item.code === 'WV1010')).toHaveLength(1)
    expect(second.diagnostics.filter(item => item.code === 'WV1010')).toHaveLength(0)
  })

  it('keeps the root-portal hint for aliases or versions below the enable requirement', () => {
    for (const version of [undefined, 'latest', 'trial', 'widelyUsed', '2.26.1-beta', '2.25.2', '2.26.0']) {
      const result = compileVueTemplateToWxml(
        `<Teleport to="body"><view>A</view></Teleport>`,
        '/project/src/pages/index/index.vue',
        version ? { baseLibraryVersion: version } : undefined,
      )
      expect(result.diagnostics.filter(item => item.code === 'WV1010')).toHaveLength(1)
    }
  })

  it('maps Teleport edge cases at the root node and with passthrough attributes', () => {
    const root = compileVueTemplateToWxml(
      `<Teleport to="body"><view>A</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(root.code).toBe('<root-portal enable="{{true}}"><view>A</view></root-portal>')

    const padded = compileVueTemplateToWxml(
      `<Teleport to=" body "><view>B</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(padded.code).toBe('<root-portal enable="{{true}}"><view>B</view></root-portal>')

    const deferDisabled = compileVueTemplateToWxml(
      `<Teleport to="body" defer disabled><view>C</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(deferDisabled.code).toContain('<root-portal enable="{{false}}">')
    expect(deferDisabled.code).not.toContain('defer')

    const externalClass = compileVueTemplateToWxml(
      `<Teleport to="body" external-class="teleport-external"><view>D</view></Teleport>`,
      '/project/src/pages/index/index.vue',
    )
    expect(externalClass.code).toContain('external-class="teleport-external"')
  })

  it('normalizes class/style object-array bindings and warns on spread syntax', () => {
    const template = `
<view
  :class="[baseClass, { active: isActive, [dynamicClass]: dynamicEnabled }, ...extraClass]"
  :style="[{ color }, { width: width + 'px', [dynamicKey]: dynamicValue }, ...extraStyle]"
/>
    `.trim()

    const { code } = compileVueTemplateToWxml(template, '/project/src/pages/index/index.vue')

    expect(code).toContain('class="{{__wv_cls_0}}"')
    expect(code).toContain('style="{{__wv_style_0}}"')
  })

  it('handles builtin template attrs and structural directives', () => {
    const namedTemplate = compileVueTemplateToWxml(
      `<template name="x" is="y" data="z"><view>A</view></template>`,
      '/project/src/pages/index/index.vue',
    )
    expect(namedTemplate.code).toContain('<template name="x" is="y" data="z">')

    const forTemplate = compileVueTemplateToWxml(
      `<template v-for="item in list"><view>{{ item }}</view></template>`,
      '/project/src/pages/index/index.vue',
    )
    expect(forTemplate.code).toContain(`${DEFAULT_TEMPLATE_PLATFORM.directives.forAttr}="{{list}}"`)
    expect(forTemplate.code).toContain('<block')

    const conditionalTemplate = compileVueTemplateToWxml(
      `<template v-if="ok"><view>B</view></template>`,
      '/project/src/pages/index/index.vue',
    )
    expect(conditionalTemplate.code).toContain(`${DEFAULT_TEMPLATE_PLATFORM.directives.ifAttr}="{{ok}}"`)
  })

  it('supports dynamic component fallback and :is rendering branches', () => {
    const withoutIs = compileVueTemplateToWxml(
      `<component><view>fallback</view></component>`,
      '/project/src/pages/index/index.vue',
    )
    expect(withoutIs.code).toContain('<component>')
    expect(withoutIs.diagnostics.some(message => message.message.includes('<component> 未提供 :is'))).toBe(true)

    const withIs = compileVueTemplateToWxml(
      `<component :is="dynamicComp" :id="'id-1'"><view>slot</view></component>`,
      '/project/src/pages/index/index.vue',
    )
    expect(withIs.code).toContain('data-is="{{dynamicComp}}"')
    expect(withIs.diagnostics.some(message => message.message.includes('动态组件使用 data-is 属性'))).toBe(true)
  })

  it('renders transition with multi-children passthrough', () => {
    const result = compileVueTemplateToWxml(
      `<transition><view>A</view><view>B</view></transition>`,
      '/project/src/pages/index/index.vue',
    )

    expect(result.code).toContain('<view>A</view>')
    expect(result.code).toContain('<view>B</view>')
    expect(result.diagnostics.some(message => message.message.includes('<transition>'))).toBe(true)
  })
})
