import type { Hook, HostInstance } from './runtimeTestHost'
import { describe, expect, it, vi } from 'vitest'
import { createHost, createRuntime } from './runtimeTestHost'

describe('stateful HMR host lifecycle tracking', () => {
  it.each(['new defaults', 'user reset'] as const)('captures current state when changed-key counts fall after %s', (reason) => {
    const runtime = createRuntime()
    const source = { data: { count: 0, input: '' }, lifetimes: { attached() {} } }
    const refresh = vi.fn((instance: HostInstance, snapshot?: HostInstance['data']) => {
      if (snapshot) {
        instance.setData(snapshot)
      }
    })
    const definition = runtime.bridge.trackWevuComponent(source, refresh)
    const host = createHost()
    definition.lifetimes!.attached!.call(host)
    host.data = { count: 2, input: 'held' }
    runtime.bridge.beginUpdate()
    const updated = reason === 'new defaults' ? { ...source, data: { count: 0, input: 'held' } } : source
    runtime.bridge.trackWevuComponent(updated, refresh)
    runtime.finishUpdate()
    host.data = { count: 4, input: reason === 'user reset' ? '' : 'held' }
    const expected = { ...host.data }
    runtime.bridge.beginUpdate()
    runtime.bridge.trackWevuComponent(updated, refresh)
    runtime.finishUpdate()
    expect(refresh).toHaveBeenLastCalledWith(host, expected)
    expect(host.data).toEqual(expected)
  })

  it('tracks native pages without a user onLoad and restores replacement hosts during an update', () => {
    const runtime = createRuntime()
    const definition = runtime.bridge.Page({ data: { count: 0, input: '' } })
    const original = createHost()
    definition.onLoad!.call(original)
    original.data = { count: 2, input: 'held' }
    expect(runtime.instanceCount()).toBe(1)

    runtime.bridge.beginUpdate()
    definition.onUnload!.call(original)
    expect(runtime.instanceCount()).toBe(0)
    const replacement = createHost()
    definition.onLoad!.call(replacement)
    expect(replacement.setData).toHaveBeenCalledWith({ count: 2, input: 'held' })
    expect(replacement.data).toEqual({ count: 2, input: 'held' })
    expect(runtime.instanceCount()).toBe(1)
    runtime.finishUpdate()
  })

  it('hands off native page state when the IDE unloads and recreates the same WebView after a script patch', () => {
    const runtime = createRuntime()
    const onLoad = vi.fn(function (this: HostInstance) {
      this.setData({ ...this.data, input: 'initial layout' })
    })
    const source = { data: { count: 0, input: '' }, onLoad, increment() {} }
    const definition = runtime.bridge.Page(source)
    const page = (id: number) => Object.assign(createHost(), { is: 'pages/counter', __wxWebviewId__: id })
    let current = Object.assign(page(10), { route: 'pages/counter' })
    definition.onLoad!.call(current)

    for (const count of [1, 2]) {
      current.setData({ count, input: 'held' })
      runtime.bridge.beginUpdate()
      runtime.bridge.Page({ ...source, increment() {} })
      runtime.finishUpdate()
      definition.onUnload!.call(current)

      const replacement = page(10)
      definition.onLoad!.call(replacement)
      expect(replacement.data).toEqual({ count, input: 'held' })
      current = Object.assign(replacement, { route: 'pages/counter' })
    }

    definition.onUnload!.call(current)
    const navigated = page(11)
    definition.onLoad!.call(navigated)
    expect(navigated.data).toEqual({ count: 0, input: 'initial layout' })
    expect(onLoad).toHaveBeenCalledTimes(2)
    expect(runtime.instanceCount()).toBe(1)
  })

  it('restores DevTools-reset page data and keeps the handoff for a delayed same-WebView replacement', () => {
    const activePages: HostInstance[] = []
    const runtime = createRuntime({ getCurrentPages: () => activePages })
    const updatedLoad = vi.fn()
    const source = { data: { count: 0, input: '' }, onLoad() {}, increment() {} }
    const definition = runtime.bridge.Page(source)
    const makePage = () => Object.assign(createHost(), {
      route: 'pages/counter',
      __webviewId__: 10,
    })
    const current = makePage()
    activePages.push(current)
    definition.onLoad!.call(current)
    current.setData({ count: 4, input: 'held input' })

    runtime.bridge.beginUpdate()
    runtime.bridge.Page({ ...source, onLoad: updatedLoad })
    runtime.bridge.endUpdate()
    runtime.runScheduledTimers()

    // DevTools may reset the active page after the patch before replacing its page wrapper.
    current.data = { count: 0, input: '' }
    definition.increment!.call(current)
    definition.onUnload!.call(current)

    const replacement = makePage()
    activePages.splice(0, 1, replacement)
    definition.onLoad!.call(replacement)

    expect(replacement.data).toEqual({ count: 4, input: 'held input' })
    expect(replacement.setData).toHaveBeenLastCalledWith({ count: 4, input: 'held input' })
    expect(updatedLoad).not.toHaveBeenCalled()
    expect(runtime.instanceCount()).toBe(1)
  })

  it('keeps a user page interaction while the same-WebView handoff is still pending', () => {
    const activePages: HostInstance[] = []
    const runtime = createRuntime({ getCurrentPages: () => activePages })
    const source = {
      data: { count: 0, input: '' },
      onLoad() {},
      chooseCommand() {
        this.setData({ count: 5, input: 'command' })
      },
    }
    const definition = runtime.bridge.Page(source)
    const current = Object.assign(createHost(), {
      route: 'pages/counter',
      __webviewId__: 10,
    })
    activePages.push(current)
    definition.onLoad!.call(current)
    current.setData({ count: 4, input: 'held input' })

    runtime.bridge.beginUpdate()
    runtime.bridge.Page({ ...source })
    runtime.bridge.endUpdate()
    definition.chooseCommand!.call(current)
    runtime.runScheduledTimers()

    expect(current.data).toEqual({ count: 5, input: 'command' })
    expect(current.setData).toHaveBeenLastCalledWith({ count: 5, input: 'command' })
  })

  it('reconciles refreshed setup data onto a distinct active page wrapper', () => {
    const activePages: HostInstance[] = []
    const runtime = createRuntime({ getCurrentPages: () => activePages })
    let label = 'business-0'
    const refresh = vi.fn((instance: HostInstance, snapshot?: HostInstance['data']) => {
      instance.setData({ ...(snapshot ?? instance.data), label })
    })
    const source = { data: { count: 0, input: '', label }, onLoad() {} }
    const tracked = runtime.bridge.trackWevuComponent(source, refresh)
    const definition = runtime.bridge.Page(tracked)
    const makePage = () => Object.assign(createHost(), {
      route: 'pages/counter',
      __webviewId__: 10,
    })
    const target = makePage()
    const activePage = makePage()
    target.data = { count: 1, input: 'held', label: 'business-0' }
    activePage.data = { ...target.data }
    activePages.push(activePage)
    definition.onLoad!.call(target)

    label = 'first'
    runtime.bridge.beginUpdate()
    runtime.bridge.trackWevuComponent({ ...source, data: { ...source.data, label } }, refresh)
    runtime.finishUpdate()

    expect(target.data.label).toBe('first')
    expect(activePage.data.label).toBe('first')
    expect(activePage.setData).toHaveBeenLastCalledWith({ count: 1, input: 'held', label: 'first' })
  })

  it('hands off a refreshed Wevu page to a new wrapper arriving after the first reconciliation', () => {
    const page = () => Object.assign(createHost(), { route: 'pages/counter', __webviewId__: 10 })
    let active = page()
    const runtime = createRuntime({ getCurrentPages: () => [active] })
    const receiver = page()
    const register = () => runtime.bridge.trackWevuComponent({ onLoad() {} }, (instance) => {
      instance.setData({ ...instance.data, label: 'updated' })
    })
    register().onLoad!.call(receiver)
    receiver.data = { count: 4, input: 'held' }

    runtime.bridge.beginUpdate()
    register()
    runtime.bridge.endUpdate()
    expect(active.data).toEqual({ count: 4, input: 'held', label: 'updated' })
    active = page()
    runtime.runScheduledTimers()
    expect(active.data).toEqual({ count: 4, input: 'held', label: 'updated' })
  })

  it('retains closure state when the IDE replaces the receiver before beginUpdate', () => {
    const runtime = createRuntime()
    const bindings = new Map([['item', 1]])
    const original = Object.assign(createHost(), {
      route: 'pages/counter',
      __webviewId__: 4,
      __wevu: { proxy: { __wevuCaptureJsxState: () => bindings } },
    })
    const refresh = vi.fn()
    const definition = runtime.bridge.trackWevuComponent({ onLoad() {}, lifetimes: { created() {} } }, refresh)
    definition.onLoad!.call(original)
    const receiver = Object.assign(createHost(), { is: original.route, __wxWebviewId__: 4 })
    definition.lifetimes!.created!.call(receiver)
    expect(receiver.setData).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
    definition.lifetimes!.attached!.call(receiver)
    expect(refresh).toHaveBeenCalledWith(receiver, original.data, bindings)
  })

  it('captures the latest closure before unload and consumes it only once', () => {
    const runtime = createRuntime()
    const refresh = vi.fn()
    const definition = runtime.bridge.trackWevuComponent({ onLoad() {}, onUnload() {} }, refresh)
    const page = () => Object.assign(createHost(), { route: 'pages/counter', __webviewId__: 5 })
    const current = Object.assign(page(), { __wevu: { proxy: { __wevuCaptureJsxState: () => 'latest' } } })
    definition.onLoad!.call(current)
    definition.onUnload!.call(current)
    const next = page()
    definition.onLoad!.call(next)
    expect(refresh.mock.calls[0]![2]).toBe('latest')
    definition.onUnload!.call(next)
    definition.onLoad!.call(page())
    expect(refresh.mock.calls[1]![2]).toBeUndefined()
  })

  it.each(['patch', 'preserve', 'reconcile', 'reconcile-preserve', 'late-unload'])('keeps one receiver and its child state across %s handoff', (order) => {
    const page = () => Object.assign(createHost(), { route: 'pages/counter', __webviewId__: 4 })
    const receiver = page()
    const runtime = createRuntime(order.startsWith('reconcile') ? { getCurrentPages: () => [receiver] } : {})
    const original = Object.assign(page(), { __wevu: { proxy: { __wevuCaptureJsxState: () => 'current' } } })
    const refresh = vi.fn()
    const source = { onLoad() {}, onUnload() {} }
    const dispose = vi.fn()
    const definition = runtime.bridge.trackWevuComponent(source, refresh, dispose)
    definition.onLoad!.call(original)
    runtime.bridge.beginUpdate()
    runtime.bridge.trackWevuComponent(source, refresh, dispose)
    if (order === 'patch' || order === 'reconcile') {
      definition.onUnload!.call(original)
    }
    runtime.bridge.endUpdate()
    if (order.endsWith('preserve')) {
      definition.onUnload!.call(original)
    }
    refresh.mockClear()
    definition.lifetimes!.attached!.call(receiver)
    if (order === 'late-unload') {
      definition.onUnload!.call(original)
    }
    expect(runtime.instanceCount()).toBe(1)
    expect(refresh).toHaveBeenCalledExactlyOnceWith(receiver, expect.any(Object), 'current')
    definition.lifetimes!.detached!.call(original)
    expect(dispose).toHaveBeenCalledExactlyOnceWith(original)
    runtime.runScheduledTimers()
  })

  it('hands closure state to the replacement page only for its own route and WebView', () => {
    const runtime = createRuntime()
    const bindings = new Map([['counter', 7]])
    const original = Object.assign(createHost(), {
      route: 'pages/counter',
      __webviewId__: 5,
      __wevu: { proxy: { __wevuCaptureJsxState: () => bindings } },
    })
    const refresh = vi.fn()
    const source = { onLoad() {} }
    const definition = runtime.bridge.trackWevuComponent(source, refresh)
    definition.onLoad!.call(original)
    runtime.bridge.beginUpdate()
    runtime.bridge.trackWevuComponent(source, refresh)
    runtime.finishUpdate()
    refresh.mockClear()
    for (const [id, is] of [[5, 'pages/counter'], [8, 'pages/counter'], [5, 'pages/other']] as const) {
      const next = Object.assign(createHost(), { is, __wxWebviewId__: id })
      definition.lifetimes!.attached!.call(next)
    }
    expect(refresh.mock.calls.map(call => call[2])).toEqual([bindings, undefined, undefined])
    expect(refresh.mock.calls[0]![1]).not.toHaveProperty('counter')
  })

  it('does not replay an old island over a deferred render on a separate page wrapper', async () => {
    const page = Object.assign(createHost(), { route: 'pages/counter', __webviewId__: 10 })
    const receiver = Object.assign(createHost(), { is: page.route, __wxWebviewId__: 10 })
    const runtime = createRuntime({ getCurrentPages: () => [page] })
    const source = {
      onLoad() {},
      methods: {
        increment(this: HostInstance) {
          const count = this.data.count + 2
          queueMicrotask(() => {
            const data = { count, input: '', island: { text: `count: ${count}` } }
            this.setData(data)
            page.setData(data)
          })
        },
      },
    }
    const register = () => runtime.bridge.trackWevuComponent(source, () => {})
    const definition = register()
    definition.onLoad!.call(receiver)
    receiver.data = { count: 1, input: '', island: { text: 'count: 1' } }
    runtime.bridge.beginUpdate()
    register()
    runtime.bridge.endUpdate()
    expect(page.data.island.text).toBe('count: 1')
    definition.methods!.increment!.call(receiver)
    await Promise.resolve()
    runtime.runScheduledTimers()
    expect(page.data).toMatchObject({ count: 3, island: { text: 'count: 3' } })
  })

  it.each(['native', 'wevu'] as const)('keeps %s event receiver state across consecutive updates with a stale page wrapper', (kind) => {
    const activePages: HostInstance[] = []
    const runtime = createRuntime({ getCurrentPages: () => activePages })
    const source = {
      data: { count: 0, input: '' },
      onLoad() {},
      increment(this: HostInstance) {
        this.setData({ ...this.data, count: this.data.count + 1 })
      },
    }
    const refresh = (instance: HostInstance, snapshot?: HostInstance['data']) => instance.setData(snapshot ?? instance.data)
    const register = (step: number) => {
      const next = { ...source, increment(this: HostInstance) {
        this.setData({ ...this.data, count: this.data.count + step })
      } }
      return runtime.bridge.Page(kind === 'wevu'
        ? runtime.bridge.trackWevuComponent({ ...next, methods: { increment: next.increment } }, refresh)
        : next)
    }
    const definition = register(1)
    const increment = kind === 'wevu' ? definition.methods!.increment! : definition.increment!
    const page = () => Object.assign(createHost(), { is: 'pages/counter', __wxWebviewId__: 10 })
    const active = Object.assign(page(), { route: 'pages/counter' })
    activePages.push(active)
    definition.onLoad!.call(active)
    active.setData({ count: 1, input: 'held' })

    runtime.bridge.beginUpdate()
    register(2)
    runtime.finishUpdate()
    for (let attempt = 0; attempt < 41; attempt++) {
      runtime.runScheduledTimers()
    }
    const receiver = page()
    receiver.data = { ...active.data }
    increment.call(receiver)
    expect(receiver.data).toEqual({ count: 3, input: 'held' })
    runtime.runScheduledTimers()

    runtime.bridge.beginUpdate()
    register(1)
    runtime.finishUpdate()

    expect(receiver.data).toEqual({ count: 3, input: 'held' })
    expect(active.data).toEqual({ count: 3, input: 'held' })
    increment.call(receiver)
    expect(receiver.data).toEqual({ count: 4, input: 'held' })
    expect(runtime.instanceCount()).toBe(1)
  })

  it.each(['native', 'wevu'] as const)('hands off %s component state when DevTools replaces it before the first patch', (kind) => {
    const runtime = createRuntime()
    const mounted = new WeakSet<object>()
    const refresh = (instance: HostInstance, snapshot?: HostInstance['data']) => {
      mounted.add(instance)
      instance.setData(snapshot ?? { count: 0, input: '' })
    }
    const source = {
      data: { count: 0, input: '' },
      lifetimes: { attached(this: HostInstance) {
        if (!mounted.has(this)) {
          refresh(this)
        }
      } },
      methods: { increment(this: HostInstance) { this.setData({ count: this.data.count + 1, input: 'held' }) } },
    }
    runtime.bridge.Component(kind === 'wevu' ? runtime.bridge.trackWevuComponent(source, refresh) : { ...source, lifetimes: {} })
    const [definition] = runtime.bridge.takeNativeDefinitions('Component')
    const host = () => Object.assign(createHost(), { is: 'pages/counter', __wxWebviewId__: 10 })
    const current = host()
    definition!.lifetimes!.attached!.call(current)
    definition!.methods!.increment!.call(current)
    definition!.lifetimes!.detached!.call(current)

    const replacement = host()
    definition!.lifetimes!.attached!.call(replacement)

    expect(replacement.data).toEqual({ count: 1, input: 'held' })
    runtime.bridge.beginUpdate()
    runtime.finishUpdate()
    expect(replacement.data).toEqual({ count: 1, input: 'held' })
    expect(runtime.instanceCount()).toBe(1)
  })

  it('restores the active page snapshot when DevTools replays onLoad on the same instance after a patch', () => {
    const runtime = createRuntime()
    const onLoad = vi.fn()
    const definition = runtime.bridge.Page({ data: { count: 0, input: '' }, onLoad })
    const active = createHost()
    definition.onLoad!.call(active)
    active.setData({ count: 4, input: 'held input' })

    runtime.bridge.beginUpdate()
    runtime.bridge.Page({ data: { count: 7, input: 'new default' }, onLoad: vi.fn() })
    runtime.bridge.endUpdate()

    // The DevTools page reload can replay onLoad after the HMR preservation timer has elapsed.
    runtime.runScheduledTimers()
    active.data = { count: 0, input: '' }
    definition.onLoad!.call(active)

    expect(active.data).toEqual({ count: 4, input: 'held input' })
    expect(active.setData).toHaveBeenLastCalledWith({ count: 4, input: 'held input' })
    expect(onLoad).toHaveBeenCalledOnce()

    definition.onUnload!.call(active)
    const navigated = createHost()
    definition.onLoad!.call(navigated)
    expect(navigated.data).toEqual({ count: 7, input: 'new default' })
  })

  it('restores the active page snapshot when DevTools replays onShow after a patch', () => {
    const runtime = createRuntime()
    const onShow = vi.fn()
    const definition = runtime.bridge.Page({ data: { count: 0, input: '' }, onShow })
    const active = createHost()
    definition.onLoad!.call(active)
    active.setData({ count: 4, input: 'held input' })

    runtime.bridge.beginUpdate()
    const updatedOnShow = vi.fn()
    runtime.bridge.Page({ data: { count: 7, input: 'new default' }, onShow: updatedOnShow })
    runtime.bridge.endUpdate()

    active.data = { count: 0, input: '' }
    const show = (definition as { onShow?: Hook }).onShow
    show!.call(active)

    expect(active.data).toEqual({ count: 4, input: 'held input' })
    expect(active.setData).toHaveBeenLastCalledWith({ count: 4, input: 'held input' })
    expect(onShow).not.toHaveBeenCalled()
    expect(updatedOnShow).toHaveBeenCalledOnce()
  })

  it('suppresses user page lifecycle callbacks while still tracking and cleaning replacement hosts', () => {
    const runtime = createRuntime()
    const onLoad = vi.fn()
    const onUnload = vi.fn()
    const definition = runtime.bridge.Page({ onLoad, onUnload })
    const original = createHost()
    definition.onLoad!.call(original)
    original.data.count = 3
    runtime.bridge.beginUpdate()
    definition.onUnload!.call(original)
    const replacement = createHost()
    definition.onLoad!.call(replacement)
    expect(replacement.data.count).toBe(3)
    expect(onLoad).toHaveBeenCalledTimes(1)
    expect(onUnload).not.toHaveBeenCalled()
    expect(runtime.instanceCount()).toBe(1)
    runtime.finishUpdate()
    definition.onUnload!.call(replacement)
    expect(onUnload).toHaveBeenCalledTimes(1)
    expect(runtime.instanceCount()).toBe(0)
  })

  it('starts genuine page navigations with fresh state even when another instance is alive', () => {
    const runtime = createRuntime()
    const definition = runtime.bridge.Page({})
    const original = createHost()
    definition.onLoad!.call(original)
    original.data = { count: 4, input: 'previous route' }
    runtime.bridge.beginUpdate()
    runtime.finishUpdate()

    const nextPage = createHost()
    definition.onLoad!.call(nextPage)
    expect(nextPage.data).toEqual({ count: 0, input: '' })
    expect(nextPage.setData).not.toHaveBeenCalled()
    definition.onUnload!.call(original)
    definition.onUnload!.call(nextPage)
    const reopened = createHost()
    definition.onLoad!.call(reopened)
    expect(reopened.data).toEqual({ count: 0, input: '' })
    expect(runtime.instanceCount()).toBe(1)
  })

  it('keeps native component tracking and detach cleanup active during suppression', () => {
    const runtime = createRuntime()
    const attached = vi.fn()
    const detached = vi.fn()
    runtime.bridge.Component({ lifetimes: { attached, detached } })
    const [definition] = runtime.bridge.takeNativeDefinitions('Component')
    const original = createHost()
    definition!.lifetimes!.attached!.call(original)
    original.data.count = 1
    runtime.bridge.beginUpdate()
    definition!.lifetimes!.detached!.call(original)
    const replacement = createHost()
    definition!.lifetimes!.attached!.call(replacement)
    expect(replacement.data.count).toBe(1)
    expect(attached).toHaveBeenCalledTimes(1)
    expect(detached).not.toHaveBeenCalled()
    expect(runtime.instanceCount()).toBe(1)
    runtime.finishUpdate()
  })

  it('refreshes Wevu replacement hosts once before suppressed user lifecycle hooks', () => {
    const runtime = createRuntime()
    const created = vi.fn()
    const attached = vi.fn()
    const detached = vi.fn()
    const refresh = vi.fn((instance: HostInstance, snapshot?: HostInstance['data']) => {
      if (snapshot) {
        instance.setData(snapshot)
      }
    })
    const source = { data: { count: 0, input: '' }, lifetimes: { created, attached, detached } }
    const wevuDefinition = runtime.bridge.trackWevuComponent(source, refresh)
    runtime.bridge.Component(wevuDefinition)
    const [definition] = runtime.bridge.takeNativeDefinitions('Component')
    expect(definition).toBeDefined()
    const original = createHost()
    definition!.lifetimes!.created!.call(original)
    definition!.lifetimes!.attached!.call(original)
    original.data = { count: 2, input: 'held' }
    runtime.bridge.beginUpdate()
    runtime.bridge.trackWevuComponent(source, refresh)
    definition!.lifetimes!.detached!.call(original)
    expect(runtime.instanceCount()).toBe(0)
    const replacement = createHost()
    definition!.lifetimes!.created!.call(replacement)
    definition!.lifetimes!.attached!.call(replacement)

    expect(replacement.data).toEqual({ count: 2, input: 'held' })
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh).toHaveBeenLastCalledWith(replacement, { count: 2, input: 'held' })
    expect(created).toHaveBeenCalledTimes(1)
    expect(attached).toHaveBeenCalledTimes(1)
    expect(detached).not.toHaveBeenCalled()
    expect(runtime.instanceCount()).toBe(1)
    runtime.finishUpdate()

    definition!.lifetimes!.detached!.call(replacement)
    expect(detached).toHaveBeenCalledTimes(1)
    const nextPage = createHost()
    definition!.lifetimes!.created!.call(nextPage)
    definition!.lifetimes!.attached!.call(nextPage)
    expect(nextPage.data).toEqual({ count: 0, input: '' })
    expect(refresh).toHaveBeenLastCalledWith(nextPage, { count: 0, input: '' })
  })

  it('disposes suppressed Wevu detachments while retaining replacement state', () => {
    const runtime = createRuntime()
    const detached = vi.fn()
    const dispose = vi.fn()
    const definition = runtime.bridge.trackWevuComponent({ lifetimes: { detached } }, vi.fn(), dispose)
    const original = createHost()
    definition.lifetimes!.attached!.call(original)
    original.data.count = 3
    runtime.bridge.beginUpdate()
    definition.lifetimes!.detached!.call(original)
    const replacement = createHost()
    definition.lifetimes!.attached!.call(replacement)
    runtime.finishUpdate()

    expect(dispose).toHaveBeenCalledExactlyOnceWith(original)
    expect(detached).not.toHaveBeenCalled()
    expect(replacement.data.count).toBe(3)
  })

  it('initializes replacement Wevu hosts during template-only updates before ready can reset their state', () => {
    const runtime = createRuntime()
    const mounted = new WeakSet<object>()
    const mount = vi.fn((instance: HostInstance, snapshot?: HostInstance['data']) => {
      if (!mounted.has(instance)) {
        mounted.add(instance)
        instance.setData(snapshot ?? { count: 0, input: '' })
      }
    })
    const source = {
      lifetimes: {
        attached(this: HostInstance) { mount(this) },
        ready(this: HostInstance) { mount(this) },
      },
    }
    const definition = runtime.bridge.trackWevuComponent(source, mount)
    const original = createHost()
    definition.lifetimes!.attached!.call(original)
    original.data = { count: 2, input: 'held' }
    runtime.bridge.beginUpdate()
    definition.lifetimes!.detached!.call(original)
    const replacement = createHost()
    definition.lifetimes!.attached!.call(replacement)
    runtime.finishUpdate()
    definition.lifetimes!.ready!.call(replacement)

    expect(replacement.data).toEqual({ count: 2, input: 'held' })
    expect(mount).toHaveBeenCalledWith(replacement, { count: 2, input: 'held' })
  })

  it('cleans Wevu page unloads during suppression and supplies missing component boundaries', () => {
    const runtime = createRuntime()
    const onUnload = vi.fn()
    const definition = runtime.bridge.trackWevuComponent({ onUnload }, vi.fn())
    const original = createHost()
    definition.lifetimes!.attached!.call(original)
    original.data.count = 5
    runtime.bridge.beginUpdate()
    definition.onUnload!.call(original)
    expect(runtime.instanceCount()).toBe(0)
    expect(onUnload).not.toHaveBeenCalled()
    const replacement = createHost()
    definition.lifetimes!.attached!.call(replacement)
    expect(replacement.data.count).toBe(5)
    definition.lifetimes!.detached!.call(replacement)
    expect(runtime.instanceCount()).toBe(0)
    runtime.finishUpdate()
  })
})
