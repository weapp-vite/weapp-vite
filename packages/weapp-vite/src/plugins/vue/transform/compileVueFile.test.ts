import fs from 'node:fs/promises'
import os from 'node:os'
import { runInNewContext } from 'node:vm'
import { WEVU_NOOP_HANDLER } from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import path from 'pathe'
import { describe, expect, it, vi } from 'vitest'
import { compileVueFile, compileVueTemplateToWxml } from 'wevu/compiler'
import { ref, unref } from 'wevu/internal-reactivity'
import { getWxmlDirectivePrefix } from '../../../platform'
import { generate, parse, traverse } from '../../../utils/babel'
import { finalizeTransformEntryCode } from './plugin/shared'

async function createTempProject() {
  return await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-compile-vue-'))
}

const DEFAULT_WXML_DIRECTIVE_PREFIX = getWxmlDirectivePrefix()
const IF_BIND_RE = new RegExp(`${DEFAULT_WXML_DIRECTIVE_PREFIX}:if="\\{\\{__wv_bind_\\d+\\}\\}"`)
const FOR_BIND_RE = new RegExp(`${DEFAULT_WXML_DIRECTIVE_PREFIX}:for="\\{\\{__wv_bind_\\d+\\}\\}"`)

interface EvaluatedInlineEntry {
  fn: (
    context: Record<string, unknown>,
    scope: Record<string, unknown>,
    event: unknown,
  ) => unknown
}

function evaluateInlineEntries(script: string, template: string) {
  const ast = parse(script, { sourceType: 'module', plugins: ['typescript'] })
  const helpers: Record<string, unknown> = {}
  let inlineMap: t.ObjectExpression | undefined
  traverse(ast, {
    ImportDeclaration(path) {
      for (const specifier of path.node.specifiers) {
        if (t.isImportSpecifier(specifier) && t.isIdentifier(specifier.imported, { name: 'unref' })) {
          helpers[specifier.local.name] = unref
        }
      }
    },
    ObjectProperty(path) {
      let key: string | undefined
      if (t.isIdentifier(path.node.key)) {
        key = path.node.key.name
      }
      else if (t.isStringLiteral(path.node.key)) {
        key = path.node.key.value
      }
      if (key === '__weapp_vite_inline_map' && t.isObjectExpression(path.node.value)) {
        inlineMap = path.node.value
        path.stop()
      }
    },
  })
  if (!inlineMap) {
    throw new Error('未找到 Vue 内联表达式映射。')
  }

  const code = generate(inlineMap, { compact: true }).code
  const entries = runInNewContext(`(${code})`, helpers) as Record<string, EvaluatedInlineEntry>
  const ids = [...template.matchAll(/\bdata-wi-[\w-]+="([^"]+)"/g)].map(match => match[1]!)
  return ids.map((id) => {
    const entry = entries[id]
    if (!entry) {
      throw new Error(`未找到 Vue 内联表达式 ${id}。`)
    }
    return entry
  })
}

it.each([false, true])('registers the template catch handler in the scriptless entry fallback (page: %s)', (isPage) => {
  const filename = isPage ? '/project/src/pages/guard/index.vue' : '/project/src/components/guard/index.vue'
  const { code: template } = compileVueTemplateToWxml('<view @click.stop>Guard</view>', filename)
  expect(template).toContain(`catchtap="${WEVU_NOOP_HANDLER}"`)

  const { code } = finalizeTransformEntryCode({ result: { template }, filename, isPage, isApp: false, isDev: false })
  const register = vi.fn<(definition: Record<string, any>) => void>()
  runInNewContext(code, { [isPage ? 'Page' : 'Component']: register })
  const definition = register.mock.calls[0]?.[0]
  const handler = (isPage ? definition : definition?.methods)?.[WEVU_NOOP_HANDLER]
  expect(handler).toBeTypeOf('function')
  expect(handler()).toBeUndefined()
})

