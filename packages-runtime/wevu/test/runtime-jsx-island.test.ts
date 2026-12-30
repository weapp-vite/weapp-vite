import { WEVU_JSX_ISLAND_HANDLER_MAP_KEY } from '@weapp-core/constants'
import { describe, expect, it, vi } from 'vitest'
import { reactive, ref } from '../src/reactivity'
import {
  createCommentVNode,
  createTextVNode,
  createVNode,
  Fragment,
  guardReactiveProps,
  mergeProps,
  normalizeJsxIsland,
  normalizeProps,
  normalizeSlots,
  normalizeVNode,
  renderList,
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
} from '../src/runtime/jsxIsland'
import { normalizeClass, normalizeStyle } from '../src/runtime/template'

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
    expect(node.children).toEqual([{ kind: 'text', text: '0' }, { kind: 'text', text: ' items' }])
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
    const Panel = (props: Record<string, any>, children: unknown) => createVNode(
      'view',
      { id: props.id },
      [props.title, children],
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
    const Panel = (_props: unknown, slots: { header?: () => string, default: (name: string) => unknown }) =>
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
})
