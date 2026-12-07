import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { normalizeClass, normalizeStyle, resolvePropValue } from 'wevu'
import { compileVueTemplateToWxml, getClassStyleWxsSource } from 'wevu/compiler'
import { compileVueFile, transformScript } from '../../src/plugins/vue/transform'

function extractComputedEntryFunction(code: string, name: string): string {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const keyPattern = new RegExp(`(?:['\"]${escapedName}['\"]|${escapedName})\\s*:\\s*function\\s*\\(`)
  const matched = keyPattern.exec(code)
  const index = matched?.index ?? -1
  if (index < 0) {
    throw new Error(`computed entry not found: ${name}`)
  }
  const fnStartMatch = /function\s*\(/.exec(code.slice(index))
  const fnStart = fnStartMatch ? index + fnStartMatch.index : -1
  if (fnStart < 0) {
    throw new Error(`computed function start not found: ${name}`)
  }
  const bodyStart = code.indexOf('{', fnStart)
  if (bodyStart < 0) {
    throw new Error(`computed function body start not found: ${name}`)
  }
  let depth = 0
  let inSingleQuote = false
  let inDoubleQuote = false
  let inTemplateQuote = false
  let escaping = false
  let end = -1
  for (let i = bodyStart; i < code.length; i += 1) {
    const ch = code[i]
    if (escaping) {
      escaping = false
      continue
    }
    if (ch === '\\') {
      escaping = true
      continue
    }
    if (!inDoubleQuote && !inTemplateQuote && ch === '\'') {
      inSingleQuote = !inSingleQuote
      continue
    }
    if (!inSingleQuote && !inTemplateQuote && ch === '"') {
      inDoubleQuote = !inDoubleQuote
      continue
    }
    if (!inSingleQuote && !inDoubleQuote && ch === '`') {
      inTemplateQuote = !inTemplateQuote
      continue
    }
    if (inSingleQuote || inDoubleQuote || inTemplateQuote) {
      continue
    }
    if (ch === '{') {
      depth += 1
    }
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  if (end < 0) {
    throw new Error(`computed function body end not found: ${name}`)
  }
  return code.slice(fnStart, end + 1)
}

function createTestUnref() {
  return (value: any) => {
    if (value && typeof value === 'object' && 'value' in value) {
      return value.value
    }
    return value
  }
}

function createTestNormalizeClass(unref: (value: any) => any) {
  const normalizeClass = (value: any): string => {
    const unwrapped = unref(value)
    if (!unwrapped) {
      return ''
    }
    if (typeof unwrapped === 'string') {
      return unwrapped
    }
    if (Array.isArray(unwrapped)) {
      return unwrapped.map(item => normalizeClass(item)).filter(Boolean).join(' ')
    }
    if (typeof unwrapped === 'object') {
      return Object.keys(unwrapped).filter(key => Boolean(unref((unwrapped as any)[key]))).join(' ')
    }
    return ''
  }
  return normalizeClass
}

describe('class/style runtime', () => {
  it('emits WXS helper when runtime is wxs', () => {
    const result = compileVueTemplateToWxml(
      `<view class="card" :class="['on', { active: true }]" :style="[{ 'font-size': '12px' }]" v-show="visible" />`,
      'test.vue',
      {
        classStyleRuntime: 'wxs',
        wxsExtension: 'wxs',
      },
    )

    expect(result.code).toContain('<wxs module="__weapp_vite" src="./__weapp_vite_class_style.wxs"/>')
    expect(result.code).toContain('class="{{__weapp_vite.cls(')
    expect(result.code).toContain('style="{{__weapp_vite.style(')
    expect(result.code).toContain('display: none')
  })

  it('emits JS bindings when runtime is js', () => {
    const result = compileVueTemplateToWxml(
      `<view class="card" :class="[active ? 'on' : '', extra]" :style="[styleObj]" v-show="visible" />`,
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    expect(result.code).toContain('class="{{__wv_cls_0}}"')
    expect(result.code).toContain('style="{{__wv_style_0}}"')
    expect(result.code).not.toContain('<wxs module="__weapp_vite"')
    expect(result.classStyleRuntime).toBe('js')
    expect(result.classStyleBindings?.length).toBe(2)
    expect(result.classStyleBindings?.every(binding => Boolean(binding.expAst))).toBe(true)
  })

  it('injects v-for index access for JS runtime bindings', () => {
    const result = compileVueTemplateToWxml(
      '<view v-for="item in items" :class="itemClass" />',
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    expect(result.code).toContain('wx:for-index="__wv_index_0"')
    expect(result.code).toContain('class="{{__wv_cls_0[__wv_index_0]}}"')
  })

  it('generates wxs helper with cjs export and wxs-compatible syntax', () => {
    const source = getClassStyleWxsSource()

    expect(source).not.toContain('hyphenateRE')
    expect(source).not.toContain('/\\B([A-Z])/g')
    expect(source).not.toContain('for (var key in')
    expect(source).not.toContain('for (var k in')
    expect(source).not.toContain('Object.')
    expect(source).not.toContain('Object.prototype')
    expect(source).not.toContain('getObjectKeys')
    expect(source).not.toContain('getOwnPropertyNames')
    expect(source).toContain('typeof Array !== \'undefined\'')
    expect(source).toContain('Array.isArray')
    expect(source).toContain('module.exports = {')
    expect(source).not.toContain('export default {')
  })

  it('generates sjs helper with export default and sjs-safe syntax', () => {
    const source = getClassStyleWxsSource({ extension: 'sjs' })

    expect(source).not.toContain('module.exports = {')
    expect(source).toContain('export default {')
    expect(source).not.toContain('typeof Array')
    expect(source).not.toContain('Array.isArray')
    expect(source).not.toContain('String.fromCharCode')
    expect(source).toContain('toString.call(value) === \'[object Array]\'')
  })

  it('rewrites class object literals for WXS runtime', () => {
    const result = compileVueTemplateToWxml(
      `<view :class="{ 'demo-active': state.active }" />`,
      'test.vue',
      {
        classStyleRuntime: 'wxs',
        wxsExtension: 'wxs',
      },
    )

    expect(result.code).toContain('class="{{__weapp_vite.cls(')
    expect(result.code).toContain('state.active?\'demo-active\':\'\'')
    expect(result.code).not.toContain('__weapp_vite.cls({')
  })

  it('supports string and array values without runtime object enumeration', () => {
    const source = getClassStyleWxsSource()
    const sandbox: Record<string, any> = {
      module: { exports: {} },
      exports: {},
    }

    vm.runInNewContext(source, sandbox)

    const runtime = sandbox.module.exports as {
      cls: (value: unknown) => string
      style: (value: unknown) => string
    }

    expect(runtime.cls([
      'base',
      ['nested', 'ready'],
    ])).toBe('base nested ready')

    expect(runtime.style([
      'color:#111111',
      ['font-size:28rpx', 'line-height:1.6'],
    ])).toBe('color:#111111;font-size:28rpx;line-height:1.6')

    expect(runtime.cls({ active: true })).toBe('')
    expect(runtime.style({ color: 'red' })).toBe('')
  })

  it('falls back to JS when WXS class/style values can produce runtime objects', () => {
    const classResult = compileVueTemplateToWxml(
      `<view :class="[1 ? { active: true } : 'x']" />`,
      'test.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    const styleResult = compileVueTemplateToWxml(
      `<view :style="[1 ? { color: 'red' } : '']" />`,
      'test.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    const nestedStyleResult = compileVueTemplateToWxml(
      `<view :style="{ color: [{ nested: true }] }" />`,
      'test.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )

    expect(classResult.code).toContain('class="{{__wv_cls_0}}"')
    expect(styleResult.code).toContain('style="{{__wv_style_0}}"')
    expect(nestedStyleResult.code).toContain('style="{{__wv_style_0}}"')
    expect(classResult.code).not.toContain('<wxs module="__weapp_vite"')
    expect(styleResult.code).not.toContain('<wxs module="__weapp_vite"')
    expect(nestedStyleResult.code).not.toContain('<wxs module="__weapp_vite"')
    expect(classResult.code).not.toContain('__weapp_vite.cls((1?{active:true}:\'x\'))')
    expect(styleResult.code).not.toContain('__weapp_vite.style((1?{color:\'red\'}:\'\'))')
  })

  it('falls back to JS for calls in object values and computed keys', () => {
    const classResult = compileVueTemplateToWxml(
      `<view :class="{ active: getActive(), [getKey()]: true }" />`,
      'test.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    const styleResult = compileVueTemplateToWxml(
      `<view :style="{ color: getColor() }" />`,
      'test.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )

    expect(classResult.code).toContain('class="{{__wv_cls_0}}"')
    expect(styleResult.code).toContain('style="{{__wv_style_0}}"')
    expect(classResult.code).not.toContain('<wxs module="__weapp_vite"')
    expect(styleResult.code).not.toContain('<wxs module="__weapp_vite"')
  })

  it.each([
    ['class', '{ active: getState().flags.active }', { getState: () => ({ flags: { active: true } }) }, 'active'],
    ['class', '{ [keys[getKey()]]: true }', { keys: { current: 'selected' }, getKey: () => 'current' }, 'selected'],
    ['class', '{ active: getState()?.active }', { getState: () => ({ active: true }) }, 'active'],
    ['style', '{ color: palette[getColor()] }', { palette: { accent: 'red' }, getColor: () => 'accent' }, 'color:red'],
    ['style', '{ color: palette?.[getColor?.()] }', { palette: { accent: 'blue' }, getColor: () => 'accent' }, 'color:blue'],
  ])('evaluates %s object binding %s with nested calls in JS', (type, expression, state, expected) => {
    const template = compileVueTemplateToWxml(
      `<view :${type}="${expression}" />`,
      'test.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    const binding = template.classStyleBindings?.[0]
    expect(binding?.type).toBe(type)
    expect(template.code).toContain(`${type}="{{${binding!.name}}}"`)
    expect(template.code).not.toContain('<wxs ')

    const script = transformScript('export default {}', {
      classStyleRuntime: 'wxs',
      classStyleBindings: template.classStyleBindings,
    })
    const source = extractComputedEntryFunction(script.code, binding!.name)
    const evaluate = vm.runInNewContext(`(${source})`, {
      __wevuNormalizeClass: normalizeClass,
      __wevuNormalizeStyle: normalizeStyle,
      __wevuResolvePropValue: resolvePropValue,
      __wevuUnref: createTestUnref(),
    })
    expect(evaluate.call(state)).toBe(expected)
  })

  it('renders normalized style keys from WXS object bindings', () => {
    const result = compileVueTemplateToWxml(
      `<view :style="{
        fontSize: sizes.current,
        [theme.property]: ['start', null, 'flex-start'],
        'line-height': 1.6,
        '--accentColor': 'red',
        '-WebkitLineClamp': 2,
      }" />`,
      'test.vue',
      { classStyleRuntime: 'wxs', wxsExtension: 'wxs' },
    )
    const expression = result.code.match(/style="\{\{(__weapp_vite\.style\(.*\))\}\}"/)?.[1]
    expect(expression).toBeDefined()

    const module = { exports: {} }
    vm.runInNewContext(getClassStyleWxsSource(), { module, String: undefined })

    const style = vm.runInNewContext(expression!, {
      __weapp_vite: module.exports,
      sizes: { current: '12px' },
      theme: { property: 'alignItems' },
    })
    expect(style).toBe('font-size:12px;align-items:start;align-items:flex-start;line-height:1.6;--accentColor:red;-webkit-line-clamp:2')
  })

  it('evaluates v-for class updates with state, props, and instance list precedence in wxs mode', () => {
    const templateResult = compileVueTemplateToWxml(
      `<view v-for="tab in groupTabs" class="group-tab" :class="tab.key === activeGroup ? 'group-tab-active' : ''" />`,
      'test.vue',
      {
        classStyleRuntime: 'wxs',
        wxsExtension: 'wxs',
      },
    )

    const scriptResult = transformScript('export default {}', {
      classStyleRuntime: 'wxs',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    const binding = templateResult.classStyleBindings!.find(binding => binding.type === 'class')!
    const fnCode = extractComputedEntryFunction(scriptResult.code, binding.name)
    const unref = createTestUnref()
    const fn = vm.runInNewContext(`(${fnCode})`, {
      __wevuNormalizeClass: createTestNormalizeClass(unref),
      __wevuResolvePropValue: resolvePropValue,
      __wevuUnref: unref,
    }) as (this: typeof ctx) => string[]

    const groupTabs = { value: [{ key: 'first' }, { key: 'second' }] }
    const ctx = {
      $state: { groupTabs } as { groupTabs?: typeof groupTabs },
      __wevuProps: {
        groupTabs: { value: [{ key: 'second' }, { key: 'props-only' }, { key: 'first' }] },
      } as { groupTabs?: typeof groupTabs },
      groupTabs,
      activeGroup: { value: 'first' },
    }

    expect(fn.call(ctx)).toEqual(['group-tab group-tab-active', 'group-tab'])

    ctx.activeGroup.value = 'second'
    expect(fn.call(ctx)).toEqual(['group-tab', 'group-tab group-tab-active'])

    groupTabs.value = [{ key: 'second' }, { key: 'first' }]
    expect(fn.call(ctx)).toEqual(['group-tab group-tab-active', 'group-tab'])

    delete ctx.$state.groupTabs
    expect(fn.call(ctx)).toEqual(['group-tab group-tab-active', 'group-tab', 'group-tab'])

    ctx.__wevuProps.groupTabs = undefined
    expect(fn.call(ctx)).toEqual([])

    delete ctx.__wevuProps.groupTabs
    expect(fn.call(ctx)).toEqual(['group-tab group-tab-active', 'group-tab'])
  })

  it('guards v-for list evaluation when props alias is unavailable', () => {
    const templateResult = compileVueTemplateToWxml(
      `<view v-for="item in props.highlights" :class="item.done ? 'on' : ''" />`,
      'test.vue',
      {
        classStyleRuntime: 'wxs',
        wxsExtension: 'wxs',
      },
    )

    const scriptResult = transformScript('export default {}', {
      classStyleRuntime: 'wxs',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    expect(scriptResult.code).toContain('try')
    expect(scriptResult.code).toContain('this.__wevuProps != null ? this.__wevuProps : this.props')
    expect(scriptResult.code).toContain('.highlights')
    expect(scriptResult.code).toContain('catch')
    expect(scriptResult.code).toContain('__wv_list_0 = []')
  })

  it('guards script setup root class binding evaluation errors', async () => {
    const source = `
<template>
  <view v-if="root" :class="root.a" />
</template>

<script setup lang="ts">
defineProps<{
  root: { a: string }
}>()
</script>
`

    const result = await compileVueFile(source, 'test.vue', {
      template: {
        classStyleRuntime: 'js',
      },
    })

    expect(result.script).toContain('__wevuNormalizeClass(__wevuUnref(__wevuResolvePropValue(this, "root", this.root))')
    expect(result.script).toContain('__wevuResolvePropValue(this, "root", this.root)')
    expect(result.script).toContain('__wv_expr_err')
    expect(result.script).toContain('catch')
  })

  it('guards non-v-for class expression evaluation errors', () => {
    const templateResult = compileVueTemplateToWxml(
      `<view v-if="root" :class="root.a" />`,
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    const scriptResult = transformScript('export default {}', {
      classStyleRuntime: 'js',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    expect(scriptResult.code).toContain('__wevuNormalizeClass(__wevuUnref(__wevuResolvePropValue(this, "root", this.root))')
    expect(scriptResult.code).toContain('__wevuResolvePropValue(this, "root", this.root)')
    expect(scriptResult.code).toContain('__wv_expr_err')
    expect(scriptResult.code).toContain('catch')
    expect(scriptResult.code).toContain('return ""')
  })

  it('keeps static class as catch fallback when dynamic class expression throws', () => {
    const templateResult = compileVueTemplateToWxml(
      `<view class="issue322-input issue322-input-base" :class="{ 'issue322-input-error': errors.email }" />`,
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    const scriptResult = transformScript('export default {}', {
      classStyleRuntime: 'js',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    expect(scriptResult.code).toContain('__wevuResolvePropValue(this, "errors", this.errors)')
    expect(scriptResult.code).toContain('issue322-input-error')
    expect(scriptResult.code).toContain('return "issue322-input issue322-input-base"')
  })

  it('keeps display:none as catch fallback when v-show expression throws', () => {
    const templateResult = compileVueTemplateToWxml(
      `<view style="color:#0f172a" v-show="errors.email" />`,
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    const scriptResult = transformScript('export default {}', {
      classStyleRuntime: 'js',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    expect(scriptResult.code).toContain('__wevuResolvePropValue(this, "errors", this.errors)')
    expect(scriptResult.code).toContain('display: none')
    expect(scriptResult.code).toContain('return "color:#0f172a;display: none"')
  })

  it('guards v-for item class expression evaluation errors', () => {
    const templateResult = compileVueTemplateToWxml(
      `<view v-for="(event, index) in events" :class="selectedEventIdx === index ? (event.isPublic ? 'on' : 'off') : 'idle'" />`,
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    const scriptResult = transformScript('export default {}', {
      classStyleRuntime: 'js',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    expect(scriptResult.code).toContain('__wv_list_0.map((event, index) =>')
    expect(scriptResult.code).toContain('event.isPublic ? \'on\' : \'off\'')
    expect(scriptResult.code).toContain('__wv_expr_err')
  })

  it('evaluates nested ternary class with ref/computed-like values in v-for', () => {
    const templateResult = compileVueTemplateToWxml(
      `<cover-view
        v-for="(event, index) in events"
        :class="[
          'base',
          isExpand.callout ? 'expanded' : 'collapsed',
          selectedEventIdx === index ? (event.isPublic ? 'bg-highlight-dark' : 'bg-theme-dark') : 'bg-white',
        ]"
      />`,
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    const result = transformScript('export default {}', {
      classStyleRuntime: 'js',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    const fnCode = extractComputedEntryFunction(result.code, '__wv_cls_0')
    const unref = createTestUnref()
    const normalizeClass = createTestNormalizeClass(unref)
    const fn = vm.runInNewContext(`(${fnCode})`, {
      __wevuNormalizeClass: normalizeClass,
      __wevuResolvePropValue: (target: any, key: string, fallback: any) => {
        const props = target?.__wevuProps ?? {}
        if (key in props) {
          return props[key]
        }
        const state = target?.$state ?? target
        if (state && key in state) {
          return state[key]
        }
        return fallback
      },
      __wevuUnref: unref,
    }) as (this: any) => string[]

    const ctx = {
      events: [{ isPublic: true }, { isPublic: false }],
      isExpand: { callout: true },
      selectedEventIdx: { value: 1 },
    }

    const value = fn.call(ctx)
    expect(value[0]).toBe('base expanded bg-white')
    expect(value[1]).toBe('base expanded bg-theme-dark')
  })

  it('evaluates class ternary with computed-like ref boolean value', () => {
    const templateResult = compileVueTemplateToWxml(
      `<view :class="computedValue ? 'a' : 'b'" />`,
      'test.vue',
      {
        classStyleRuntime: 'js',
      },
    )

    const result = transformScript('export default {}', {
      classStyleRuntime: 'js',
      classStyleBindings: templateResult.classStyleBindings ?? [],
    })

    const fnCode = extractComputedEntryFunction(result.code, '__wv_cls_0')
    const unref = createTestUnref()
    const fn = vm.runInNewContext(`(${fnCode})`, {
      __wevuNormalizeClass: (value: any) => unref(value),
      __wevuResolvePropValue: (target: any, key: string, fallback: any) => {
        const props = target?.__wevuProps ?? {}
        if (key in props) {
          return props[key]
        }
        const state = target?.$state ?? target
        if (state && key in state) {
          return state[key]
        }
        return fallback
      },
      __wevuUnref: unref,
    }) as (this: any) => string

    const whenTrue = fn.call({
      computedValue: { value: true },
    })
    const whenFalse = fn.call({
      computedValue: { value: false },
    })

    expect(whenTrue).toBe('a')
    expect(whenFalse).toBe('b')
  })
})
