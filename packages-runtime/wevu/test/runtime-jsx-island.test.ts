import type { WevuJsxContext } from '../src/jsxTypes'
import { WEVU_JSX_ISLAND_DATA_KEY, WEVU_JSX_ISLAND_HANDLER_MAP_KEY } from '@weapp-core/constants'
import { describe, expect, it, vi } from 'vitest'
import { createApp, getCurrentSetupContext, useAttrs, useSlots } from '../src/internal-runtime'
import { normalizeClass, normalizeProps, normalizeStyle } from '../src/internal-template'
import { computed, effectScope, onScopeDispose, reactive, ref, watchSyncEffect } from '../src/reactivity'
import {
  createCommentVNode,
  createSlots,
  createTextVNode,
  createVNode,
  Fragment,
  guardReactiveProps,
  mergeProps,
  normalizeJsxIsland,
  normalizeSlots,
  normalizeVNode,
  renderList,
  renderSlot,
  resolveComponent,
  runJsxIslandHandler,
  toDisplayString,
  toHandlers,
  vModelCheckbox,
  vModelDynamic,
  vModelRadio,
  vModelSelect,
  vModelText,
  vShow,
  withDirectives,
  withKeys,
  withModifiers,
} from '../src/runtime/jsxIsland'
import { nextTick } from '../src/scheduler'

const islandAdapters = { normalizeClass, normalizeStyle }

