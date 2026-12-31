import type { WevuJsxIslandNode } from '../../../../../wevu/src/runtime/jsxIsland'
import { runInNewContext } from 'node:vm'
import { WEVU_JSX_ISLAND_DATA_KEY } from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import * as runtime from '../../../../../wevu/src/internal-runtime'
import * as template from '../../../../../wevu/src/internal-template'
import * as reactivity from '../../../../../wevu/src/reactivity'
import { runJsxIslandHandler } from '../../../../../wevu/src/runtime/jsxIsland'
import { WE_VU_COMPILER_REACTIVITY_MODULE_ID, WE_VU_COMPILER_RUNTIME_MODULE_ID, WE_VU_COMPILER_TEMPLATE_MODULE_ID } from '../../../constants'
import { generate, parseJsLike } from '../../../utils/babel'
import { compileJsxFile } from '../compileJsxFile'

function evaluateEntry(script: string, expression = 'options') {
  const modules: Record<string, object> = {
    [WE_VU_COMPILER_RUNTIME_MODULE_ID]: runtime,
    [WE_VU_COMPILER_REACTIVITY_MODULE_ID]: reactivity,
    [WE_VU_COMPILER_TEMPLATE_MODULE_ID]: template,
  }
  const globals: Record<string, unknown> = {}
  const ast = parseJsLike(script)
  ast.program.body = ast.program.body.flatMap<t.Statement>((node) => {
    if (t.isExportDefaultDeclaration(node) && t.isExpression(node.declaration)) {
      return [t.variableDeclaration('const', [t.variableDeclarator(t.identifier('options'), node.declaration)])]
    }
    if (t.isExportNamedDeclaration(node)) {
      return node.declaration ? [node.declaration] : []
    }
    if (!t.isImportDeclaration(node)) {
      return [node]
    }
    for (const item of node.specifiers) {
      if (!t.isImportSpecifier(item) || !t.isIdentifier(item.imported)) {
        throw new Error(`Unexpected import from ${node.source.value}`)
      }
      globals[item.local.name] = Reflect.get(modules[node.source.value]!, item.imported.name)
    }
    return []
  })
  return runInNewContext(`${generate(ast).code};\n${expression}`, globals)
}

const filename = '/project/src/pages/functional.tsx'