describe('compileVueFile - auto import tags', () => {
  it('collects PascalCase tags for autoImportTags', async () => {
    const result = await compileVueFile(
      `
<template>
  <TButton />
</template>
<script setup lang="ts">
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
      {
        autoImportTags: {
          enabled: true,
          resolveUsingComponent: async (tag) => {
            if (tag === 'TButton') {
              return { name: tag, from: 'tdesign-miniprogram/button/button' }
            }
            return undefined
          },
        },
      },
    )

    expect(result.config).toBeTruthy()
    expect(JSON.parse(result.config!)).toEqual({
      usingComponents: {
        't-button': 'tdesign-miniprogram/button/button',
      },
    })
  })

  it('injects slot metadata for kebab-case vue components resolved from script imports', async () => {
    const result = await compileVueFile(
      `
<template>
  <my-card>
    <template #header>
      <view>Header</view>
    </template>
  </my-card>
</template>
<script setup lang="ts">
import MyCard from './my-card.vue'
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
      {
        autoUsingComponents: {
          enabled: true,
          resolveUsingComponentPath: async () => ({
            from: '/components/my-card',
            resolvedId: '/project/src/components/my-card.vue',
          }),
        },
      },
    )

    expect(result.template).toContain('vue-slots="{{ {header:true} }}"')
  })

  it('injects slot metadata for kebab-case direct .vue imports without resolver', async () => {
    const result = await compileVueFile(
      `
<template>
  <my-card>
    <template #header>
      <view>Header</view>
    </template>
  </my-card>
</template>
<script setup lang="ts">
import MyCard from './my-card.vue'
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
    )

    expect(result.template).toContain('vue-slots="{{ {header:true} }}"')
  })

  it('does not inject slot metadata for kebab-case native auto-import components', async () => {
    const result = await compileVueFile(
      `
<template>
  <t-cell-group>
    <template #header>
      <view>Header</view>
    </template>
  </t-cell-group>
</template>
<script setup lang="ts">
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
      {
        autoImportTags: {
          enabled: true,
          resolveUsingComponent: async (tag) => {
            if (tag === 't-cell-group') {
              return { name: tag, from: 'tdesign-miniprogram/cell-group/cell-group' }
            }
            return undefined
          },
        },
      },
    )

    expect(result.template).toContain('<t-cell-group>')
    expect(result.template).not.toContain('vue-slots=')
  })

  it('injects slot metadata for resolver-imported vue sfc components', async () => {
    const result = await compileVueFile(
      `
<template>
  <resolver-card>
    <template #header>
      <view>Header</view>
    </template>
  </resolver-card>
</template>
<script setup lang="ts">
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
      {
        autoImportTags: {
          enabled: true,
          resolveUsingComponent: async (tag) => {
            if (tag === 'resolver-card') {
              return { name: tag, from: '/components/resolver-card/index.vue' }
            }
            return undefined
          },
        },
      },
    )

    expect(result.template).toContain('vue-slots="{{ {header:true} }}"')
  })

  it('matches fallback wrapper rules by auto-imported component defineOptions name', async () => {
    const projectDir = await createTempProject()
    const childFile = path.join(projectDir, 'resolver-card.vue')
    await fs.writeFile(
      childFile,
      `
<script setup lang="ts">
defineOptions({
  name: 'HelloWorld',
})
</script>
<template><slot name="header" /></template>
      `.trim(),
      'utf8',
    )

    const result = await compileVueFile(
      `
<template>
  <resolver-card>
    <template #header>
      <slot />
    </template>
  </resolver-card>
</template>
<script setup lang="ts">
</script>
      `.trim(),
      path.join(projectDir, 'index.vue'),
      {
        autoImportTags: {
          enabled: true,
          resolveUsingComponent: async (tag) => {
            if (tag === 'resolver-card') {
              return {
                name: tag,
                from: '/components/resolver-card',
                resolvedId: childFile,
                sourceType: 'wevu-sfc',
              }
            }
            return undefined
          },
        },
        template: {
          slotFallbackWrapper: {
            tag: 'view',
            rules: [
              { componentName: 'HelloWorld', slot: 'header', tag: 'cover-view' },
            ],
          },
        },
      },
    )

    expect(result.template).toMatch(/<cover-view slot="header"><slot\b[^>]*\/><\/cover-view>/)
  })

  it('injects inline expression map for template handlers', async () => {
    const result = await compileVueFile(
      `
<template>
  <view @tap="handle('ok')">Tap</view>
</template>
<script setup lang="ts">
const handle = (value: string) => value
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
    )

    expect(result.template).toContain('bindtap="__weapp_vite_inline"')
    const handle = vi.fn((value: string) => value)
    const entries = evaluateInlineEntries(result.script, result.template)
    expect(entries).toHaveLength(1)
    expect(entries[0]!.fn({ handle }, {}, { type: 'tap' })).toBe('ok')
    expect(handle).toHaveBeenCalledWith('ok')
  })

  it('bridges script setup simple template handlers through inline map', async () => {
    const result = await compileVueFile(
      `
<template>
  <view class="urgent-row-toggle" @tap="toggleUrgent">Tap</view>
</template>
<script setup lang="ts">
function toggleUrgent(event: unknown) {
  return event
}
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
    )

    expect(result.template).toContain('data-wi-tap="i0"')
    expect(result.template).toContain('bindtap="__weapp_vite_inline"')
    expect(result.script).toContain('__weapp_vite_inline_map')
    const event = { type: 'tap' }
    const toggleUrgent = vi.fn((receivedEvent: unknown) => receivedEvent)
    const entries = evaluateInlineEntries(result.script, result.template)
    expect(entries).toHaveLength(1)
    expect(entries[0]!.fn({ toggleUrgent }, {}, event)).toBe(event)
    expect(toggleUrgent).toHaveBeenCalledWith(event)
  })

  it('rewrites inline event assignments to script setup ref values', async () => {
    const result = await compileVueFile(
      `
<template>
  <view @tap="count += 1" />
  <view @longpress="count.value += 1" />
  <view @touchstart="count++" />
  <view @touchmove="count = count + 1" />
  <view @touchend="++count" />
  <view @touchcancel="count > 1 ? count = count - 1 : count = count + 1" />
  <view @animationend="handle(count, { count })" />
</template>
<script setup lang="ts">
import { ref } from 'wevu'

const count = ref(0)
function handle(value: number, state: { count: number }) {
  return value + state.count
}
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
    )

    expect(result.template).toContain('bindtap="__weapp_vite_inline"')
    expect(result.template).toContain('bindlongpress="__weapp_vite_inline"')
    expect(result.template).toContain('bindtouchstart="__weapp_vite_inline"')
    const count = ref(0)
    const handle = vi.fn((value: number, state: { count: number }) => value + state.count)
    const entries = evaluateInlineEntries(result.script, result.template)
    expect(entries).toHaveLength(7)

    const context = { count, handle }
    for (const [index, expected] of [1, 2, 3, 4, 5, 4].entries()) {
      entries[index]!.fn(context, {}, { type: 'event' })
      expect(count.value).toBe(expected)
    }
    expect(entries[6]!.fn(context, {}, { type: 'animationend' })).toBe(8)
    expect(handle).toHaveBeenCalledWith(4, { count: 4 })
    expect(count.value).toBe(4)
  })

  it('does not rewrite non-top-level or non-ref inline event targets as ref values', async () => {
    const result = await compileVueFile(
      `
<template>
  <view @tap="plain = plain + 1" />
  <view @longpress="nested.count = nested.count + 1" />
</template>
<script setup lang="ts">
import { ref } from 'wevu'

let plain = 0
const nested = {
  count: ref(0),
}
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
    )

    const context = {
      plain: 0,
      nested: { count: 0 },
    }
    const entries = evaluateInlineEntries(result.script, result.template)
    expect(entries).toHaveLength(2)

    expect(entries[0]!.fn(context, {}, { type: 'tap' })).toBe(1)
    expect(context.plain).toBe(1)
    expect(entries[1]!.fn(context, {}, { type: 'longpress' })).toBe(1)
    expect(context.nested.count).toBe(1)
  })

  it('applies htmlTagToWxml mapping in final compiled vue template output', async () => {
    const result = await compileVueFile(
      `
<template>
  <div class="card">
    <span>{{ title }}</span>
    <img :src="cover" />
    <a url="/pages/detail/index">详情</a>
  </div>
</template>
<script setup lang="ts">
const title = 'demo'
const cover = '/cover.png'
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
      {
        template: {
          htmlTagToWxml: true,
        },
      },
    )

    expect(result.template).toContain('<view class="div card">')
    expect(result.template).toContain('<text class="span">{{title}}</text>')
    expect(result.template).toContain('<image class="img" src="{{cover}}" />')
    expect(result.template).toContain('<navigator class="a" url="/pages/detail/index">详情</navigator>')
    expect(result.template).not.toContain('<div')
    expect(result.template).not.toContain('<span')
    expect(result.template).not.toContain('<img')
  })

  it('allows disabling htmlTagToWxml in compileVueFile options', async () => {
    const result = await compileVueFile(
      `
<template>
  <div><span>hello</span></div>
</template>
<script setup lang="ts">
</script>
      `.trim(),
      '/project/src/pages/index/index.vue',
      {
        template: {
          htmlTagToWxml: false,
        },
      },
    )

    expect(result.template).toContain('<div><span>hello</span></div>')
    expect(result.template).not.toContain('<view><text>hello</text></view>')
  })

  it('adds mapped tag classes by default and allows disabling them in compileVueFile options', async () => {
    const source = `
<template>
  <h3 class="title" :class="titleClass">标题</h3>
  <br />
</template>
<script setup lang="ts">
const titleClass = 'hero'
</script>
    `.trim()

    const enabled = await compileVueFile(
      source,
      '/project/src/pages/index/index.vue',
      {
        template: {
          htmlTagToWxml: true,
        },
      },
    )
    const disabled = await compileVueFile(
      source,
      '/project/src/pages/index/index.vue',
      {
        template: {
          htmlTagToWxml: true,
          htmlTagToWxmlTagClass: false,
        },
      },
    )

    expect(enabled.template).toContain('<view class="{{__wv_cls_0}}">标题</view>')
    expect(enabled.template).toContain('<view class="br" />')
    expect(enabled.script).toContain('__wv_cls_0')
    expect(enabled.script).toContain('h3 title')
    expect(enabled.script).toContain('titleClass')
    expect(disabled.template).toContain('<view class="{{__wv_cls_0}}">标题</view>')
    expect(disabled.template).not.toContain('class="br"')
    expect(disabled.script).toContain('__wv_cls_0')
    expect(disabled.script).toContain('"title"')
    expect(disabled.script).toContain('titleClass')
    expect(disabled.script).not.toContain('h3 title')
  })

  it('merges inline map with defineOptions methods for component simple handlers', async () => {
    const result = await compileVueFile(
      `
<template>
  <t-tab-bar @change="onChange" />
</template>
<script setup lang="ts">
defineOptions({
  methods: {
    onChange(event) {
      return event
    },
  },
})
</script>
      `.trim(),
      '/project/src/components/tab-bar.vue',
    )

    expect(result.template).toContain('bindchange="__weapp_vite_inline"')
    expect(result.script).toContain('__weapp_vite_inline_map')
    expect(result.script).toContain('onChange(event)')
    expect(result.script).toContain('methods: Object.assign({},')
    expect(result.script).toContain('?.methods || {}')
  })

  it('keeps imported behavior identifier in defineOptions when behavior module uses native Behavior()', async () => {
    const projectDir = await createTempProject()
    const behaviorFile = path.join(projectDir, 'behavior.ts')
    const filename = path.join(projectDir, 'behavior-consumer.vue')
    const source = `
<script setup lang="ts">
import FooBehavior from './behavior'

defineOptions({
  behaviors: [FooBehavior],
})
</script>
<template><view /></template>
      `.trim()

    await fs.writeFile(
      behaviorFile,
      `export default Behavior({ methods: { ping() { return 'ok' } } })\n`,
      'utf8',
    )

    const result = await compileVueFile(source, filename)

    expect(result.script).toContain('import FooBehavior from')
    expect(result.script).toContain('behaviors: [FooBehavior]')
    expect(result.script).toContain('createWevuComponent')
  })

  it('supports defineAppJson using imports declared in normal script', async () => {
    const projectDir = await createTempProject()
    const routesFile = path.join(projectDir, 'routes.ts')
    const filename = path.join(projectDir, 'app.vue')
    const source = `
<script lang="ts">
import routes from './routes'
</script>
<script setup lang="ts">
defineAppJson({
  pages: routes.pages,
  subPackages: routes.subPackages,
})
</script>
      `.trim()

    await fs.writeFile(
      routesFile,
      `export default { pages: ['pages/index/index'], subPackages: [{ root: 'pkg', pages: ['foo/index'] }] }\n`,
      'utf8',
    )

    const result = await compileVueFile(source, filename)

    expect(result.config).toBeTruthy()
    expect(JSON.parse(result.config!)).toEqual({
      pages: ['pages/index/index'],
      subPackages: [{ root: 'pkg', pages: ['foo/index'] }],
    })
  })

  it('compiles app.vue template while keeping app config and runtime code', async () => {
    const result = await compileVueFile(
      `
<script setup lang="ts">
defineAppJson({
  pages: ['pages/index/index'],
  window: {
    navigationBarTitleText: 'weapp-vite',
  },
})
</script>
<template>
  <view class="app-shell">
    <slot />
  </view>
</template>
<style>
.app-shell {
  min-height: 100vh;
}
</style>
      `.trim(),
      '/project/src/app.vue',
      {
        isApp: true,
        json: { kind: 'app' },
      },
    )

    expect(result.config).toBeTruthy()
    expect(JSON.parse(result.config!)).toEqual({
      pages: ['pages/index/index'],
      window: {
        navigationBarTitleText: 'weapp-vite',
      },
    })
    expect(result.template).toContain('class="app-shell"')
    expect(result.template).not.toContain('scoped-slots-default')
    expect(result.scopedSlotComponents).toBeUndefined()
    expect(result.componentGenerics).toBeUndefined()
    expect(result.style).toContain('.app-shell')
    expect(result.script).toContain('createApp')
    expect(result.script).not.toContain('createWevuComponent')
  })

  it('injects defineAppSetup runtime import for app.vue bare macro usage', async () => {
    const result = await compileVueFile(
      `
<script setup lang="ts">
defineAppSetup((app) => {
  app.provide('token', 1)
})
</script>
      `.trim(),
      '/project/src/app.vue',
    )

    expect(result.script).toContain('defineAppSetup')
    expect(result.script).toContain('from "virtual:weapp-vite/runtime";')
    expect(result.script).toContain(`app.provide('token', 1)`)
  })

  it('keeps kebab-case component events on colon-prefixed bindings', async () => {
    const result = await compileVueFile(
      `
<template>
  <CompatAltPanel @overlay-click="onOverlayClick" />
</template>
<script setup lang="ts">
function onOverlayClick(event: unknown) {
  return event
}
</script>
      `.trim(),
      '/project/src/components/panel.vue',
    )

    expect(result.template).toContain('bind:overlay-click="__weapp_vite_inline"')
    expect(result.template).toContain('data-wd-overlay-click="1"')
    expect(result.template).toContain('data-wi-overlay-click="i0"')
    expect(result.template).not.toContain('bindoverlay-click=')
  })

  it('keeps underscore component events on non-colon bindings', async () => {
    const result = await compileVueFile(
      `
<template>
  <CompatAltPanel @overlay_click="onOverlayClick" />
</template>
<script setup lang="ts">
function onOverlayClick(event: unknown) {
  return event
}
</script>
      `.trim(),
      '/project/src/components/panel.vue',
    )

    expect(result.template).toContain('bindoverlay_click="__weapp_vite_inline"')
    expect(result.template).toContain('data-wd-overlay-click="1"')
    expect(result.template).toContain('data-wi-overlay-click="i0"')
    expect(result.template).not.toContain('bind:overlay_click=')
  })

  it('compiles script setup interpolation call expression via runtime binding', async () => {
    const result = await compileVueFile(
      `
<template>
  <text>{{ sayHello() }}</text>
  <text>World</text>
</template>
<script setup lang="ts">
const sayHello = () => 'Hello'
</script>
      `.trim(),
      '/project/src/pages/issue-297/index.vue',
    )

    expect(result.template).toContain('{{__wv_bind_0}}')
    expect(result.template).not.toContain('sayHello()')
    expect(result.script).toContain('__wv_bind_0')
    expect(result.script).toContain('__wevuUnref(__wevuResolvePropValue(this, "sayHello", this.sayHello))')
    expect(result.script).toContain('__wevuResolvePropValue(this, "sayHello", this.sayHello)')
    expect(result.script).toContain('console.error')
    expect(result.script).toContain('[wevu]')
    expect(result.script).toContain('__wv_bind_0 = sayHello()')
  })

  it('compiles optional chaining in template interpolation and directives', async () => {
    const result = await compileVueFile(
      `
<template>
  <view :title="routeMeta?.title || '首页'">
    {{ routeMeta?.group || '模块' }}
  </view>
  <view v-if="scene?.kpis">{{ scene?.summary }}</view>
</template>
<script setup lang="ts">
const routeMeta = { title: 'Retail', group: 'demo' }
const scene = { summary: 'ok', kpis: [] as string[] }
</script>
      `.trim(),
      '/project/src/pages/optional-chain/index.vue',
    )

    const normalizedTemplate = result.template.replace(/\s/g, '')
    expect(normalizedTemplate).not.toContain('?.')
    expect(normalizedTemplate).toContain('routeMeta==null?undefined:routeMeta.title')
    expect(normalizedTemplate).toContain('routeMeta==null?undefined:routeMeta.group')
    expect(normalizedTemplate).toContain('scene==null?undefined:scene.kpis')
    expect(normalizedTemplate).toContain('scene==null?undefined:scene.summary')
  })

  it('compiles complex multi-arg call expressions for bind/if/for/interpolation', async () => {
    const result = await compileVueFile(
      `
<template>
  <view :data-title="sayHello(1, 'root', dasd)" />
  <view v-if="shouldRenderList()">
    <view v-for="item in getRows()" :key="item.id">
      <text>{{ sayHello(1, item.label, dasd) }}</text>
    </view>
  </view>
</template>
<script setup lang="ts">
const dasd = 'dasd'
const sayHello = (prefix: number, item: string, tail: string) => \`Hello-\${prefix}-\${item}-\${tail}\`
const shouldRenderList = () => true
const getRows = () => [{ id: 'a', label: 'Alpha' }]
</script>
      `.trim(),
      '/project/src/pages/issue-297-complex/index.vue',
    )

    expect(result.template).toMatch(/data-title="\{\{__wv_bind_\d+\}\}"/)
    expect(result.template).toMatch(IF_BIND_RE)
    expect(result.template).toMatch(FOR_BIND_RE)
    expect(result.template).toMatch(/\{\{__wv_bind_\d+\[[^\]]+\]\}\}/)
    expect(result.template).not.toContain('sayHello(1, item.label, dasd)')
    expect(result.script).toContain('__wevuResolvePropValue(this, "sayHello", this.sayHello)')
    expect(result.script).toContain('__wevuResolvePropValue(this, "dasd", this.dasd)')
    expect(result.script).toContain('__wv_bind_')
  })

  it('keeps import.meta.env expressions in vue template output for downstream wxml replacement', async () => {
    const source = [
      '<template>',
      '  <image :src="import.meta.env.VITE_CDN + \'/logo.png\'" />',
      '  <view>{{ import.meta.env.VITE_NAME }}</view>',
      '</template>',
      '<script setup lang="ts">',
      '</script>',
    ].join('\n')

    const result = await compileVueFile(
      source,
      '/project/src/pages/import-meta-env/index.vue',
    )

    expect(result.template).toContain('src="{{import.meta.env.VITE_CDN + \'/logo.png\'}}"')
    expect(result.template).toContain('{{import.meta.env.VITE_NAME}}')
  })

  it('keeps import.meta.env expressions when vue template attribute uses single quotes', async () => {
    const source = [
      '<template>',
      '  <image src=\'{{import.meta.env.VITE_CDN}}/logo.png\' />',
      '</template>',
      '<script setup lang="ts">',
      '</script>',
    ].join('\n')

    const result = await compileVueFile(
      source,
      '/project/src/pages/import-meta-env-single-quote/index.vue',
    )

    expect(result.template).toContain('src="{{import.meta.env.VITE_CDN}}/logo.png"')
  })

  it('keeps runtime binding for call interpolation with sibling text and component nodes', async () => {
    const result = await compileVueFile(
      `
<template>
  <view>
    {{ getCase() }}
11
    <InfoBanner title="demo" />
  </view>
</template>
<script setup lang="ts">
const getCase = () => '123'
</script>
      `.trim(),
      '/project/src/pages/template-index/index.vue',
    )

    expect(result.template).toContain('{{__wv_bind_0}}')
    expect(result.template).not.toContain('getCase()')
    expect(result.script).toContain('__wv_bind_0')
    expect(result.script).toContain('__wevuUnref(__wevuResolvePropValue(this, "getCase", this.getCase))')
    expect(result.script).toContain('__wevuResolvePropValue(this, "getCase", this.getCase)')
  })

  it('does not inject invalid page share config keys from wevu share hooks', async () => {
    const result = await compileVueFile(
      `
<script setup lang="ts">
import { onShareAppMessage, onShareTimeline } from 'wevu'

definePageJson({
  navigationBarTitleText: 'issue-294',
})

onShareAppMessage(() => ({ title: 'share' }))
onShareTimeline(() => ({ title: 'timeline' }))
</script>
      `.trim(),
      '/project/src/pages/issue-294/index.vue',
      {
        isPage: true,
      },
    )

    expect(result.config).toBeTruthy()
    const parsed = JSON.parse(result.config!)
    expect(parsed.navigationBarTitleText).toBe('issue-294')
    expect(parsed.enableShareAppMessage).toBeUndefined()
    expect(parsed.enableShareTimeline).toBeUndefined()

    expect(result.script).toContain('enableOnShareAppMessage: true')
    expect(result.script).toContain('enableOnShareTimeline: true')
    expect(result.script).not.toMatch(/onShareAppMessage\s*\(\)\s*\{\s*return\s*\{\s*\}/)
    expect(result.script).not.toMatch(/onShareTimeline\s*\(\)\s*\{\s*return\s*\{\s*\}/)
  })

  it('marks page options as page even when only onLoad is used', async () => {
    const result = await compileVueFile(
      `
<script setup lang="ts">
import { onLoad, ref } from 'wevu'

definePageJson({
  navigationBarTitleText: 'issue-309',
})

const loadCount = ref(0)
onLoad(() => {
  loadCount.value += 1
})
</script>
      `.trim(),
      '/project/src/pages/issue-309/index.vue',
      {
        isPage: true,
      },
    )

    expect(result.script).toContain('__wevu_isPage: true')
    expect(result.script).toContain('onLoad')
    expect(result.script).not.toContain('enableOnPullDownRefresh')
  })

  it('marks page options as page even when no page lifecycle hook is declared', async () => {
    const result = await compileVueFile(
      `
<script setup lang="ts">
import { ref } from 'wevu'

definePageJson({
  navigationBarTitleText: 'issue-309-no-hook',
})

const count = ref(0)
const increase = () => {
  count.value += 1
}
</script>
      `.trim(),
      '/project/src/pages/issue-309-no-hook/index.vue',
      {
        isPage: true,
      },
    )

    expect(result.script).toContain('__wevu_isPage: true')
    expect(result.script).toContain('increase')
    expect(result.script).not.toContain('onPullDownRefresh')
  })

  it('does not duplicate __wevu_isPage when user already defines it in options', async () => {
    const result = await compileVueFile(
      `
<script setup lang="ts">
defineOptions({
  __wevu_isPage: true,
})

definePageJson({
  navigationBarTitleText: 'issue-309-duplicate-guard',
})
</script>
      `.trim(),
      '/project/src/pages/issue-309-duplicate-guard/index.vue',
      {
        isPage: true,
      },
    )

    const markerMatches = result.script.match(/__wevu_isPage\s*:\s*(?:true|!0)/g) ?? []
    expect(markerMatches).toHaveLength(1)
  })
})