describe('Wevu JSX dynamic island runtime', () => {
  it('normalizes host vnodes into serializable island data', () => {
    const target = {}
    const node = normalizeJsxIsland.call(target, createVNode('view', {
      class: ['panel', { active: true }],
      style: [{ color: 'red' }, 'width:10px'],
    }, [
      createVNode(Fragment, null, [
        createTextVNode('hello'),
        createCommentVNode(),
        createVNode('text', { textContent: toDisplayString(ref('world')) }, 'replaced'),
      ]),
    ]), 'i0', islandAdapters)

    expect(node).toEqual(expect.objectContaining({
      kind: 'element',
      tag: 'view',
      props: expect.objectContaining({ class: 'panel active', style: 'color:red;width:10px' }),
    }))
    expect(node?.children?.[0]?.children).toMatchObject([
      { kind: 'text', text: 'hello' },
      { kind: 'element', tag: 'text', children: [{ kind: 'text', text: 'world' }] },
    ])
  })

  it('preserves native text markup, taps and reactive spread sources', () => {
    const target = {}
    const tap = vi.fn()
    const source = reactive({ class: ['label', { active: true }], style: { fontSize: '12px' }, onTap: tap })
    const props = normalizeProps(guardReactiveProps(source))
    const vnode = createVNode('text', props, [normalizeVNode(() => 0), createTextVNode(' items')])
    const node = normalizeJsxIsland.call(target, vnode, 'label', islandAdapters)!

    expect(source.class).toEqual(['label', { active: true }])
    expect(source.style).toEqual({ fontSize: '12px' })
    expect(vnode.props).toMatchObject({ class: 'label active', style: 'font-size:12px' })
    expect(node.children).toEqual([{ kind: 'text', text: '0', key: expect.any(Number) }, { kind: 'text', text: ' items', key: expect.any(Number) }])
    expect(node.children![0]!.key).not.toBe(node.children![1]!.key)
    runJsxIslandHandler(target, { currentTarget: { dataset: { wvJsxHandler: node.events?.tap } } })
    expect(tap).toHaveBeenCalledOnce()
  })

  it('applies v-show and v-model without serializing updater functions', () => {
    const update = vi.fn()
    const target = {}
    const vnode = withDirectives(createVNode('input', { 'onUpdate:modelValue': update }), [
      [vShow, false],
      [vModelText, 'hello'],
    ])
    const node = normalizeJsxIsland.call(target, vnode, 'i3', islandAdapters)!

    expect(node.props).toMatchObject({ hidden: true, value: 'hello' })
    const handlerId = node.events?.input
    runJsxIslandHandler(target, {
      detail: { value: 'next' },
      currentTarget: { dataset: { wvJsxHandler: handlerId } },
    })
    expect(update).toHaveBeenCalledWith('next')
  })

  it('keeps event functions outside serializable node data and dispatches by id', () => {
    const tap = vi.fn()
    const target = {}
    const node = normalizeJsxIsland.call(target, createVNode('button', { onTap: tap }, 'tap'), 'i1', islandAdapters)!
    const handlerId = node.events?.tap

    expect(handlerId).toBe('i1:0')
    expect(JSON.stringify(node)).not.toContain('function')
    expect((target as any)[WEVU_JSX_ISLAND_HANDLER_MAP_KEY][handlerId!]).toBe(tap)

    const event = { currentTarget: { dataset: { wvJsxHandler: handlerId } } }
    runJsxIslandHandler(target, event)
    expect(tap).toHaveBeenCalledWith(event)
  })

  it('replaces an island handler table on refresh and merges class/style props', () => {
    const oldTap = vi.fn()
    const nextTap = vi.fn()
    const target = {}
    normalizeJsxIsland.call(target, createVNode('view', { onTap: oldTap }), 'i2', islandAdapters)
    normalizeJsxIsland.call(target, createVNode('view', { onTap: nextTap }), 'i2', islandAdapters)

    const handlers = (target as any)[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
    expect(Object.keys(handlers)).toEqual(['i2:0'])
    expect(handlers['i2:0']).toBe(nextTap)
    expect(mergeProps({ class: 'a', style: 'color:red' }, { class: 'b', style: { width: '2px' } })).toEqual({
      class: ['a', 'b'],
      style: ['color:red', { width: '2px' }],
    })
  })

  it('keeps loop values and event coordinates consistent across ranges, iterables and keyed data', () => {
    const render = (value: unknown, key: string | number, index?: number) => [value, key, index]
    expect(renderList(2, render)).toEqual([[1, 0, undefined], [2, 1, undefined]])
    expect(renderList(-1, render)).toEqual([])
    expect(renderList(1.5, render)).toEqual([])
    expect(renderList(new Set(['first', 'last']), render)).toEqual([['first', 0, undefined], ['last', 1, undefined]])
    expect(renderList({ city: 'Xi’an', code: 29 }, render)).toEqual([['Xi’an', 'city', 0], [29, 'code', 1]])
  })

  it('adapts event objects, component resolution and named model arguments', () => {
    const update = vi.fn()
    const props = toHandlers({ tap: vi.fn() })
    const input = vi.fn()
    const vnode = withDirectives(createVNode('input', {
      'query': 'hello',
      'onUpdate:query': update,
      'onInput': input,
      ...props,
    }), [[vModelText, 'hello', 'query']])
    const target = {}
    const node = normalizeJsxIsland.call(target, vnode, 'i4', islandAdapters)!

    expect(resolveComponent('Panel')).toBe('Panel')
    expect(node.props).toEqual({ query: 'hello', value: 'hello' })
    const event = { currentTarget: { dataset: { wvJsxHandler: node.events?.input } }, detail: { value: 'next' } }
    runJsxIslandHandler(target, event)
    expect(update).toHaveBeenCalledWith('next')
    expect(input).toHaveBeenCalledWith(event)
    expect(node.events?.tap).toMatch(/^i4:\d+$/)
    expect((target as any)[WEVU_JSX_ISLAND_HANDLER_MAP_KEY][node.events?.tap ?? '']).toBe(props.onTap)
  })

  it('normalizes nullish values, nested arrays, slots and functional components', () => {
    const target = {}
    const Panel = (props: Record<string, unknown>, { slots }: WevuJsxContext) => createVNode(
      'view',
      { id: props.id },
      [props.title, slots.default()],
    )
    const node = normalizeJsxIsland.call(target, [
      null,
      false,
      createVNode(Panel, { id: 'panel', title: 'title' }, { default: () => createTextVNode('slot') }),
      [createTextVNode('tail')],
    ], 'i5', islandAdapters)

    expect(node).toEqual(expect.objectContaining({
      kind: 'fragment',
      children: expect.arrayContaining([
        expect.objectContaining({ kind: 'element', tag: 'view' }),
        expect.objectContaining({ kind: 'text', text: 'tail' }),
      ]),
    }))
    expect(JSON.stringify(node)).toContain('slot')
  })

  it('passes callable default, named and live slots to functional components', () => {
    const Panel = (_props: unknown, { slots }: WevuJsxContext) => () =>
      createVNode('view', null, [slots.header?.(), slots.default('body')])
    let label = 'before'
    const live = normalizeSlots(label, () => [label])
    label = 'after'
    const node = normalizeJsxIsland.call({}, [
      createVNode(Panel, null, normalizeSlots((name: string) => name)),
      createVNode(Panel, null, normalizeSlots({ header: () => 'title', default: () => 'content' })),
      createVNode(Panel, null, live),
    ], 'slots', islandAdapters)
    expect(node?.children?.map(panel => panel.children?.map(child => child.text))).toEqual([
      ['body'],
      ['title', 'content'],
      ['after'],
    ])
  })

  it('normalizes dynamic scoped slots lazily and preserves empty branches, fragments and array order', () => {
    const Panel = (_props: unknown, { slots }: WevuJsxContext) => {
      const [first, second] = slots.default()
      return createVNode('view', null, [
        slots.title?.({ index: 2 }),
        second,
        first,
        renderSlot(slots, 'empty', {}, () => ['fallback']),
        renderSlot(slots, 'zero', {}, () => ['wrong']),
        renderSlot(slots, 'missing', {}, () => ['missing']),
      ])
    }
    const scoped = vi.fn(({ index }: { index: number }) => `title-${index}`)
    const slots = createSlots({
      default: () => [createVNode(Fragment, null, [createVNode(Fragment, null, 'first')]), createTextVNode('second')],
      empty: () => [null, false, createVNode(Fragment, null, [null])],
      zero: () => 0,
      _: 1,
    }, [undefined, [{ name: 'title', fn: scoped }, undefined]])
    const node = normalizeJsxIsland.call({}, createVNode(Panel, null, slots), 'scoped', islandAdapters)
    expect(node?.children).toMatchObject([
      { text: 'title-2' },
      { text: 'second' },
      { kind: 'fragment', children: [{ kind: 'fragment', children: [{ text: 'first' }] }] },
      { text: 'fallback' },
      { text: '0' },
      { text: 'missing' },
    ])
    expect(scoped).toHaveBeenCalledExactlyOnceWith({ index: 2 })
  })

  it('provides setup/render component contexts, forwarded slots, public methods and restores the owner', () => {
    const previous = getCurrentSetupContext()
    const save = vi.fn()
    const exposed = ref<{ confirm: () => void } | null>(null)
    const Layout = {
      render(this: { $slots: WevuJsxContext['slots'], $attrs: Record<string, unknown>, $emit: WevuJsxContext['emit'] }) {
        return createVNode('div', { id: this.$attrs.id, onTap: () => this.$emit('done') }, this.$slots.default())
      },
    }
    const Editor = {
      props: ['title'],
      emits: ['save-draft'],
      setup(props: { title: string }, { emit, expose }: WevuJsxContext) {
        const attrs = useAttrs()
        const confirm = () => emit('save-draft', props.title, false)
        expose({ confirm })
        return () => createVNode(Layout, { ...attrs, onDone: confirm }, {
          default: () => renderSlot(useSlots(), 'item', { label: props.title }),
        })
      },
    }
    const target = {}
    const node = normalizeJsxIsland.call(target, createVNode('component', {
      is: Editor,
      ref: exposed,
      id: 'panel',
      title: 'current',
      onSaveDraft: save,
    }, { item: ({ label }: { label: string }) => createVNode('h2', null, label) }), 'nested', islandAdapters)!
    expect(node).toMatchObject({
      tag: 'view',
      props: { id: 'panel' },
      children: [{ tag: 'text', children: [{ text: 'current' }] }],
    })
    expect(getCurrentSetupContext()).toBe(previous)
    runJsxIslandHandler(target, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: node.events } } })
    exposed.value!.confirm()
    expect(save.mock.calls).toEqual([['current', false], ['current', false]])
  })

  it.each([['my-title', 'col-1'], ['myTitle', 'col1']])('separates the root slot owner and passes %s and %s as declared props', (title, column) => {
    const Panel = {
      props: ['my-title', 'col-1'],
      setup(props: { myTitle: string, col1: string }, { slots, attrs }: WevuJsxContext) {
        return () => createVNode('view', attrs, [props.myTitle, props.col1, slots.default!()])
      },
    }
    const vnode = createVNode(Panel, { [title]: 'title', [column]: 'A', id: 'panel' }, {
      default: () => getCurrentSetupContext() ? 'wrong owner' : 'root',
    })
    const panel = normalizeJsxIsland.call({}, vnode, 'slot', islandAdapters)!
    expect(panel.props).toEqual({ id: 'panel' })
    expect(panel.children!.map(child => child.text)).toEqual(['title', 'A', 'root'])
  })

  it('projects named content to native slots and camelizes only serialized host props', () => {
    const raw = { 'is': 'my-card', 'scroll-y': false, 'data-item-id': 0, 'aria-label': 'card' }
    const node = normalizeJsxIsland.call({}, createVNode('component', raw, {
      _: 1,
      header: () => 'title',
      default: () => createVNode('span', null, 'body'),
      footer: () => createVNode(Fragment, null, createVNode('button', null, 'send')),
    }), 'card', islandAdapters)
    expect(node?.props).toEqual({ scrollY: false, dataItemId: 0, ariaLabel: 'card' })
    expect(raw['data-item-id']).toBe(0)
    expect(node?.children).toMatchObject([
      { tag: 'text', props: { slot: 'header' }, children: [{ text: 'title' }] },
      { tag: 'text', props: {}, children: [{ text: 'body' }] },
      { kind: 'fragment', children: [{ tag: 'button', props: { slot: 'footer' } }] },
    ])
  })

  it('reports actual island depth instead of silently dropping rendered leaves', () => {
    const root = createVNode(() => createVNode('view', null, createVNode(Fragment, null, 'last')))
    const render = (maxDepth: number) => normalizeJsxIsland.call({}, root, 'depth-id', { ...islandAdapters, maxDepth })
    expect(render(3)?.children?.[0]?.children).toEqual([{ kind: 'text', text: 'last', key: expect.any(Number) }])
    expect(() => render(2)).toThrow('JSX 动态岛 depth-id 节点深度 3 超出模板上限 2')
  })

  it.each([
    ['modelValue', true],
    ['modelValue', false],
    ['itemCount', true],
    ['itemCount', false],
  ] as const)('emits merged component listeners in declaration order (vue-jsx#43: %s, model first: %s)', (name, modelFirst) => {
    let current = 1
    const seen: number[][] = []
    const key = `onUpdate:${name}`
    const model = {
      [name]: current,
      [key]: (value: number) => {
        current = value
      },
    }
    const listener = { [key]: (value: number) => seen.push([value, current]) }
    const props = modelFirst ? mergeProps(model, listener) : mergeProps(listener, model)
    props[name === 'modelValue' ? 'modelModifiers' : `${name}Modifiers`] = { trim: true, number: true }
    const Input = (_: unknown, { emit }: WevuJsxContext) =>
      createVNode('button', { onClick: () => emit(`update:${name}`, ' 2 ') })
    const target = {}
    const node = normalizeJsxIsland.call(target, createVNode(Input, props), 'model', islandAdapters)!
    runJsxIslandHandler(target, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: node.events } } })
    expect(current).toBe(2)
    expect(seen).toEqual([[2, modelFirst ? 2 : 1]])
  })

  it('accepts serialized model events in a mounted computed island and refreshes its live callbacks', async () => {
    const initial = vi.fn()
    const app = createApp({
      data: () => ({ name: 'before' }),
      computed: {
        [WEVU_JSX_ISLAND_DATA_KEY](this: { name: string }) {
          const prior = this.name
          const panel = createVNode('user-panel', {
            'displayName': prior,
            'displayNameModifiers': { trim: true },
            'onUpdate:displayName': [
              (next: string) => { this.name = next },
              (next: string) => initial(prior, next),
            ],
          })
          return { card: normalizeJsxIsland.call(this, panel, 'card', islandAdapters)! }
        },
      },
    })
    const commits: Record<string, unknown>[] = []
    const runtime = app.mount({
      setData(payload) {
        commits.push(structuredClone(payload))
      },
    })
    try {
      const card = runtime.computed[WEVU_JSX_ISLAND_DATA_KEY].card
      expect(commits[0]).toMatchObject({ [WEVU_JSX_ISLAND_DATA_KEY]: { card } })
      expect(card.props).toEqual({ displayName: 'before', displayNameModifiers: { trim: true } })
      const dataset = { 'wv-jsx-handler': structuredClone(card.events) }
      for (const [type, detail] of [['update-displayname', ' next '], ['update:displayName', ' final ']]) {
        runJsxIslandHandler({ __wevu: runtime }, { type, detail, currentTarget: { dataset } })
        await nextTick()
      }
      expect(runtime.computed[WEVU_JSX_ISLAND_DATA_KEY].card.props?.displayName).toBe('final')
      expect(initial.mock.calls).toEqual([['before', 'next'], ['next', 'final']])
    }
    finally {
      runtime.unmount()
    }
  })

  it('keeps original listeners independent from lazy models, including false, zero, empty and null payloads', () => {
    const target = {}
    const input = vi.fn()
    const change = vi.fn()
    const update = vi.fn()
    const key = 'score'
    const node = normalizeJsxIsland.call(target, withDirectives(createVNode('input', {
      [`onUpdate:${key}`]: update,
      onInput: input,
      onChange: withModifiers(change, ['stop']),
    }), [[vModelText, 0, key, { trim: true, number: true, lazy: true }]]), 'lazy', islandAdapters)!
    expect(node.props).toEqual({ score: 0, value: 0 })
    expect(node.eventModes).toEqual({ change: 'catch' })
    const currentTarget = { dataset: { wvJsxHandler: node.events } }
    const typed = { type: 'input', currentTarget, detail: { value: 'ignored' } }
    runJsxIslandHandler(target, typed)
    expect(input).toHaveBeenCalledExactlyOnceWith(typed)
    expect(update).not.toHaveBeenCalled()
    for (const value of [' 3.5 ', ' x ', '', 0, false, null, undefined]) {
      const event = { type: 'change', currentTarget, detail: { value } }
      runJsxIslandHandler(target, event)
      expect(change).toHaveBeenLastCalledWith(event)
    }
    expect(update.mock.calls).toEqual([[3.5], ['x'], [''], [0], [false], [null], [undefined]])
    expect(Object.keys(node.events!).sort()).toEqual(['change', 'input'])
  })

  it('isolates two mounts backed by the same data object and retires each mount exactly once', () => {
    let next = 0
    const disposed: number[] = []
    const clicked: number[] = []
    const Counter = {
      setup() {
        const id = ++next
        onScopeDispose(() => disposed.push(id))
        return () => createVNode('button', { onTap: () => clicked.push(id) }, id)
      },
    }
    const app = createApp({
      data: {},
      computed: {
        [WEVU_JSX_ISLAND_DATA_KEY]() {
          return normalizeJsxIsland.call(this, createVNode(Counter), 'counter', islandAdapters)!
        },
      },
    })
    const first = app.mount()
    const second = app.mount()
    first.unmount()
    expect(disposed).toEqual([1])
    const node = second.computed[WEVU_JSX_ISLAND_DATA_KEY]
    runJsxIslandHandler(second.proxy, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: node.events } } })
    expect(clicked).toEqual([2])
    second.unmount()
    const outer = effectScope()
    const third = outer.run(() => app.mount())!
    outer.stop()
    expect(disposed).toEqual([1, 2])
    third.unmount()
    expect(disposed).toEqual([1, 2, 3])
  })

  it('preserves nested keyed setups, updates captured inputs and releases refs and effects on replacement or unmount', async () => {
    const mounts: string[] = []
    const stopped: string[] = []
    const seen: string[] = []
    const signal = ref(0)
    const editor = ref<{ edit: (value: string) => void } | null>(null)
    const Field = {
      props: ['label'],
      setup(props: { label: string }, { attrs, expose, slots }: WevuJsxContext) {
        const initial = props.label
        mounts.push(initial)
        const draft = ref('')
        const caption = computed(() => `${props.label}${attrs.suffix ?? ''}${draft.value}`)
        watchSyncEffect(() => seen.push(`${initial}:${signal.value}`))
        onScopeDispose(() => stopped.push(initial))
        expose({
          edit(value: string) {
            draft.value = value
          },
        })
        return () => createVNode('button', null, [caption.value, slots.hint?.()])
      },
    }
    const app = createApp({
      data: () => ({ rows: ['a', 'b'], decorated: true }),
      computed: {
        [WEVU_JSX_ISLAND_DATA_KEY](this: { rows: string[], decorated: boolean }) {
          const rows = this.rows.map((key, index) => createVNode(Fragment, { key }, [
            createVNode(Field, {
              key: 'local',
              label: `${key}${index}`,
              ref: key === 'a' ? editor : null,
              ...this.decorated ? { suffix: ':' } : {},
            }, this.decorated ? { hint: () => '!' } : {}),
          ]))
          return normalizeJsxIsland.call(this, rows, 'editor', islandAdapters)!
        },
      },
    })
    const runtime = app.mount({ setData() {} })
    const rows = () => runtime.computed[WEVU_JSX_ISLAND_DATA_KEY].children!.map(row => row.children![0]!.children!.map(text => text.text).join(''))
    try {
      expect(rows()).toEqual(['a0:!', 'b1:!'])
      const exposed = editor.value!
      exposed.edit('draft')
      runtime.state.rows = ['b', 'a', 'c']
      runtime.state.decorated = false
      await nextTick()
      expect(rows()).toEqual(['b0', 'a1draft', 'c2'])
      expect(editor.value).toBe(exposed)
      expect(mounts).toEqual(['a0', 'b1', 'c2'])
      runtime.state.rows = ['b']
      await nextTick()
      expect(rows()).toEqual(['b0'])
      expect(editor.value).toBeNull()
      expect(stopped.sort()).toEqual(['a0', 'c2'])
      seen.length = 0
      signal.value++
      expect(seen).toEqual(['b1:1'])
      runtime.state.rows = ['a']
      await nextTick()
      expect(rows()).toEqual(['a0'])
      expect(editor.value).not.toBe(exposed)
    }
    finally {
      runtime.unmount()
    }
    expect(editor.value).toBeNull()
    expect(stopped).toEqual(['a0', 'c2', 'b1', 'a0'])
    seen.length = 0
    signal.value++
    expect(seen).toEqual([])
  })

  it('keeps queued taps and once modifiers on their original keyed nodes and rejects retired datasets', () => {
    const target = {}
    const taps: (number | string)[] = []
    const list = (ids: (number | string)[]) => normalizeJsxIsland.call(target, ids.map(key =>
      createVNode('button', { key, onTapOnce: () => taps.push(key) })), 'list', islandAdapters)!.children!
    const tap = (events: unknown) => runJsxIslandHandler(target, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: events } } })
    const before = list([1, '1'])
    tap(before[0]!.events)
    const after = list(['1', 1])
    expect(after.map(row => row.key)).toEqual([before[1]!.key, before[0]!.key])
    tap(after[1]!.events)
    tap(before[1]!.events)
    list([])
    const added = list([1])
    tap(before[0]!.events)
    expect(taps).toEqual([1, '1'])
    tap(added[0]!.events)
    expect(taps).toEqual([1, '1', 1])
  })

  it.each([
    [
      'functional component',
      (props: { id: string }, { emit }: WevuJsxContext) =>
        createVNode('button', { onTap: () => emit('pick', props.id) }, props.id),
    ],
    [
      'object component',
      {
        props: { id: String },
        emits: ['pick'],
        setup(props: { id: string }, { emit }: WevuJsxContext) {
          return () => createVNode('button', { onTap: () => emit('pick', props.id) }, props.id)
        },
      },
    ],
  ] as const)('preserves local %s onPickOnce across keyed reorder and resets after unmount/remount', (_kind, Picker) => {
    const target = {}
    const picked: string[] = []
    const renderList = (ids: string[]) => normalizeJsxIsland.call(
      target,
      ids.map(id => createVNode(Picker as any, { key: id, id, onPickOnce: (value: string) => picked.push(value) })),
      'local-once',
      islandAdapters,
    )!.children!
    const tap = (events: unknown) => runJsxIslandHandler(target, {
      type: 'tap',
      currentTarget: { dataset: { wvJsxHandler: events } },
    })

    // 首次挂载：触发 a 一次，再次触发不重复回调
    const initial = renderList(['a', 'b'])
    tap(initial[0]!.events)
    tap(initial[0]!.events)
    expect(picked).toEqual(['a'])

    // 同 key 重排：a 保留已触发状态不重复触发；b 首次触发仅回调一次
    const reordered = renderList(['b', 'a'])
    expect(reordered.map(row => row.key)).toEqual([initial[1]!.key, initial[0]!.key])
    tap(reordered[1]!.events)
    tap(reordered[0]!.events)
    tap(reordered[0]!.events)
    expect(picked).toEqual(['a', 'b'])

    // 卸载后再挂载同 key：重置 once 状态，可再次触发一次
    renderList([])
    const remounted = renderList(['a'])
    tap(remounted[0]!.events)
    tap(remounted[0]!.events)
    expect(picked).toEqual(['a', 'b', 'a'])
  })

  it('keeps sibling lists and the following unkeyed editor in separate identity scopes', () => {
    let mounts = 0
    const Row = {
      setup() {
        const id = ++mounts
        return () => createVNode('text', null, id)
      },
    }
    const owner = {}
    const list = (ids: string[]) => normalizeJsxIsland.call(owner, createVNode('view', null, [
      ids.map(key => createVNode(Row, { key })),
      [createVNode(Row, { key: 'a' })],
      createVNode(Row),
    ]), 'groups', islandAdapters)!.children!.map(row => row.children![0]!.text)
    expect(list(['a'])).toEqual(['1', '2', '3'])
    expect(list(['b', 'a'])).toEqual(['4', '1', '2', '3'])
    expect(list([])).toEqual(['2', '3'])
  })

  it('publishes matching nodes and listeners even when an old exposed ref throws on removal', () => {
    const owner = {}
    const tap = vi.fn()
    const badRef = (value: unknown) => {
      if (value === null) {
        throw new Error('detach failed')
      }
    }
    const Button = {
      setup(_: unknown, { expose }: WevuJsxContext) {
        expose({})
        return () => createVNode('button')
      },
    }
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      normalizeJsxIsland.call(owner, [createVNode(Button, { ref: badRef })], 'ref', islandAdapters)
      const next = normalizeJsxIsland.call(owner, [createVNode('button', { onTap: tap }, 'new')], 'ref', islandAdapters)!.children![0]!
      expect(next.children![0]!.text).toBe('new')
      runJsxIslandHandler(owner, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: next.events } } })
      expect(tap).toHaveBeenCalledOnce()
      expect(report).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'detach failed' }))
    }
    finally {
      report.mockRestore()
    }
  })

  it('keeps the last successful event table and drops tentative setup effects after a render failure', () => {
    const owner = {}
    const release = vi.fn(() => {
      throw new Error('cleanup failed')
    })
    const tapped = vi.fn()
    const seen: string[] = []
    const Row = {
      props: ['label'],
      setup(props: { label: string }, { slots, emit, attrs }: WevuJsxContext) {
        watchSyncEffect(() => seen.push(props.label))
        return () => createVNode('button', { onTap: () => emit('pick', props.label, attrs.id, slots.default!()[0]) })
      },
    }
    const row = (value: string) => createVNode(Row, {
      label: value,
      id: value,
      onPick: (...args: string[]) => tapped(value, ...args),
    }, () => [value])
    const saved = normalizeJsxIsland.call(owner, [row('ready')], 'one', islandAdapters)!.children![0]!
    const Broken = {
      setup() {
        onScopeDispose(release)
        return () => {
          throw new Error('broken render')
        }
      },
    }
    expect(() => normalizeJsxIsland.call(owner, [row('pending'), createVNode(Broken)], 'one', islandAdapters)).toThrow('broken render')
    expect(release).toHaveBeenCalledOnce()
    runJsxIslandHandler(owner, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: saved.events } } })
    expect(tapped).toHaveBeenCalledExactlyOnceWith('ready', 'ready', 'ready', 'ready')
    expect(seen).toEqual(['ready'])
    normalizeJsxIsland.call(owner, [row('next')], 'one', islandAdapters)
    expect(seen).toEqual(['ready', 'next'])
  })

  it('dispatches a multi-event dataset by host type without cross-firing listeners', () => {
    const target = {}
    const calls: unknown[] = []
    const panel = createVNode('article-card', {
      'onScroll': () => calls.push('scroll'),
      'onScrollToUpper': () => calls.push('top'),
      'onLongPress': () => calls.push('long'),
      'onDblclick': () => calls.push('dbl'),
      'onClick': () => calls.push('click'),
      'onSaveDraftOnce': () => calls.push('draft'),
      'onUpdate:modelValue': (value: unknown) => calls.push(value),
    })
    const node = normalizeJsxIsland.call(target, panel, 'many', islandAdapters)!
    const currentTarget = { dataset: { wvJsxHandler: structuredClone(node.events) } }
    for (const type of ['scrollToUpper', 'scroll', 'longTap', 'longpress', 'tap', 'save-draft', 'save-draft', 'no-match', 'update-modelvalue']) {
      runJsxIslandHandler(target, { type, currentTarget, detail: { value: false } })
    }
    expect(calls).toEqual(['top', 'scroll', 'long', 'long', 'dbl', 'click', 'draft', { value: false }])
  })

  it('preserves stop and capture binding modes while applying key, self and prevent guards in order', () => {
    const target = {}
    const calls: string[] = []
    const handler = withKeys(withModifiers(() => calls.push('key'), ['self', 'stop', 'prevent']), ['esc', 'left'])
    const node = normalizeJsxIsland.call(target, createVNode('input', {
      onKeyupCapture: handler,
      onClickCapture: () => calls.push('tap'),
      catchTouchStart: () => calls.push('start'),
      captureBindTouchEnd: () => calls.push('end'),
      captureCatchTouchMove: () => calls.push('move'),
      onFocus: withModifiers(() => calls.push('focus'), ['stop']),
    }), 'keys', islandAdapters)!
    expect(node.eventModes).toEqual({
      keyup: 'capture-catch',
      tap: 'capture-bind',
      touchstart: 'catch',
      touchend: 'capture-bind',
      touchmove: 'capture-catch',
      focus: 'catch',
    })
    const event = {
      type: 'keyup',
      currentTarget: { id: 'current', dataset: { wvJsxHandler: node.events } },
      target: { id: 'current' },
      stopPropagation: () => calls.push('stop'),
      preventDefault: () => calls.push('prevent'),
    }
    runJsxIslandHandler(target, { ...event, key: 'Escape', target: { id: 'child' } })
    runJsxIslandHandler(target, { ...event, key: 'Enter' })
    runJsxIslandHandler(target, { ...event, key: 'Escape' })
    runJsxIslandHandler(target, { ...event, detail: { key: 'ArrowLeft' } })
    expect(calls).toEqual(['stop', 'prevent', 'key', 'stop', 'prevent', 'key'])
  })

  it.each([
    ['vModelText', vModelText, 'input', { value: 'next' }],
    ['vModelDynamic', vModelDynamic, 'input', { value: 'typed' }],
    ['vModelCheckbox', vModelCheckbox, 'change', { value: true }],
    ['vModelRadio', vModelRadio, 'change', { value: 'radio' }],
    ['vModelSelect', vModelSelect, 'change', { value: 'select' }],
  ] as const)('maps %s to its host event without serializing updater', (_name, directive, eventName, detail) => {
    const update = vi.fn()
    const target = {}
    const node = normalizeJsxIsland.call(target, withDirectives(
      createVNode('input', { 'onUpdate:modelValue': update }),
      [[directive, detail.value]],
    ), 'i6', islandAdapters)!

    expect(node.events?.[eventName]).toMatch(/^i6:\d+$/)
    expect(JSON.stringify(node)).not.toContain('function')
    runJsxIslandHandler(target, {
      detail,
      currentTarget: { dataset: { wvJsxHandler: node.events?.[eventName] } },
    })
    expect(update).toHaveBeenCalledWith(detail.value)
  })

  it.each([
    ['input', 'checkbox'],
    ['input', 'radio'],
    ['select', undefined],
  ])('dispatches named models on change for %s type %s', (tag, type) => {
    let selected = 'first'
    const target = {}
    const vnode = withDirectives(createVNode(tag, {
      'type': type,
      'selected': selected,
      'onUpdate:selected': (value: string) => { selected = value },
    }), [[vModelDynamic, selected, 'selected']])
    const node = normalizeJsxIsland.call(target, vnode, 'select', islandAdapters)!
    runJsxIslandHandler(target, {
      currentTarget: { dataset: { wvJsxHandler: node.events?.change } },
      detail: { value: 'next' },
    })
    expect(selected).toBe('next')
  })

  it('dispatches Vue click handlers through the native tap dataset', () => {
    const target = {}
    const click = vi.fn()
    const button = normalizeJsxIsland.call(target, createVNode('button', { onClick: click }), 'i2', islandAdapters)!
    runJsxIslandHandler(target, { currentTarget: { dataset: { wvJsxHandler: button.events?.tap } } })
    expect(click).toHaveBeenCalledOnce()
  })

  it('uses the runtime proxy as handler this and ignores invalid event payloads', () => {
    const target: any = { __wevu: { proxy: { value: 3 } } }
    const handler = vi.fn(function (this: any) {
      return this.value
    })
    const node = normalizeJsxIsland.call(target, createVNode('button', { onTap: handler }), 'i7', islandAdapters)!

    expect(runJsxIslandHandler(target, {
      target: { dataset: { wvJsxHandler: node.events?.tap } },
    })).toBe(3)
    expect(runJsxIslandHandler(target, {})).toBeUndefined()
    expect(runJsxIslandHandler(target, {
      currentTarget: { dataset: { wvJsxHandler: 'missing' } },
    })).toBeUndefined()
  })

  it('treats function defaults on union Function props as values rather than factories', () => {
    const fallbackFn = vi.fn(() => 'from-fn')
    const factoryFn = vi.fn(() => ({ label: 'from-factory' }))
    let received: Record<string, unknown> | undefined
    const Target = {
      props: {
        handler: {
          type: [Function, String],
          default: fallbackFn,
        },
        data: {
          type: [Object, String],
          default: factoryFn,
        },
      },
      setup(props: Record<string, unknown>) {
        received = { ...props }
        return () => createVNode('view', null, String(typeof props.handler))
      },
    }

    const node = normalizeJsxIsland.call({}, createVNode(Target), 'fn-union', islandAdapters)!
    expect(node.children?.[0]?.text).toBe('function')
    expect(received?.handler).toBe(fallbackFn)
    expect(fallbackFn).not.toHaveBeenCalled()
    expect(received?.data).toEqual({ label: 'from-factory' })
    expect(factoryFn).toHaveBeenCalledOnce()
  })

  it('warns once without rendering slot content when a functional component accesses default slot on context directly', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const LegacyCard = (_props: Record<string, unknown>, slots: any) =>
        createVNode('view', null, slots.default?.())

      const target = {}
      const first = normalizeJsxIsland.call(
        target,
        createVNode(LegacyCard, null, { default: () => createTextVNode('legacy-body') }),
        'legacy-default',
        islandAdapters,
      )!
      const second = normalizeJsxIsland.call(
        target,
        createVNode(LegacyCard, null, { default: () => createTextVNode('legacy-body-2') }),
        'legacy-default',
        islandAdapters,
      )!

      expect(first.children).toEqual([])
      expect(second.children).toEqual([])
      expect(warnSpy).toHaveBeenCalledOnce()
      expect(warnSpy.mock.calls[0]?.[0]).toContain('LegacyCard')
      expect(warnSpy.mock.calls[0]?.[0]).toContain('default')
      expect(warnSpy.mock.calls[0]?.[0]).toContain('(props, { slots }) => slots.default()')
    }
    finally {
      warnSpy.mockRestore()
    }
  })

  it('warns when a functional component accesses a named slot or empty default slot on context directly', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const LegacyNamed = (_props: Record<string, unknown>, slots: any) =>
        createVNode('view', null, slots.header?.())
      const LegacyEmptyDefault = (_props: Record<string, unknown>, slots: any) =>
        createVNode('view', null, slots.default?.())

      const namedNode = normalizeJsxIsland.call(
        {},
        createVNode(LegacyNamed, null, { header: () => createTextVNode('legacy-header') }),
        'legacy-named',
        islandAdapters,
      )!
      const emptyNode = normalizeJsxIsland.call(
        {},
        createVNode(LegacyEmptyDefault),
        'legacy-empty-default',
        islandAdapters,
      )!

      expect(namedNode.children).toEqual([])
      expect(emptyNode.children).toEqual([])
      expect(warnSpy).toHaveBeenCalledTimes(2)
      expect(warnSpy.mock.calls[0]?.[0]).toContain('LegacyNamed')
      expect(warnSpy.mock.calls[0]?.[0]).toContain('header')
      expect(warnSpy.mock.calls[0]?.[0]).toContain('(props, { slots }) => slots.header()')
      expect(warnSpy.mock.calls[1]?.[0]).toContain('LegacyEmptyDefault')
      expect(warnSpy.mock.calls[1]?.[0]).toContain('default')
    }
    finally {
      warnSpy.mockRestore()
    }
  })

  it('renders Vue 3 SetupContext functional components without emitting migration warnings', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const DestructuredPanel = (_props: Record<string, unknown>, { slots }: WevuJsxContext) =>
        createVNode('view', null, slots.default?.())
      const ContextPanel = (_props: Record<string, unknown>, ctx: WevuJsxContext) =>
        createVNode('view', null, [ctx.slots.header?.(), ctx.slots.default?.()])

      const node = normalizeJsxIsland.call({}, [
        createVNode(DestructuredPanel, null, { default: () => createTextVNode('vue3-destructured') }),
        createVNode(ContextPanel, null, {
          header: () => createTextVNode('vue3-header'),
          default: () => createTextVNode('vue3-ctx'),
        }),
      ], 'vue3-functional', islandAdapters)!

      expect(node.children?.map(child => child.children?.map(leaf => leaf.text))).toEqual([
        ['vue3-destructured'],
        ['vue3-header', 'vue3-ctx'],
      ])
      expect(warnSpy).not.toHaveBeenCalled()
    }
    finally {
      warnSpy.mockRestore()
    }
  })
})