describe('functional JSX entry', () => {
  it('keeps the callable named component when compiling the default entry from #5046', async () => {
    const source = 'export function MyComponent(){return <div>component</div>} export default MyComponent'
    const result = await compileJsxFile(source, filename, { skipComponentTransform: true })
    expect(result.template).toBe('<view>component</view>')
    expect(result.script).not.toContain('createWevuComponent')
    expect(evaluateEntry(result.script!, 'MyComponent()')).toMatchObject({ children: 'component' })
  })

  it.each([
    'export default () => <view>right</view>',
    'export default function Page() { return <view>right</view> }',
    'export { Page as default }; const Page = (() => <view>right</view>) satisfies Function',
    'const Page = () => <view>right</view>; export { Page as default, Page as helper }',
    'const Page = { render() { return <view>right</view> } } as const; export default Page satisfies object',
    'export default ({ setup: () => (() => <view>right</view>) as Function } satisfies object)',
    'import { defineComponent as make } from "wevu"; export default (make(() => () => <view>right</view>) as object)',
  ])('registers only the selected default component: %s', async (entry) => {
    const source = `export function Other() { const Page = { render: () => <view>wrong</view> }; return Page.render() }\n${entry}`
    const result = await compileJsxFile(source, filename, { isPage: true })
    expect(result.template).toBe('<view>right</view>')
    expect(result.script?.match(/createWevuComponent\(/g)).toHaveLength(1)
    expect(result.script).toContain('wrong')
    expect(result.diagnostics).toBeUndefined()
  })

  it('keeps named utilities and explicitly non-entry default factories callable', async () => {
    const named = await compileJsxFile('export function Badge() { return <text>badge</text> }', filename)
    expect(named.template).toBeUndefined()
    expect(evaluateEntry(named.script!, 'Badge()').type).toBe('text')
    const factory = await compileJsxFile('export default value => <view>{value}</view>', filename, { jsx: { componentEntry: false } })
    expect(factory.template).toBeUndefined()
    expect(evaluateEntry(factory.script!)('ok').type).toBe('view')
  })

  it.each(['wevu', 'vue'])('keeps a sibling %s setup component renderable without another registration', async (library) => {
    const source = `import { defineComponent as make } from '${library}'
      export const Badge = make(props => () => <text>{props.label}</text>, { props: ['label'] })
      export default () => <view>entry</view>`
    const result = await compileJsxFile(source, filename, { skipComponentTransform: true })
    expect(result.template).toBe('<view>entry</view>')
    const Badge = evaluateEntry(result.script!, 'Badge')
    expect(Badge.props).toEqual(['label'])
    const vnode = Badge.setup({ label: 'child' })()
    expect(runtime.normalizeJsxIsland.call({}, vnode, 'badge', template)).toMatchObject({
      tag: 'text',
      children: [{ kind: 'text', text: 'child' }],
    })
  })

  it('observes a Vue ref in a separately compiled named TSX child without a page manifest', async () => {
    const result = await compileJsxFile(`import { defineComponent, ref as local } from 'vue'
      export const Counter = defineComponent({ setup() {
        const n = local(0)
        return () => <button onTap={() => n.value++}>{n.value}</button>
      } })`, filename)
    const Counter = evaluateEntry(result.script!, 'Counter')
    const owner = {}
    const button = reactivity.computed(() => runtime.normalizeJsxIsland.call(owner, runtime.createVNode(Counter), 'child', template)!)
    expect(button.value.children![0]!.text).toBe('0')
    runJsxIslandHandler(owner, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: button.value.events } } })
    expect(button.value.children![0]!.text).toBe('1')
  })

  it('keeps parameter aliases, a local ref and its handler together after JSON macro stripping', async () => {
    const source = `import { definePageJson } from 'weapp-vite'
      import { ref } from 'wevu'
      definePageJson({ navigationBarTitleText: 'counter' })
      export default function ({ initial: start }, { emit }) {
        const count = ref(start)
        function increment() { emit('changed', ++count.value) }
        return <button onTap={increment}>{start}/{count.value}</button>
      }`
    const result = await compileJsxFile(source, filename, { skipComponentTransform: true, isPage: true })
    expect(result.template).toBe('<button bindtap="increment">{{start}}/{{count}}</button>')
    expect(JSON.parse(result.config!)).toMatchObject({ navigationBarTitleText: 'counter' })
    expect(result.scriptMap?.sourcesContent).toEqual([source])
    const options = evaluateEntry(result.script!)
    const events: unknown[] = []
    const instance = options.setup({ initial: 2 }, { emit: (...args: unknown[]) => events.push(args) })
    instance.increment()
    expect(instance.start).toBe(2)
    expect(instance.count.value).toBe(3)
    expect(events).toEqual([['changed', 3]])
  })

  it('renders a setup-local function with dynamic prop defaults without a Vue runtime import', async () => {
    const source = `const defaults = { title: 'default', extra: true }
      export default function Page(props: { title?: string } = defaults) {
        const LocalButton = () => <button>{props.title}</button>
        return <LocalButton />
      }`
    const result = await compileJsxFile(source, filename, { skipComponentTransform: true })
    expect(result.template).not.toContain('<local-button')
    const options = evaluateEntry(result.script!)
    expect(options.props.title.default).toBe('default')
    expect(options.props.extra).toBeUndefined()
    const state = options.setup()
    expect(options.computed[WEVU_JSX_ISLAND_DATA_KEY].call(state).i0).toMatchObject({
      tag: 'button',
      children: [{ text: 'default' }],
    })
  })

  it('keeps the row identity of single-child slots across nested component boundaries (#215)', async () => {
    const result = await compileJsxFile(`import { defineComponent } from 'vue'
      const Row = defineComponent({ setup(_, { slots }) { return () => <span>{slots.default()}</span> } })
      export default defineComponent(() => {
        const Badge = defineComponent((props: { text: string }) => () => <text>{props.text}</text>)
        const rows = ['AAA', 'BBB', 'CCC']
        return () => <div>{rows.map(i => <Row key={i}><Badge text={i} /></Row>)}</div>
      })`, filename, { skipComponentTransform: true })
    const options = evaluateEntry(result.script!)
    const state = options.setup()
    const fragment = options.computed[WEVU_JSX_ISLAND_DATA_KEY].call(state).i0
    expect(fragment.children.map((row: any) => row.children[0].children[0].text)).toEqual(['AAA', 'BBB', 'CCC'])
  })

  it('keeps taps with live keys while updating forwarded slots, props, attrs and listeners', async () => {
    const result = await compileJsxFile(`import { defineComponent, ref as local, computed } from 'vue'
      const Forward = (_, { slots }) => <>{slots.title()}{slots.default()}</>
      const Row = defineComponent({
        props: ['label'], emits: ['pick'],
        setup(props, { attrs, slots, emit }) {
          const taps = local(0)
          const caption = computed(() => props.label)
          return () => <button id={attrs.id} onTap={() => emit('pick', ++taps.value)}>
            {caption.value}<Forward>{slots}</Forward>{taps.value}
          </button>
        }
      })
      export default { render() {
        return this.rows.map(row => <Row key={row.key} id={'row-' + row.value} label={row.value}
          onPick={count => this.picks.push([row.value, count])}>{{
            default: () => <><text>{row.value}</text><text>!</text></>,
            title: () => <text>#{row.key}:</text>
          }}</Row>)
      } }`, filename, { skipComponentTransform: true })
    const options = evaluateEntry(result.script!)
    function text(node: WevuJsxIslandNode): string {
      return node.text ?? node.children!.map(text).join('')
    }

    const keys = fc.uniqueArray(fc.integer({ min: 0, max: 5 }))
    const edits = [[0, 1], [0, 1], [1, 0], [0, 2], [], [0, 2]]
    await fc.assert(fc.property(fc.array(keys, { minLength: 2, maxLength: 8 }), (frames) => {
      const state = { rows: [] as { key: number, value: string }[], picks: [] as [string, number][] }
      let taps = new Map<number, number>()
      for (const [version, frame] of frames.entries()) {
        state.rows = frame.map(key => ({ key, value: `${key}-${version}` }))
        taps = new Map(frame.map(key => [key, taps.get(key) ?? 0]))
        const buttons: WevuJsxIslandNode[] = options.computed[WEVU_JSX_ISLAND_DATA_KEY].call(state).i0.children
        expect(buttons.map(button => [button.props!.id, text(button)])).toEqual(
          state.rows.map(({ key, value }) => [`row-${value}`, `${value}#${key}:${value}!${taps.get(key)}`]),
        )
        const first = state.rows[0]
        if (first) {
          const count = taps.get(first.key)! + 1
          taps.set(first.key, count)
          runJsxIslandHandler(state, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: buttons[0]!.events } } })
          expect(state.picks).toEqual([[first.value, count]])
          state.picks.length = 0
        }
      }
    }), {
      examples: [[edits]],
      seed: Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261231),
      numRuns: Number(process.env.WEAPP_VITE_PBT_RUNS ?? 30),
    })
  })

  it('binds colon events on PascalCase auto-imported components in the actual host spelling', async () => {
    const result = await compileJsxFile(`export default { render() {
      return <InfoCard onFoo:bar={this.greet} onUpdate:modelValue={this.change} />
    } }`, filename, {
      skipComponentTransform: true,
      autoImportTags: { resolveUsingComponent: async tag => ({ name: tag, from: '/components/info-card' }) },
    })
    expect(JSON.parse(result.config!).usingComponents['info-card']).toBe('/components/info-card')
    expect(result.template).toContain('bind:foo-bar=')
    expect(result.template).toContain('bind:update-modelvalue=')
    const options = evaluateEntry(result.script!)
    const calls: string[] = []
    const state = { greet: () => calls.push('hello'), change: (value: string) => calls.push(value) }
    const card = options.computed[WEVU_JSX_ISLAND_DATA_KEY].call(state).i0
    expect(card.tag).toBe('info-card')
    for (const type of ['foo-bar', 'update-modelvalue']) {
      runJsxIslandHandler(state, { type, detail: 'updated', currentTarget: { dataset: { wvJsxHandler: card.events } } })
    }
    expect(calls).toEqual(['hello', 'updated'])
  })

  it.each(['onClickCapture={this.handle}', 'onTap={guard(this.handle, [\"capture\"])}'])('binds %s in the host capture phase (#714)', async (event) => {
    const result = await compileJsxFile(`import { withModifiers as guard } from 'vue'
      export default { render() { return <button ${event}>ok</button> } }`, filename, { skipComponentTransform: true })
    const options = evaluateEntry(result.script!)
    const button = options.computed[WEVU_JSX_ISLAND_DATA_KEY].call({ handle() {} }).i0
    expect(button.eventModes.tap).toBe('capture-bind')
    expect(result.template).toContain('capture-bind:tap="__weapp_vite_jsx_island"')
    expect(result.template).not.toContain('bindtap="{{')
  })

  it.each([true, false])('keeps capture in a local component after macro stripping (entry: %s)', async (componentEntry) => {
    const result = await compileJsxFile(`import * as Vue from 'wevu'
      import { definePageJson } from 'weapp-vite'
      definePageJson({ navigationBarTitleText: 'capture' })
      export function Child() { return <view onClick={Vue.withModifiers(() => true, ['capture'])}>child</view> }
      ${componentEntry ? 'export default () => <Child />' : ''}`, filename, { isPage: true, jsx: { componentEntry } })
    expect(result.script).toContain('onClickCapture:')
    if (componentEntry) {
      expect(result.template).toContain('capture-bind:tap="__weapp_vite_jsx_island"')
    }
  })

  it('retains typed props for the compiler-generated component alias', async () => {
    const result = await compileJsxFile('interface Props { title: string }; export default _defineComponent((props: Props) => () => <view>{props.title}</view>)', filename, { skipComponentTransform: true })
    expect(evaluateEntry(result.script!).props.title.type.name).toBe('String')
  })

  it('evaluates dynamic row styles in the same lexical scope as their children', async () => {
    const result = await compileJsxFile(`export default {
      render() { return this.rows.map(row => <text class={{ active: row.alive }}>{row.name}</text>) }
    }`, filename, { skipComponentTransform: true })
    const options = evaluateEntry(result.script!)
    const rows = [{ alive: true, name: 'first' }, { alive: false, name: 'second' }]
    const list = options.computed[WEVU_JSX_ISLAND_DATA_KEY].call({ rows }).i0
    expect(list.children).toMatchObject([
      { props: { class: 'active' }, children: [{ text: 'first' }] },
      { props: { class: '' }, children: [{ text: 'second' }] },
    ])
  })

  it('reads and writes the original setup ref from inline handlers', async () => {
    const result = await compileJsxFile(`import { ref } from 'wevu'
      export default { setup() {
        const count = ref(2)
        return () => <button onTap={() => count.value++}>{count.value}</button>
      } }`, filename, { skipComponentTransform: true })
    const options = evaluateEntry(result.script!)
    const state = options.setup()
    const render = () => options.computed[WEVU_JSX_ISLAND_DATA_KEY].call(state).i0
    const button = render()
    expect(button.children[0].text).toBe('2')
    runJsxIslandHandler(state, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: button.events } } })
    expect(render().children[0].text).toBe('3')
  })

  it('evaluates island models, slots and callbacks in the setup closure of each instance', async () => {
    const source = `import { defineComponent, ref } from 'wevu'
      const init = (props, { slots, emit }) => {
        const model = ref(props.initial)
        const { attrs } = props
        return () => <input {...attrs} v-model={model.value} placeholder={slots.hint()} onTap={() => emit('current', model.value)} />
      }
      export default defineComponent(init, { name: 'Field', props: ['initial', 'attrs'] })`
    const result = await compileJsxFile(source, filename, { skipComponentTransform: true })
    expect(result.template).toContain('data-wv-jsx-island')
    const options = evaluateEntry(result.script!)
    expect(options.props).toEqual(['initial', 'attrs'])
    const events: unknown[] = []
    function mount(initial: string) {
      const state = options.setup({ initial, attrs: { id: initial } }, {
        slots: { hint: () => `${initial} hint` },
        emit: (...args: unknown[]) => events.push(args),
      })
      const render = () => options.computed[WEVU_JSX_ISLAND_DATA_KEY].call(state).i0
      const dispatch = (name: string) => runJsxIslandHandler(state, {
        currentTarget: { dataset: { wvJsxHandler: render().events[name] } },
        detail: { value: 'after' },
      })
      return { render, dispatch }
    }
    const first = mount('first')
    const second = mount('second')
    expect(first.render().props).toMatchObject({ id: 'first', value: 'first', placeholder: 'first hint' })
    first.dispatch('input')
    first.dispatch('tap')
    expect(first.render().props.value).toBe('after')
    expect(second.render().props.value).toBe('second')
    expect(events).toEqual([['current', 'after']])
  })
})
