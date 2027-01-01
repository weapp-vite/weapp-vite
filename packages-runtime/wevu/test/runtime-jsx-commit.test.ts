import type { WevuJsxContext } from '../src/jsxTypes'
import type { CommitAwareSetDataAdapter, SetDataAdapterSettler } from '../src/runtime/app/setData/commitTracker'
import { WEVU_JSX_ISLAND_DATA_KEY as islands } from '@weapp-core/constants'
import { describe, expect, it, vi } from 'vitest'
import { createApp, inject, onBeforeUnmount, onMounted, onUnmounted, onUpdated, provide } from '../src/index'
import { normalizeClass, normalizeStyle } from '../src/internal-template'
import { onScopeDispose, ref, watchSyncEffect } from '../src/reactivity'
import { applySnapshotUpdate } from '../src/runtime/app/setData/snapshot'
import { createVNode as h, normalizeJsxIsland, renderJsxIslands, runJsxIslandHandler } from '../src/runtime/jsxIsland'
import { nextTick } from '../src/scheduler'

const adapters = { normalizeClass, normalizeStyle }
function tap(owner: object, events: unknown) {
  runJsxIslandHandler(owner, { type: 'tap', currentTarget: { dataset: { wvJsxHandler: events } } })
}

describe('JSX render and host transaction', () => {
  it('rolls back earlier islands, refs and prop watchers on a late expression error', () => {
    const owner = {}
    const log: string[] = []
    const element = ref<{ id: string } | null>(null)
    const Row = {
      props: ['id'],
      setup(props: { id: string }, { expose }: WevuJsxContext) {
        expose({ id: props.id })
        watchSyncEffect(() => log.push(`watch:${props.id}`))
        onScopeDispose(() => log.push('disposed'))
        return () => h('button', { onTap: () => log.push(props.id) })
      },
    }
    const render = (id: string) => renderJsxIslands.call(owner, {
      first: () => h(Row, { id, ref: element }),
      last() {
        if (id === 'broken') {
          throw new Error('slot failed')
        }
        return id
      },
    }, adapters)
    const button = render('before').first!
    expect(() => render('broken')).toThrow('slot failed')
    tap(owner, button.events)
    expect(log).toEqual(['watch:before', 'before'])
    expect(element.value?.id).toBe('before')
    render('after')
    tap(owner, button.events)
    expect(log.slice(2)).toEqual(['watch:after', 'after'])
    renderJsxIslands.call(owner, { first: () => null, last: () => null }, adapters)
    expect(element.value).toBeNull()
    expect(log.at(-1)).toBe('disposed')
  })

  it('serves committed inputs during a pending dispatch, retries a full snapshot and ignores a late receipt after disposal', async () => {
    const calls: string[] = []
    const receipts: SetDataAdapterSettler[] = []
    const deliveries: Record<string, any>[] = []
    const adapter: CommitAwareSetDataAdapter = {
      setData: vi.fn(),
      __wevu_dispatchSetData(payload, settle) {
        deliveries.push(payload)
        receipts.push(settle)
      },
    }
    const Child = {
      props: ['label'],
      setup(props: { label: string }, { emit }: WevuJsxContext) {
        watchSyncEffect(() => calls.push(`watch:${props.label}`))
        return () => h('button', { onTap: () => emit('pick', props.label) }, props.label)
      },
    }
    const app = createApp({
      data: () => ({ label: 'a' }),
      computed: {
        [islands](this: { label: string }) {
          const label = this.label
          return normalizeJsxIsland.call(this, h(Child, { label, onPick: (text: string) => calls.push(`${label}:${text}`) }), 'x', adapters)
        },
      },
    })
    const runtime = app.mount(adapter)
    const click = () => tap(runtime.proxy, deliveries[0]![islands].events)
    try {
      receipts[0]!('committed')
      await nextTick()
      runtime.state.label = 'b'
      void runtime.computed[islands]
      click()
      await nextTick()
      click()
      runtime.state.label = 'c'
      await nextTick()
      expect(receipts).toHaveLength(2)
      receipts[1]!('failed', new Error('rejected'))
      await nextTick()
      await nextTick()
      click()
      expect(calls).toEqual(['watch:a', 'a:a', 'a:a', 'a:a'])
      expect(deliveries[2]![islands].children[0].text).toBe('c')
      receipts[2]!('committed')
      await nextTick()
      click()
      expect(calls.slice(-2)).toEqual(['watch:c', 'c:c'])
      runtime.state.label = 'd'
      await nextTick()
    }
    finally {
      runtime.unmount()
    }
    receipts[3]!('committed')
    await nextTick()
    click()
    expect(calls.at(-1)).toBe('c:c')
  })

  it('does not schedule another dispatch while restoring inputs from a synchronous failure', async () => {
    const calls: string[] = []
    const labels: string[] = []
    const Child = {
      props: ['label'],
      setup(props: { label: string }) {
        return () => h('button', { onTap: () => labels.push(props.label) }, props.label)
      },
    }
    const runtime = createApp({
      data: () => ({ label: 'a' }),
      computed: {
        [islands](this: { label: string }) {
          return normalizeJsxIsland.call(this, h(Child, { label: this.label }), 'a', adapters)
        },
      },
    }).mount({
      setData(payload) {
        calls.push(payload.label)
        if (calls.length === 2) {
          throw new Error('host refused update')
        }
      },
    })
    try {
      const events = runtime.computed[islands]!.events
      runtime.state.label = 'b'
      await nextTick()
      await nextTick()
      tap(runtime.proxy, events)
      expect(calls).toEqual(['a', 'b'])
      expect(labels).toEqual(['a'])
      runtime.state.label = 'c'
      await nextTick()
      tap(runtime.proxy, events)
      expect(labels).toEqual(['a', 'c'])
    }
    finally {
      runtime.unmount()
    }
  })

  it('restores the entire initial patch baseline after a deferred render throws', async () => {
    const updates: Record<string, any>[] = []
    let broken = true
    const adapter = {
      __wevu_deferInitialSnapshot: true,
      setData(payload: Record<string, any>) {
        updates.push(payload)
      },
    }
    const runtime = createApp({
      data: () => ({ title: 'title', revision: 1 }),
      setData: { strategy: 'patch' },
      computed: {
        [islands](this: { title: string }) {
          if (broken) {
            throw new Error('broken first frame')
          }
          return normalizeJsxIsland.call(this, h('text', null, this.title), 'title', adapters)
        },
      },
    }).mount(adapter)
    try {
      expect(() => Reflect.get(runtime, '__wevu_flushSetupSnapshotSync')()).toThrow('broken first frame')
      broken = false
      runtime.state.revision++
      await nextTick()
      expect(updates).toMatchObject([{ title: 'title', revision: 2, [islands]: { children: [{ text: 'title' }] } }])
    }
    finally {
      runtime.unmount()
    }
  })

  it('flushes synchronously after abandoning a buffered frame and ignores its stale promise', async () => {
    const receipts: SetDataAdapterSettler[] = []
    const events: unknown[] = []
    const seen: number[] = []
    const adapter: CommitAwareSetDataAdapter = {
      setData: vi.fn(),
      __wevu_dispatchSetData(payload: Record<string, any>, settle) {
        events.push(payload[islands].events)
        receipts.push(settle)
      },
    }
    const runtime = createApp({
      data: () => ({ n: 0 }),
      computed: {
        [islands](this: { n: number }) {
          const n = this.n
          return normalizeJsxIsland.call(this, h('button', { onTap: () => seen.push(n) }, n), 'a', adapters)
        },
      },
    }).mount(adapter)
    try {
      runtime.state.n = 1
      receipts[0]!('abandoned')
      Reflect.get(runtime, '__wevu_flushSetupSnapshotSync')()
      expect(events).toHaveLength(2)
      await nextTick()
      tap(runtime.proxy, events[1])
      expect(seen).toEqual([])
      receipts[1]!('committed')
      await nextTick()
      tap(runtime.proxy, events[1])
      expect(seen).toEqual([1])
    }
    finally {
      runtime.unmount()
    }
  })

  it('scopes defaults, fallthrough, emitOnce and lifecycle to the live instance and does not recompute a clean sibling', async () => {
    const log: string[] = []
    const scope = Symbol('scope')
    const once = vi.fn()
    const factory = vi.fn(() => ({ count: 8 }))
    const formatter = vi.fn(() => 'ok')
    const clean = vi.fn(() => h('text', null, 'untouched'))
    const Child = {
      props: { options: { default: factory }, enabled: Boolean, muted: [String, Boolean], formatter: { type: Function, default: formatter } },
      emits: ['pick'],
      setup(props: any, { attrs, emit }: WevuJsxContext) {
        expect(props).toMatchObject({ enabled: false, muted: '', formatter })
        expect(Object.keys(attrs).sort()).toEqual(['class', 'id'])
        const count = ref(props.options.count)
        const color = inject(scope)
        onMounted(() => log.push('mounted'))
        onUpdated(() => log.push('updated'))
        onBeforeUnmount(() => log.push('before'))
        onUnmounted(() => log.push('after'))
        return () => h('button', { class: 'btn', onTap: () => emit('pick', ++count.value) }, `${color}:${count.value}`)
      },
    }
    const Panel = {
      setup() {
        provide(scope, 'red')
        return () => h(Child, { muted: '', id: 'pick', class: 'extra', onPickOnce: once })
      },
    }
    const app = createApp({
      data: () => ({ shown: true }),
      computed: {
        [islands](this: { shown: boolean }) {
          return renderJsxIslands.call(this, { a: () => this.shown && h(Panel), b: clean }, adapters)
        },
      },
    })
    const host: Record<string, any> = {}
    const runtime = app.mount({ setData(update) {
      for (const [key, value] of Object.entries(update)) {
        applySnapshotUpdate(host, key, value, 'set')
      }
    } })
    try {
      expect(host[islands].a.props).toEqual({ id: 'pick', class: 'btn extra' })
      expect(log).toEqual(['mounted'])
      for (const n of [9, 10]) {
        tap(runtime.proxy, host[islands].a.events)
        await nextTick()
        expect(host[islands].a.children[0].text).toBe(`red:${n}`)
      }
      expect(factory).toHaveBeenCalledOnce()
      expect(formatter).not.toHaveBeenCalled()
      expect(once).toHaveBeenCalledExactlyOnceWith(9)
      expect(inject(scope, 'none')).toBe('none')
      runtime.state.shown = false
      await nextTick()
      expect(log).toEqual(['mounted', 'updated', 'updated', 'before', 'after'])
      expect(clean).toHaveBeenCalledOnce()
    }
    finally {
      runtime.unmount()
    }
  })

  it.each(['diff', 'patch'] as const)('projects sparse stable rows without splitting user arrays or a reorder (%s)', async (strategy) => {
    const updates: Record<string, any>[] = []
    const app = createApp({
      setData: { strategy },
      data: () => ({ rows: [0, 1, 2, 3], label: 'old' }),
      computed: {
        [islands](this: { rows: number[], label: string }) {
          return { a: normalizeJsxIsland.call(this, this.rows.map(id => h('text', { key: id }, id === 2 ? this.label : id)), 'a', adapters) }
        },
      },
    })
    const runtime = app.mount({
      setData(update) {
        updates.push(update)
      },
    })
    try {
      runtime.state.label = 'new'
      await nextTick()
      expect(updates.at(-1)).toMatchObject({ [`${islands}.a.children[2]`]: { children: [{ text: 'new' }] } })
      expect(runtime.snapshot()[islands].a.children.map((row: any) => row.children[0].text)).toEqual(['0', '1', 'new', '3'])
      runtime.state.rows = [3, 2, 1, 0]
      await nextTick()
      expect(updates.at(-1)).toMatchObject({ rows: [3, 2, 1, 0], [`${islands}.a.children`]: expect.any(Array) })
      expect(updates.at(-1)![`${islands}.a.children`][1].children[0].text).toBe('new')
    }
    finally {
      runtime.unmount()
    }
  })
})
