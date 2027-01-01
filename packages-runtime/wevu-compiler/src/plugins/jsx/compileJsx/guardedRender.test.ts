import { runInNewContext } from 'node:vm'
import { WEVU_JSX_ISLAND_DATA_KEY } from '@weapp-core/constants'
import { parseSync } from 'oxc-parser'
import { describe, expect, it } from 'vitest'
import * as runtime from '../../../../../wevu/src/internal-runtime'
import * as template from '../../../../../wevu/src/internal-template'
import * as reactivity from '../../../../../wevu/src/reactivity'
import { runJsxIslandHandler } from '../../../../../wevu/src/runtime/jsxIsland'
import { WE_VU_COMPILER_REACTIVITY_MODULE_ID, WE_VU_COMPILER_RUNTIME_MODULE_ID, WE_VU_COMPILER_TEMPLATE_MODULE_ID } from '../../../constants'
import { compileJsxFile } from '../compileJsxFile'

const filename = '/project/src/pages/guard.tsx'
const modules: Record<string, object> = {
  [WE_VU_COMPILER_RUNTIME_MODULE_ID]: runtime,
  [WE_VU_COMPILER_REACTIVITY_MODULE_ID]: reactivity,
  [WE_VU_COMPILER_TEMPLATE_MODULE_ID]: template,
}

async function compileGuard(source: string) {
  const result = await compileJsxFile(source, filename, { skipComponentTransform: true })
  const script = result.script!
  const globals: Record<string, unknown> = {}
  let code = ''
  for (const node of parseSync(filename, script).program.body) {
    if (node.type === 'ExportDefaultDeclaration') {
      code += `const options = ${script.slice(node.declaration.start, node.declaration.end)};\n`
      continue
    }
    if (node.type !== 'ImportDeclaration') {
      code += `${script.slice(node.start, node.end)}\n`
      continue
    }
    for (const specifier of node.specifiers) {
      if (specifier.type !== 'ImportSpecifier' || specifier.imported.type !== 'Identifier') {
        throw new Error(`Unexpected import from ${node.source.value}`)
      }
      globals[specifier.local.name] = Reflect.get(modules[node.source.value]!, specifier.imported.name)
    }
  }
  const options = runInNewContext(`${code}; options`, globals)
  const render = (state: object) => options.computed[WEVU_JSX_ISLAND_DATA_KEY].call(state)
  return { result, render, options }
}

