import { runInNewContext } from 'node:vm'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import * as fc from 'fast-check'
import { parseSync } from 'oxc-parser'
import { describe, expect, it } from 'vitest'
import * as runtime from '../../../../wevu/src/runtime/jsxIsland'
import { compileJsxFile } from './compileJsxFile'
import { UPSTREAM_COMPATIBILITY_CASES } from './upstreamCompatibility'
import { transformVueJsxScript } from './vueJsxTransform'

async function evaluateJsx(source: string) {
  const { script } = await compileJsxFile(source, 'example.tsx', { sourceMap: false })
  const parsed = parseSync('example.js', script!)
  expect(parsed.errors).toEqual([])
  const globals: Record<string, unknown> = {}
  let start = 0
  for (const node of parsed.program.body) {
    if (node.type !== 'ImportDeclaration') {
      break
    }
    expect(node.source.value).toBe('virtual:weapp-vite/runtime')
    for (const spec of node.specifiers) {
      if (spec.type !== 'ImportSpecifier' || spec.imported.type !== 'Identifier') {
        throw new Error('Unexpected JSX import')
      }
      globals[spec.local.name] = runtime[spec.imported.name as keyof typeof runtime]
    }
    start = node.end
  }
  return runInNewContext(script!.slice(start), globals)
}

