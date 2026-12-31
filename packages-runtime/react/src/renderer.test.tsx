import type { HostEventHandler, HostProps, MiniProgramEventLike, MiniProgramPageAdapter, SerializedHostNode } from './types'
import { execFile } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME, WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME } from '@weapp-core/constants'
import { createElement, startTransition, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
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
  it('installs missing static tap phase bridges on a legacy page adapter', () => {
    const calls: string[] = []
    const adapter: MiniProgramPageAdapter = { setData() {} }
    const root = createReactMiniProgramRoot(adapter, { renderMode: 'static-bindings' })
    root.render(createElement('view', {
      __slot: 's0',
      id: 'target',
      onTapCapture: () => calls.push('capture'),
      onTap: () => calls.push('bubble'),
    }))
    const target = findNode(root.getSnapshot().cn, node => node.p?.id === 'target')!
    const event: MiniProgramEventLike = {
      currentTarget: { dataset: { sid: target.sid } },
      target: { dataset: { sid: target.sid } },
      type: 'tap',
    }

    const capture = Reflect.get(adapter, WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME) as (event: MiniProgramEventLike) => void
    const bubble = Reflect.get(adapter, WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME) as (event: MiniProgramEventLike) => void
    expect(capture).toBeTypeOf('function')
    expect(bubble).toBeTypeOf('function')
    capture(event)
    bubble(event)

    expect(calls).toEqual(['capture', 'bubble'])
    root.unmount()
    expect(Reflect.get(adapter, WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME)).toBeUndefined()
    expect(Reflect.get(adapter, WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME)).toBeUndefined()
  })

  it('dispatches separate native bridge tap phases without relying on native event identity', () => {
    const calls: string[] = []
    const Card = createNativeComponent('native-card')
    const root = createReactMiniProgramRoot({ setData() {} })
    root.render(
      <View
        id="outer"
        onTapCapture={() => calls.push('outer-capture')}
        onTap={() => calls.push('outer-bubble')}
      >
        <Card
          id="card"
          onTapCapture={() => calls.push('card-capture')}
          onTap={() => calls.push('card-bubble')}
        />
      </View>,
    )
    const card = findNode(root.getSnapshot().cn, node => node.p?.id === 'card')!
    const receiver = { dataset: { sid: card.sid, reactTapOwner: card.sid } }
    const target = { dataset: { sid: card.sid, reactTapOwner: card.sid } }

    // Native capture and bubble forwarding can construct distinct event objects
    // with identical public data. The explicit phase controls dispatch behavior.
    root.dispatchEvent({ currentTarget: receiver, detail: { value: 'same' }, target, type: 'tap' }, 'capture')
    root.dispatchEvent({ currentTarget: receiver, detail: { value: 'same' }, target, type: 'tap' }, 'bubble')
    expect(calls).toEqual(['outer-capture', 'card-capture', 'card-bubble', 'outer-bubble'])

    calls.length = 0
    root.dispatchEvent({ currentTarget: receiver, detail: { value: 'capture-only' }, target, type: 'tap' }, 'capture')
    expect(calls).toEqual(['outer-capture', 'card-capture'])

    calls.length = 0
    root.dispatchEvent({ currentTarget: receiver, detail: { value: 'direct' }, target, type: 'tap' }, 'bubble')
    expect(calls).toEqual(['card-bubble', 'outer-bubble'])

    calls.length = 0
    root.render(
      <View id="outer" onTap={() => calls.push('outer-bubble')}>
        <Card id="capture-only" onTapCapture={() => calls.push('card-capture')} />
      </View>,
    )
    const captureOnlyCard = findNode(root.getSnapshot().cn, node => node.p?.id === 'capture-only')!
    const captureOnlyReceiver = { dataset: { sid: captureOnlyCard.sid, reactTapOwner: captureOnlyCard.sid } }
    root.dispatchEvent({ currentTarget: captureOnlyReceiver, target: { dataset: { sid: captureOnlyCard.sid } }, type: 'tap' })
    expect(calls).toEqual(['card-capture', 'outer-bubble'])
    root.unmount()
  })

  it('routes capture and bubble callbacks to their nearest React listener independently', () => {
    const calls: string[] = []
    const Card = createNativeComponent('native-card')
    const root = createReactMiniProgramRoot({ setData() {} })
    root.render(
      <View
        id="outer"
        onTap={() => calls.push('outer-bubble')}
      >
        <View
          id="middle"
          onTap={() => calls.push('middle-bubble')}
        >
          <Card id="capture-only" onTapCapture={() => calls.push('capture-only')} />
        </View>
      </View>,
    )
    const outer = findNode(root.getSnapshot().cn, node => node.p?.id === 'outer')!
    const middle = findNode(root.getSnapshot().cn, node => node.p?.id === 'middle')!
    const card = findNode(root.getSnapshot().cn, node => node.p?.id === 'capture-only')!
    const target = { dataset: { sid: card.sid, reactTapOwner: card.sid } }

    root.dispatchEvent({
      currentTarget: { dataset: { sid: card.sid, reactTapOwner: card.sid } },
      mark: { reactTapOwner: card.sid },
      target,
      type: 'tap',
    }, 'capture')
    root.dispatchEvent({
      currentTarget: { dataset: { sid: middle.sid } },
      mark: { reactTapOwner: card.sid },
      target,
      type: 'tap',
    }, 'bubble')
    root.dispatchEvent({
      currentTarget: { dataset: { sid: outer.sid } },
      mark: { reactTapOwner: card.sid },
      target,
      type: 'tap',
    }, 'bubble')

    expect(calls).toEqual(['capture-only', 'middle-bubble', 'outer-bubble'])
    root.unmount()
  })

  it('keeps static tap ownership local to each root and accepts non-bubbling native taps', () => {
    const calls: string[] = []
    const Card = createNativeComponent('native-card')
    const createRoot = (name: string) => {
      const root = createReactMiniProgramRoot({ setData() {} }, { renderMode: 'static-bindings' })
      root.render(createElement('view', { __slot: 's0', onTap: () => calls.push(`${name}:outer`) }, createElement(Card, {
        __slot: 's1',
        onTap: () => calls.push(`${name}:native`),
      })))
      return root
    }
    const first = createRoot('first')
    const second = createRoot('second')
    const inner = { dataset: { sid: 's1', reactTapOwner: 's1' } }
    const outer = { dataset: { sid: 's0' } }
    first.dispatchEvent({ currentTarget: inner, target: inner, type: 'tap' })
    expect(calls).toEqual(['first:native', 'first:outer'])
    first.dispatchEvent({ currentTarget: outer, target: inner, type: 'tap' })
    expect(calls).toEqual(['first:native', 'first:outer'])
    first.unmount()

    // WeChat marks also identify the closest receiver for opaque native targets.
    const opaque = { mark: { reactTapOwner: 's1' }, target: { dataset: {} }, type: 'tap' }
    second.dispatchEvent({ ...opaque, currentTarget: inner })
    second.dispatchEvent({ ...opaque, currentTarget: outer })
    expect(calls).toEqual(['first:native', 'first:outer', 'second:native', 'second:outer'])
    second.unmount()
  })

  it('dispatches a delegated tap from the original target, not the binding', () => {
    const calls: string[] = []
    let tapped = ''
    const handle = (phase: string): HostEventHandler => (event) => {
      expect(event.target).toMatchObject({ props: { id: tapped } })
      expect(event.currentTarget).toMatchObject({ props: { id: phase === 'capture' ? 'outer' : phase } })
      calls.push(phase)
    }
    const root = createReactMiniProgramRoot({ setData() {} })
    function Removable() {
      const [visible, setVisible] = useState(true)
      const remove: HostEventHandler = (event) => {
        calls.push('remove')
        event.stopPropagation()
        setVisible(false)
      }
      return visible ? <Text id="remove" onTap={remove} /> : null
    }
    const stop: HostEventHandler = (event) => {
      calls.push('stopped')
      event.stopPropagation()
    }
    root.render(
      <View id="outer" onTap={handle('outer')} onTapCapture={handle('capture')}>
        <Button id="inner" onTap={handle('inner')}><Text id="label">tap</Text></Button>
        <Text id="sibling" onTapCapture={stop} />
        <Removable />
      </View>,
    )
    const nodes = root.getSnapshot().cn
    const currentTarget = { dataset: { sid: nodes[0]!.sid } }
    const tap = (id: string) => {
      tapped = id
      root.dispatchEvent({
        currentTarget,
        target: { dataset: { sid: findNode(nodes, node => node.p?.id === id)!.sid } },
        type: 'tap',
      })
    }
    tap('label')
    tap('label')
    tap('sibling')
    expect(calls).toEqual(['capture', 'inner', 'outer', 'capture', 'inner', 'outer', 'capture', 'stopped'])
    tap('remove')
    expect(findNode(root.getSnapshot().cn, node => node.p?.id === 'remove')).toBeUndefined()
    expect(calls.slice(8)).toEqual(['capture', 'remove'])
    root.unmount()
    tap('label')
    expect(calls).toHaveLength(10)
  })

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

  it('keeps static text bindings updating when the text becomes empty and back', async () => {
    const calls: Array<Record<string, unknown>> = []
    let setText!: (text: string) => void
    function Message() {
      const [text, update] = useState('')
      setText = update
      return createElement('text', { __bindingFields: 'text', __slot: 's0' } satisfies HostProps, text)
    }
    const root = createReactMiniProgramRoot({
      setData(payload) {
        calls.push(payload)
      },
    }, { renderMode: 'static-bindings' })
    root.render(<Message />)

    setText('ready')
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    setText('')
    await vi.waitFor(() => expect(calls).toHaveLength(3))

    expect(calls).toEqual([
      { slots: { s0: { text: '' } } },
      { 'slots.s0.text': 'ready' },
      { 'slots.s0.text': '' },
    ])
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

  it('reports static structure changes from updates outside native events', async () => {
    // 未处理的 rejection 会影响整个进程，因此在独立子进程中验证。
    const script = `
      import { createElement, useState } from 'react'
      import { createReactMiniProgramRoot } from './src/renderer.ts'

      let hide
      function Conditional() {
        const [visible, setVisible] = useState(true)
        hide = () => setVisible(false)
        return createElement('view', { __slot: 's0' }, visible ? createElement('text', { __slot: 's1' }, 'visible') : null)
      }
      process.on('unhandledRejection', error => console.log(error.message))
      createReactMiniProgramRoot({ setData() {} }, { renderMode: 'static-bindings' }).render(createElement(Conditional))
      hide()
    `
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '--eval', script],
      { cwd: path.resolve(import.meta.dirname, '..') },
    )
    expect(stdout.match(/需要切换 dynamic island fallback/g)).toHaveLength(1)
  })
})