describe('guarded JSX islands', () => {
  it('mounts only the active branch, retires its exposed ref and ignores old events after toggling', async () => {
    const { result, render, options } = await compileGuard(`import { ref, watchSyncEffect } from 'wevu'
      export default { setup({ log, signal, seen }) {
        const visible = ref(false), child = ref(null)
        const Child = { setup(_, { expose }) {
          const id = log.push('mount')
          watchSyncEffect(() => seen.push(signal.value))
          expose({ id })
          return () => <button onTap={() => log.push('tap')}>{id}</button>
        } }
        return () => <view>{visible.value && <view><Child ref={child} /></view>}</view>
      } }`)
    const log: string[] = []
    const signal = reactivity.ref(0)
    const seen: number[] = []
    const state = options.setup({ log, signal, seen })
    expect(render(state).i0).toBeNull()
    expect(log).toEqual([])
    expect(state.child.value).toBeNull()
    state.visible.value = true
    const button = render(state).i0.children[0]
    expect(button.children[0].text).toBe('1')
    expect(state.child.value).toMatchObject({ id: 1 })
    const event = { type: 'tap', currentTarget: { dataset: { wvJsxHandler: button.events } } }
    runJsxIslandHandler(state, event)
    signal.value++
    state.visible.value = false
    expect(render(state).i0).toBeNull()
    expect(state.child.value).toBeNull()
    runJsxIslandHandler(state, event)
    signal.value++
    expect(seen).toEqual([0, 1])
    expect(log).toEqual(['mount', 'tap'])
    state.visible.value = true
    expect(render(state).i0.children[0].children[0].text).toBe('3')
    expect(result.template).toMatch(/^<view><template [^>]*data-wv-jsx-island="i0"/)
  })

  it('evaluates the test and selected spread once, preserving keyed state only within a branch', async () => {
    const { result, render } = await compileGuard(`let mounts = 0
      const Child = { setup(props) { const id = ++mounts; return () => <text>{props.label}{id}</text> } }
      export default { render() { return <view>{this.check()
        ? <Child key="left" {...this.props('A')} />
        : <Child key="right" {...this.props('B')} />}</view> } }`)
    const trace: string[] = []
    const state = {
      left: true,
      check() {
        trace.push('check')
        return this.left
      },
      props(label: string) {
        trace.push(label)
        return { label }
      },
    }
    const read = () => render(state).i0.children.map((item: { text: string }) => item.text).join('')
    expect(read()).toBe('A1')
    expect(read()).toBe('A1')
    state.left = false
    expect(read()).toBe('B2')
    state.left = true
    expect(read()).toBe('A3')
    expect(trace).toEqual(['check', 'A', 'check', 'A', 'check', 'B', 'check', 'A'])
    expect(result.template?.match(/data-wv-jsx-island=/g)).toHaveLength(1)
  })

  it('distinguishes unkeyed branches of the same type without overriding a user key', async () => {
    const { render } = await compileGuard(`let mounts = 0
      const Child = { setup() { const id = ++mounts; return () => <text>{id}</text> } }
      export default { render() { return <view>
        {this.left ? <Child /> : <Child />}
        {this.left ? <Child key={this.id} /> : <Child key={this.id} />}
      </view> } }`)
    const state = { left: true, id: 0 }
    const read = () => {
      const { i0, i1 } = render(state)
      return [i0.children[0].text, i1.children[0].text]
    }
    expect(read()).toEqual(['1', '2'])
    state.left = false
    expect(read()).toEqual(['3', '2'])
    state.id++
    expect(read()).toEqual(['3', '4'])
  })

  it('keeps v-show mounted while v-if guards the entire subtree including spread and call children', async () => {
    const { result, render } = await compileGuard(`export default { render() { return <view>
      <view v-if={this.check()}><text {...this.attrs()}>{this.label()}</text></view>
      <view v-show={this.visible}>{this.always()}</view>
    </view> } }`)
    const trace: string[] = []
    const state = {
      visible: false,
      check() {
        trace.push('check')
        return this.visible
      },
      attrs() {
        trace.push('attrs')
        return { id: 'active' }
      },
      label() {
        trace.push('label')
        return 'shown'
      },
      always() {
        trace.push('always')
        return 'mounted'
      },
    }
    expect(render(state)).toMatchObject({ i0: null, i1: { text: 'mounted' } })
    state.visible = true
    expect(render(state).i0.children).toMatchObject([{ props: { id: 'active' }, children: [{ text: 'shown' }] }])
    expect(trace).toEqual(['check', 'always', 'check', 'attrs', 'label', 'always'])
    expect(result.template).toContain('<view hidden="{{!(visible)}}">')
    expect(result.diagnostics).toContainEqual(expect.objectContaining({ message: expect.stringContaining('spread attributes') }))
  })

  it('guards attribute expressions, inline spread values and optional calls', async () => {
    const { render } = await compileGuard(`export default { render() { return <view>
      {this.enabled && <text id={this.next('id')} />}
      <view v-if={this.enabled} {...{ title: this.next('spread') }} />
      {this.enabled ? this.next?.('text') : null}
    </view> } }`)
    const calls: string[] = []
    const state = {
      enabled: false,
      next(value: string) {
        calls.push(value)
        return value
      },
    }
    expect(render(state)).toMatchObject({ i0: null, i1: null, i2: null })
    expect(calls).toEqual([])
    state.enabled = true
    expect(render(state)).toMatchObject({
      i0: { props: { id: 'id' } },
      i1: { props: { title: 'spread' } },
      i2: { text: 'text' },
    })
    expect(calls).toEqual(['id', 'spread', 'text'])
  })

  it('keeps guarded calls in their map scope and short-circuits || and ?? independently', async () => {
    const { render } = await compileGuard(`export default { render() { return <view>
      {this.rows.map(row => <text>{row.ok && this.label(row.id)}</text>)}
      {this.value || this.label('or')}
      {this.value ?? this.label('nullish')}
    </view> } }`)
    const calls: string[] = []
    const state = {
      rows: [{ ok: false, id: 'off' }, { ok: true, id: 'on' }],
      value: 0 as number | null,
      label(id: string) {
        calls.push(id)
        return id
      },
    }
    expect(render(state)).toMatchObject({
      i0: { children: [{ children: [] }, { children: [{ text: 'on' }] }] },
      i1: { text: 'or' },
      i2: { text: '0' },
    })
    state.value = null
    expect(render(state).i2.text).toBe('nullish')
    expect(calls).toEqual(['on', 'or', 'on', 'or', 'nullish'])
  })

  it('evaluates a nullish receiver once and mounts its JSX fallback only when absent', async () => {
    const { render } = await compileGuard(`let mounts = 0
      const Child = { setup() { const id = ++mounts; return () => <text>{id}</text> } }
      export default { render() { return this.current() ?? <Child /> } }`)
    let reads = 0
    const state = {
      value: 0 as number | null,
      current() {
        reads++
        return this.value
      },
    }
    expect(render(state).i0).toMatchObject({ text: '0' })
    state.value = null
    expect(render(state).i0.children[0].text).toBe('1')
    state.value = 0
    expect(render(state).i0).toMatchObject({ text: '0' })
    expect(reads).toBe(3)
  })

  it.each(['v-else-if', 'v-else-if=""'])('rejects %s without a condition instead of swallowing the else branch', async (attribute) => {
    const source = `export default { render() { return <view>
      <text v-if={this.ready}>ready</text>
      <text ${attribute}>invalid</text>
      <text v-else>fallback</text>
    </view> } }`
    await expect(compileJsxFile(source, filename)).rejects.toMatchObject({
      name: 'CompilerDiagnosticError',
      code: 'WV1003',
      message: expect.stringContaining('v-else-if'),
      loc: expect.objectContaining({ start: expect.objectContaining({ line: 3 }) }),
    })
  })

  it.each(['() => false', '(() => false) as any', 'this.off = true'])('evaluates a script-only Teleport disabled expression in JS: %s', async (value) => {
    const { render } = await compileGuard(`export default { render() {
      return <Teleport to="body" disabled={${value}}><view /></Teleport>
    } }`)
    expect(render({})).toMatchObject({ i0: { tag: 'root-portal', props: { enable: false } } })
  })

  it('skips a guarded Teleport disabled expression until its plain content is active', async () => {
    const { render } = await compileGuard(`export default { render() {
      return <Teleport to="body" v-if={this.active} disabled={this.disabled()}><view /></Teleport>
    } }`)
    let calls = 0
    const state = { active: false, disabled: () => ++calls > 0 }
    expect(render(state).i0).toBeNull()
    expect(calls).toBe(0)
    state.active = true
    expect(render(state).i0).toMatchObject({ tag: 'root-portal', props: { enable: false } })
    expect(calls).toBe(1)
  })

  it.each([
    '<Teleport to="body" v-if={this.check()} disabled={this.paused}><Child /></Teleport>',
    'this.check() && <Teleport to="body" disabled={this.paused}><Child /></Teleport>',
  ])('guards the mounted content while retaining the root-portal host: %s', async (expression) => {
    const { render, result } = await compileGuard(`let mounts = 0
      const Child = { setup() { const id = ++mounts; return () => <text>{id}</text> } }
      export default { render() { return ${expression} } }`)
    let checks = 0
    const state = {
      active: false,
      paused: false,
      check() {
        checks++
        return this.active
      },
    }
    expect(render(state).i0).toBeNull()
    state.active = true
    expect(render(state).i0).toMatchObject({ tag: 'root-portal', props: { enable: true }, children: [{ children: [{ text: '1' }] }] })
    state.paused = true
    expect(render(state).i0).toMatchObject({ props: { enable: false }, children: [{ children: [{ text: '1' }] }] })
    state.active = false
    expect(render(state).i0).toBeNull()
    state.active = true
    expect(render(state).i0.children[0].children[0].text).toBe('2')
    expect(checks).toBe(5)
    expect(result.template?.match(/<root-portal [^>]+>/)?.[0]).toContain('enable="{{props.enable}}"')
  })

  it('renders degraded Teleport children in place and preserves strict diagnostics', async () => {
    const source = `const Child = () => <text>child</text>
      export default { render() { return this.ready && <Teleport to="#missing"><Child /></Teleport> } }`
    const { result, render } = await compileGuard(source)
    const state = { ready: false }
    expect(render(state).i0).toBeNull()
    state.ready = true
    expect(render(state).i0).toMatchObject({ kind: 'fragment', children: [{ tag: 'text', children: [{ text: 'child' }] }] })
    expect(result.template).not.toContain('<root-portal ')
    expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: 'WV1007', severity: 'warning' }))
    await expect(compileJsxFile(source, filename, { template: { teleport: { unsupported: 'error' } } })).rejects.toMatchObject({
      name: 'CompilerDiagnosticError',
      code: 'WV1007',
      loc: expect.objectContaining({ start: expect.objectContaining({ line: 2 }) }),
    })
  })

  it('selects one adjacent directive branch and preserves the instance under v-show', async () => {
    const { render, result } = await compileGuard(`let mounts = 0
      const Child = { setup() { const id = ++mounts; return () => <text>{id}</text> } }
      export default { render() { return <view>
        <view v-if={this.first}><Child /></view>
        <view v-else-if={this.next}><Child /></view>
        <text v-else>empty</text>
        <view v-show={this.first}><Child /></view>
      </view> } }`)
    const state = { first: false, next: false }
    expect(render(state)).toMatchObject({
      i0: { tag: 'text', children: [{ text: 'empty' }] },
      i1: { tag: 'text', children: [{ text: '1' }] },
    })
    state.next = true
    expect(render(state).i0.children[0].children[0].text).toBe('2')
    state.first = true
    expect(render(state)).toMatchObject({
      i0: { children: [{ children: [{ text: '3' }] }] },
      i1: { children: [{ text: '1' }] },
    })
    expect(result.template).toContain('<view hidden="{{!(first)}}">')
    expect(result.diagnostics).toBeUndefined()
  })

  it('leaves static conditions, lists, v-if and v-show in the native template', async () => {
    const result = await compileJsxFile(`import { header, empty } from './shared.tsx'
      export default { render() { return <view>
      {this.ready && <text>{this.label}</text>}
      {this.ready && <button onTap={() => this.select()}>{header(this.label)}</button>}
      {this.label ?? <text>missing</text>}
      {this.label ?? empty}
      {this.label ?? (this.title || this.name)}
      {this.ready ? <view>yes</view> : <text>no</text>}
      <view v-if={this.enabled} v-show={this.visible}>{this.rows.map(row => <text>{row.name}</text>)}</view>
    </view> } }`, filename, {
      skipComponentTransform: true,
      jsx: { readFile: () => 'export const header = label => <text>{label}</text>; export const empty = <text>empty</text>' },
    })
    expect(result.template).toContain('<block wx:if="{{ready}}"><text>{{label}}</text></block>')
    expect(result.template).toContain('<text>{{label}}</text></button>')
    expect(result.template).toContain('<block wx:if="{{label!=null}}">{{label}}</block><block wx:else><text>missing</text></block>')
    expect(result.template).toContain('<block wx:if="{{label!=null}}">{{label}}</block><block wx:else><text>empty</text></block>')
    expect(result.template).toContain('{{label!=null?label:title||name}}')
    expect(result.template).toContain('<block wx:if="{{ready}}"><view>yes</view></block><block wx:else><text>no</text></block>')
    expect(result.template).toContain('<block wx:if="{{enabled}}"><view hidden="{{!(visible)}}"><block wx:for="{{rows}}"')
    expect(result.meta?.jsxDynamicIslands).toEqual([])
  })
})