describe('transformVueJsxScript', () => {
  it('transforms JSX into Vue vnode and text helpers', () => {
    const result = transformVueJsxScript(
      'export const fragment = <view class="card">hello</view>',
      '/project/src/shared.tsx',
      false,
    )

    expect(result.code).not.toContain('<view')
    expect(result.code).toContain('createVNode')
    expect(result.code).toContain('createTextVNode')
  })

  it.each(UPSTREAM_COMPATIBILITY_CASES)(
    'transforms adapted upstream $category syntax before script compilation',
    ({ source }) => {
      const result = transformVueJsxScript(
        `export const render = () => (${source})`,
        '/project/src/upstream.tsx',
        false,
      )
      expect(result.code).not.toMatch(/<[A-Z>]/i)
      expect(result.code).toContain('export const render')
    },
  )

  it('keeps expressions distinct from adjacent keywords through nested JSX lowering', async () => {
    const cases = fc.record({
      gap: fc.constantFrom('', ' ', '/**/', '\t', '/*中文*/'),
      leaf: fc.constantFrom('<view/>', '<input v-model={value}/>', '<><text>txt</text></>', '<Panel/>', '<view v-if={true}/>'),
      nested: fc.boolean(),
    })
    await fc.assert(fc.asyncProperty(cases, async ({ gap, leaf, nested }) => {
      const expr = nested ? `<view title={(() => {return${gap}${leaf}})()}/>` : leaf
      const source = `
        let value = 1
        const _createVNode = null
        function render() { return${gap}${expr} }
        function* values() { yield${gap}${expr} }
        async function load() { return await${gap}${expr} }
        let caught
        try { throw${gap}${expr} } catch (err) { caught = err }
        ;(async () => [render().type, values().next().value.type, (await load()).type, caught.type,
          typeof${gap}${expr}, 'type' in${gap}${expr}, void${gap}${expr}, delete${gap}${expr}])()
      `
      const expected = nested || leaf.startsWith('<view') ? 'view' : leaf.startsWith('<input') ? 'input' : leaf.startsWith('<Panel') ? 'Panel' : runtime.Fragment
      expect(await evaluateJsx(source)).toEqual([expected, expected, expected, expected, 'object', true, undefined, true])
    }), { seed: Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261230), numRuns: Number(process.env.WEAPP_VITE_PBT_RUNS ?? 60) })
  })

  it('preserves a hashbang, directive prologue and compact default export', () => {
    const { code } = transformVueJsxScript('#!/usr/bin/env node\n"use client";export default<view/>', 'entry.jsx')
    const parsed = parseSync('entry.js', code)
    expect(parsed.errors).toEqual([])
    expect(parsed.program.hashbang?.value).toBe('/usr/bin/env node')
    expect(parsed.program.body[0]).toMatchObject({ type: 'ExpressionStatement', directive: 'use client' })
    expect(parsed.program.body.at(-1)).toMatchObject({ type: 'ExportDefaultDeclaration', declaration: { type: 'CallExpression' } })
  })

  it('supports unparenthesized JSX property access and guards ASI after return', async () => {
    const value = await evaluateJsx(`
      function empty() { return
        <view/> }
      ;[empty(), <button/>.type, <text/>['type'], <input/>?.type]
    `)
    expect(value).toEqual([undefined, 'button', 'text', 'input'])
  })

  it('distinguishes live values, lazy getters, calls and self-assignment in component slots', async () => {
    const snapshot = await evaluateJsx(`
      let child = 'before', reads = 0, calls = 0
      const state = { get child() { reads++; return child } }
      const slots = { header: () => 'header' }
      const make = () => { calls++; return child }
      const live = <Card>{child}</Card>
      const lazy = <Card>{state.child}</Card>
      const once = <Card>{(make())}</Card>
      const named = <Card>{((slots))}</Card>
      const fn = <Card>{(() => 'body')}</Card>
      let saved = child
      saved = <Card>{saved}<text>tail</text></Card>
      child = 'after'
      ;[reads, live.children.default()[0], lazy.children.default()[0], reads,
        once.children.default()[0], once.children.default()[0], calls,
        named.children.header(), fn.children.default(), saved.children.default()[0]]
    `)
    expect(snapshot).toEqual([0, 'after', 'after', 1, 'before', 'before', 1, 'header', 'body', 'before'])
  })

  it('preserves native children, entities, handler bindings and model updates in the runtime', async () => {
    const render = await evaluateJsx(`
      let value = 'before'
      const _createVNode = () => 'collision'
      const tap = () => _createVNode()
      const children = ['A', 'B']
      const render = show => <view v-if={show} on={{ tap }} title="a&amp;b">
        <text v-text={value} />
        <input v-model={value} v-show={false} />
        {...children}
      </view>
      render
    `)
    expect(render(false)).toBeNull()
    const node = render(true)
    expect(node.props.title).toBe('a&b')
    expect(node.props.onTap()).toBe('collision')
    expect(node.children.slice(2)).toEqual(['A', 'B'])
    expect(node.children[1].props).toMatchObject({ value: 'before', hidden: true })
    node.children[1].props.onInput({ detail: { value: 'after' } })
    expect(render(true).children[0].children).toEqual(['after'])
  })

  it('resolves lexical components, evaluates slots once and retains separate model setters', async () => {
    const snapshot = await evaluateJsx(`
      let foo = 1, bar = 2, calls = 0
      function slots() { calls++; return { default: () => foo + bar } }
      function render() { return <Card v-models={[[foo, 'foo'], [bar, 'bar']]}>{slots()}</Card> }
      const Card = () => null
      const node = render()
      node.props['onUpdate:foo'](3)
      node.props['onUpdate:bar'](4)
      ;[node.type === Card, node.children.default(), calls, (<Unknown />).type]
    `)
    expect(snapshot).toEqual([true, 7, 1, 'Unknown'])
  })

  it('preserves source positions inside nested JSX through both script stages', async () => {
    const source = `const label = '你好'
export const render = () => <view>
  <text>{label}</text>
</view>`
    const { script, scriptMap } = await compileJsxFile(source, 'nested.tsx', { sourceMap: true })
    const lines = script!.slice(0, script!.lastIndexOf('label')).split('\n')
    expect(originalPositionFor(new TraceMap(JSON.stringify(scriptMap)), {
      line: lines.length,
      column: lines.at(-1)!.length,
    })).toMatchObject({ source: 'nested.tsx', line: 3, column: 9 })
  })

  it.each([
    ['visible', 'export const x = () => <view\n  v-show={visible}\n  id={identity}\n/>'],
    ['message', 'export const x = <Panel v-slots={{default:()=> <text>{message}</text>}} title={x} />'],
    ['count', 'export const x = <input v-model={state.count} id={id} />'],
    ['label', 'export const x = <view title={foo(<text>{label}</text>)} v-if={ready} />'],
    ['sentinel', 'import { unref } from "vue"\nexport const sentinel = unref(value)'],
    ['sentinel', 'export const sentinel = 1;\nexport default { render() { return <view/> } };\nexport const read=()=>sentinel;'],
    ['sentinel', 'definePageJson({navigationBarTitleText:"标题"})\r\nexport const sentinel = 1;\r\nexport default {render(){return <button {...props}>{sentinel}</button>}};\r\nexport const read=()=>sentinel;'],
  ])('maps %s to the input even after reordering, copying or extracting JSX: %s', async (token, source) => {
    const { script, scriptMap } = await compileJsxFile(source, 'trace.tsx', { sourceMap: true })
    const expected = source.slice(0, source.lastIndexOf(token)).split('\n')
    const generated = script!.slice(0, script!.lastIndexOf(token)).split('\n')
    expect(script).toContain(token)
    expect(scriptMap?.sourcesContent).toEqual([source])
    expect(originalPositionFor(new TraceMap(JSON.stringify(scriptMap)), {
      line: generated.length,
      column: generated.at(-1)!.length,
    })).toMatchObject({ source: 'trace.tsx', line: expected.length, column: expected.at(-1)!.length })
    expect((await compileJsxFile(source, 'trace.tsx', { sourceMap: false })).scriptMap).toBeNull()
  })

  it('rejects partial parses instead of emitting a truncated script', () => {
    expect(() => transformVueJsxScript('const view = <view>', 'broken.vue')).toThrow(/broken\.vue/)
  })

  it('keeps native tags separate from local values and forwards slot bindings and ordinary v-prefixed props', async () => {
    const snapshot = await evaluateJsx(`
      const icon = 'success'
      const Fragment = () => 'local'
      const slots = { header: () => 'title' }
      const forward = { slots }
      const fn = () => 'child'
      const panel = <Panel vAlign="center">{forward.slots}</Panel>
      ;[(<icon type={icon} />).type, (<Fragment />).type === Fragment, panel.props.vAlign, panel.children.header(), (<Panel>{fn}</Panel>).children.default()]
    `)
    expect(snapshot).toEqual(['icon', true, 'center', 'title', 'child'])
  })

  it('dispatches named model updates and merged listeners through real island registration', async () => {
    const { vnode, log, current } = await evaluateJsx(`
      const log = []
      let query = 'first'
      const vnode = <input v-model:query={query} onUpdate:query={v => log.push(v)}
        onTap={() => log.push('a')} onTap={() => log.push('b')} {...{ onTap: () => log.push('c') }} />
      ;({ vnode, log, current: () => query })
    `)
    const target = {}
    const island = runtime.normalizeJsxIsland.call(target, vnode, 'input', { normalizeClass: String, normalizeStyle: String })!
    expect(island.props).toEqual({ query: 'first' })
    for (const name of ['tap', 'input']) {
      runtime.runJsxIslandHandler(target, {
        currentTarget: { dataset: { wvJsxHandler: island.events![name] } },
        detail: { value: 'second' },
      })
    }
    expect(current()).toBe('second')
    expect(log).toEqual(['a', 'b', 'c', 'second'])
  })

  it('combines repeated class and style while preserving the first ordinary attribute', async () => {
    const result = await evaluateJsx(`
      const node = <view class="a" class="b" style={{ color: 'red' }} style={{ top: 1 }} id="first" id="second" />
      node.props
    `)
    expect(result).toEqual({ class: ['a', 'b'], style: [{ color: 'red' }, { top: 1 }], id: 'first' })
  })

  it('keeps TS model targets writable and avoids shadowing their bindings', async () => {
    const { code } = transformVueJsxScript('const node = <Panel v-model={state.count as number} />', 'model.tsx')
    expect(parseSync('model.ts', code).errors).toEqual([])
    const value = await evaluateJsx(`
      let $event = 1
      const node = <Panel v-model={$event} />
      node.props['onUpdate:modelValue'](2)
      $event
    `)
    expect(value).toBe(2)
  })

  it('enables transformOn and object slots in the shared default options', () => {
    const result = transformVueJsxScript(
      `export const render = () => <Panel on={{ tap }}>{{ default: () => <text>slot</text> }}</Panel>`,
      '/project/src/options.tsx',
      false,
    )
    expect(result.code).toContain('transformOn')
    expect(result.code).toContain('default:')
  })

  it('supports the upstream optimize and mergeProps options', () => {
    const optimized = transformVueJsxScript(
      'export const render = props => <Panel class="base" {...props} />',
      '/project/src/optimized.tsx',
      false,
    )
    expect(optimized.code).toContain('mergeProps')
    expect(optimized.code).toMatch(/createVNode\([\s\S]*,\s*16\)/)

    const unmerged = transformVueJsxScript(
      'export const render = props => <Panel class="base" {...props} />',
      '/project/src/unmerged.tsx',
      false,
      { mergeProps: false, optimize: false },
    )
    expect(unmerged.code).not.toContain('mergeProps')
    expect(unmerged.code).toContain('...props')
  })

  it('supports disabling object slot inference while retaining v-slots', () => {
    const inferred = transformVueJsxScript(
      'export const render = slots => <Panel>{slots}</Panel>',
      '/project/src/object-slots.tsx',
      false,
    )
    expect(inferred.code).toContain('isSlot')

    const disabled = transformVueJsxScript(
      'export const render = slots => <Panel>{slots}</Panel>',
      '/project/src/object-slots-disabled.tsx',
      false,
      { enableObjectSlots: false },
    )
    expect(disabled.code).not.toContain('isSlot')

    const explicit = transformVueJsxScript(
      'export const render = slots => <Panel v-slots={slots} />',
      '/project/src/v-slots.tsx',
      false,
      { enableObjectSlots: false },
    )
    expect(explicit.code).toContain('createVNode')
    expect(explicit.code).toContain('slots')
  })

  it('resolves functional component prop types when resolveType is enabled', () => {
    const result = transformVueJsxScript(
      `
import { defineComponent } from 'vue'
interface Props { title: string; count?: number }
export default defineComponent((props: Props) => <view>{props.title}</view>)
      `,
      '/project/src/typed.tsx',
      false,
      { resolveType: true },
    )
    expect(result.code).toContain('props: {')
    expect(result.code).toMatch(/title:\s*\{\s*type:\s*String,\s*required:\s*true/)
    expect(result.code).toMatch(/count:\s*\{\s*type:\s*Number,\s*required:\s*false/)
  })
})
