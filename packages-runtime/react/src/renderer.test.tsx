import type { HostProps, SerializedHostNode } from './types'
import { createElement, startTransition, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Button, createNativeComponent, Slot, Text, View } from './components'
import { createReactMiniProgramRoot } from './renderer'

function findNode(nodes: SerializedHostNode[], predicate: (node: SerializedHostNode) => boolean): SerializedHostNode | undefined {
  for (const node of nodes) {
    if (predicate(node)) {
      return node
    }
    const nested = node.cn ? findNode(node.cn, predicate) : undefined
    if (nested) {
      return nested
    }
  }
  return undefined
}

describe('react runtime spike renderer', () => {
  it('represents native component bridges and default slots as host nodes', () => {
    const NativeCard = createNativeComponent<{ label: string }>('native-card')
    const root = createReactMiniProgramRoot({ setData() {} })

    root.render(
      <NativeCard label="from-react">
        <Slot />
      </NativeCard>,
    )

    expect(root.getSnapshot().cn).toMatchObject([{
      cn: [{ nn: 'slot' }],
      nn: 'native-card',
    }])
  })

  it('rejects empty native component bridge names', () => {
    expect(() => createNativeComponent('')).toThrow('non-empty string')
  })

  it('renders hooks and routes host events into path-level setData updates', () => {
    const calls: Record<string, unknown>[] = []

    function Counter() {
      const [count, setCount] = useState(0)
      return (
        <View className="counter" style={{ opacity: 0.8, paddingTop: 12 }}>
          <Text id="value">{`count:${count}`}</Text>
          <Button id="increment" onTap={() => setCount(value => value + 1)}>increment</Button>
        </View>
      )
    }

    const root = createReactMiniProgramRoot({
      setData(payload) {
        calls.push(payload)
      },
    })

    root.render(createElement(Counter))

    expect(calls).toHaveLength(1)
    expect(calls[0]).toHaveProperty('root')
    const initial = root.getSnapshot()
    const button = findNode(initial.cn, node => node.p?.id === 'increment')
    expect(button?.sid).toBeTruthy()
    expect(initial.cn[0]?.cl).toBe('counter')
    expect(initial.cn[0]?.st).toContain('padding-top:12px')

    root.dispatchEvent({
      currentTarget: {
        dataset: {
          sid: button!.sid,
        },
      },
      type: 'tap',
    })

    expect(calls).toHaveLength(2)
    const updateKeys = Object.keys(calls[1]!)
    expect(updateKeys).toHaveLength(1)
    expect(updateKeys[0]).toMatch(/^root\.cn\[0\]\.cn\[0\]\.cn\[0\]$/)
    expect(JSON.stringify(calls[1])).toContain('count:1')
  })

  it('replaces the nearest child array for keyed list structure changes', () => {
    const calls: Record<string, unknown>[] = []

    function List() {
      const [items, setItems] = useState(['a', 'b'])
      return (
        <View>
          {items.map(item => <Text key={item}>{item}</Text>)}
          <Button id="append" onTap={() => setItems(previous => [...previous, 'c'])}>append</Button>
        </View>
      )
    }

    const root = createReactMiniProgramRoot({
      setData(payload) {
        calls.push(payload)
      },
    })

    root.render(createElement(List))
    const button = findNode(root.getSnapshot().cn, node => node.p?.id === 'append')
    root.dispatchEvent({
      currentTarget: {
        dataset: {
          sid: button!.sid,
        },
      },
      type: 'tap',
    })

    expect(calls).toHaveLength(2)
    expect(Object.keys(calls[1]!)).toEqual(['root.cn[0].cn'])
    expect(JSON.stringify(calls[1])).toContain('"v":"c"')

    root.unmount()
    expect(calls.at(-1)).toEqual({ 'root.cn': [] })
  })

  it('commits transition updates without requiring a host view transition', async () => {
    function Counter() {
      const [count, setCount] = useState(0)
      return (
        <View>
          <Text>{`count:${count}`}</Text>
          <Button id="transition" onTap={() => startTransition(() => setCount(value => value + 1))}>increment</Button>
        </View>
      )
    }

    const root = createReactMiniProgramRoot({ setData() {} })
    try {
      root.render(<Counter />)
      const button = findNode(root.getSnapshot().cn, node => node.p?.id === 'transition')
      root.dispatchEvent({ currentTarget: { dataset: { sid: button!.sid } }, type: 'tap' })

      await expect.poll(() => findNode(root.getSnapshot().cn, node => node.v === 'count:1')).toBeDefined()
    }
    finally {
      root.unmount()
    }
  })

  it('supports keyed insertion before an existing host child', () => {
    const calls: Record<string, unknown>[] = []

    function List() {
      const [items, setItems] = useState(['b', 'c'])
      return (
        <View>
          {items.map(item => <Text key={item}>{item}</Text>)}
          <Button id="prepend" onTap={() => setItems(previous => ['a', ...previous])}>prepend</Button>
        </View>
      )
    }

    const root = createReactMiniProgramRoot({
      setData(payload) {
        calls.push(payload)
      },
    })

    root.render(createElement(List))
    const button = findNode(root.getSnapshot().cn, node => node.p?.id === 'prepend')
    root.dispatchEvent({
      currentTarget: {
        dataset: {
          sid: button!.sid,
        },
      },
      type: 'tap',
    })

    expect(Object.keys(calls[1]!)).toEqual(['root.cn[0].cn'])
    expect((calls[1]!['root.cn[0].cn'] as SerializedHostNode[])[0]?.cn?.[0]?.v).toBe('a')
  })

  it.each(['element', 'root fragment'])('keeps keyed state and sibling order under a %s', (parent) => {
    const calls: Record<string, unknown>[] = []
    const root = createReactMiniProgramRoot({ setData: payload => calls.push(payload) })

    function Row({ id }: { id: string }) {
      const [count, setCount] = useState(0)
      return <Button id={id} onTap={() => setCount(value => value + 1)}>{String(count)}</Button>
    }
    function render(ids: string[]) {
      const list = (
        <>
          {ids.map(id => <Row key={id} id={id} />)}
          <Text id="solo" />
        </>
      )
      root.render(parent === 'element' ? <View>{list}</View> : list)
    }
    function children() {
      const { cn } = root.getSnapshot()
      return parent === 'element' ? cn[0]!.cn! : cn
    }

    render(['a', 'b', 'c'])
    const sid = children()[1]!.sid
    const tap = (targetSid: string) => root.dispatchEvent({ currentTarget: { dataset: { sid: targetSid } }, type: 'tap' })
    tap(children()[0]!.sid)
    tap(sid)
    const [a, b, c, solo] = children()
    expect(a?.cn?.[0]?.v).toBe('1')

    render(['c', 'b', 'a'])
    expect(children()).toEqual([c, b, a, solo])
    expect(calls.at(-1)).toEqual({ [parent === 'element' ? 'root.cn[0].cn' : 'root.cn']: [c, b, a, solo] })
    tap(sid)
    expect(children()[1]?.cn?.[0]?.v).toBe('2')

    render(['c', 'a'])
    expect(children()).toEqual([c, a, solo])
    render(['c', 'b', 'a'])
    const [nextC, nextB, nextA, nextSolo] = children()
    expect([nextC, nextA, nextSolo]).toEqual([c, a, solo])
    expect(nextB?.sid).not.toBe(sid)
    expect(nextB).toMatchObject({ p: { id: 'b' }, cn: [{ v: '0' }] })
    root.unmount()
  })

  it('persists only compiled binding fields in static template mode', () => {
    const calls: Record<string, unknown>[] = []

    function Counter() {
      const [count, setCount] = useState(0)
      return createElement('view', {
        __bindingFields: 'className',
        __slot: 's0',
        className: `count-${count}`,
      } satisfies HostProps, createElement('text', {
        __bindingFields: 'text',
        __slot: 's1',
      } satisfies HostProps, `count:${count}`), createElement('button', {
        __slot: 's2',
        onTap: () => setCount(value => value + 1),
      } satisfies HostProps, 'increment'))
    }

    const root = createReactMiniProgramRoot({
      setData(payload) {
        calls.push(payload)
      },
    }, { renderMode: 'static-bindings' })

    root.render(createElement(Counter))
    expect(calls[0]).toEqual({
      slots: {
        s0: { className: 'count-0' },
        s1: { text: 'count:0' },
      },
    })

    root.dispatchEvent({
      currentTarget: {
        dataset: {
          sid: 's2',
        },
      },
      type: 'tap',
    })

    expect(calls).toHaveLength(2)
    expect(calls[1]).toEqual({
      'slots.s0.className': 'count-1',
      'slots.s1.text': 'count:1',
    })
  })

  it('rejects runtime structure changes in static template mode', () => {
    function Conditional() {
      const [visible, setVisible] = useState(true)
      return createElement('view', { __slot: 's0' } satisfies HostProps, createElement('button', {
        __slot: 's1',
        onTap: () => setVisible(false),
      } satisfies HostProps, 'hide'), visible
        ? createElement('text', { __slot: 's2' } satisfies HostProps, 'visible')
        : null)
    }

    const root = createReactMiniProgramRoot({
      setData() {},
    }, { renderMode: 'static-bindings' })
    root.render(createElement(Conditional))

    expect(() => root.dispatchEvent({
      currentTarget: {
        dataset: {
          sid: 's1',
        },
      },
      type: 'tap',
    })).toThrow('需要切换 dynamic island fallback')
  })
})
