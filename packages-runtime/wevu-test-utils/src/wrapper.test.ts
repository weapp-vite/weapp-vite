import { WEVU_HOOKS_KEY } from '@weapp-core/constants'
import { describe, expect, it } from 'vitest'
import { computed, isRef, ref } from 'wevu'
import { flushPromises, mountComponent, mountComposable } from './index'

describe('wrapper.bindings', () => {
  it('unwraps setup refs for reads and writes while vm keeps the raw ref', async () => {
    const wrapper = mountComposable(() => {
      const count = ref(1)
      return {
        count,
        doubled: computed(() => count.value * 2),
        label: 'plain',
      }
    })

    expect(wrapper.bindings.count).toBe(1)
    expect(wrapper.bindings.doubled).toBe(2)
    expect(isRef(wrapper.vm.count)).toBe(true)

    wrapper.bindings.count = 3
    await wrapper.nextTick()

    expect(wrapper.bindings.count).toBe(3)
    expect(wrapper.bindings.doubled).toBe(6)
    expect(wrapper.vm.count.value).toBe(3)

    wrapper.bindings.label = 'updated'
    expect(wrapper.bindings.label).toBe('updated')
    expect(wrapper.vm.label).toBe('updated')

    expect(Object.keys(wrapper.bindings).sort()).toEqual(['count', 'doubled', 'label'])
    wrapper.unmount()
  })

  it('hides runtime `__` keys from enumeration, reads and writes', () => {
    const wrapper = mountComposable(() => {
      const secret = ref('initial')
      return { visible: ref(1), __secret: secret }
    })

    expect(Object.keys(wrapper.bindings)).toEqual(['visible'])
    expect('__secret' in wrapper.bindings).toBe(false)
    expect((wrapper.bindings as any).__secret).toBeUndefined()
    // 严格模式下 Proxy set 返回 false 会抛 TypeError。
    expect(() => {
      (wrapper.bindings as any).__secret = 'hacked'
    }).toThrow(TypeError)

    expect(wrapper.vm.__secret.value).toBe('initial')
    wrapper.unmount()
  })

  it('hides the runtime-injected __wv_css_vars_style key', () => {
    const wrapper = mountComposable(() => ({ visible: ref(1) }))
    const state = (wrapper.instance as any).setupState as Record<string, any>
    state.__wv_css_vars_style = computed(() => '--a: 1')

    expect(Object.keys(wrapper.bindings)).toEqual(['visible'])
    expect('__wv_css_vars_style' in wrapper.bindings).toBe(false)
    expect((wrapper.bindings as any).__wv_css_vars_style).toBeUndefined()
    wrapper.unmount()
  })

  it('answers `in` and property descriptors from the live setup bindings', () => {
    const wrapper = mountComposable(() => ({ count: ref(1), __secret: ref('hidden') }))

    expect('count' in wrapper.bindings).toBe(true)
    expect('missing' in wrapper.bindings).toBe(false)
    const descriptor = Object.getOwnPropertyDescriptor(wrapper.bindings, 'count')
    expect(descriptor).toMatchObject({ configurable: true, enumerable: true })
    expect(descriptor!.get!()).toBe(1)

    expect(Object.getOwnPropertyDescriptor(wrapper.bindings, '__secret')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(wrapper.bindings, 'missing')).toBeUndefined()
    wrapper.unmount()
  })

  it('unwraps compiled SFC setup bindings', () => {
    const wrapper = mountComponent({
      setup() {
        const value = ref(2)
        return { value, doubled: computed(() => value.value * 2) }
      },
    })

    expect(wrapper.bindings.value).toBe(2)
    expect(wrapper.bindings.doubled).toBe(4)
    wrapper.bindings.value = 5
    expect(wrapper.bindings.doubled).toBe(10)
    expect(wrapper.vm.value.value).toBe(5)
    wrapper.unmount()
  })
})

describe('wrapper snapshots', () => {
  it('tracks props and data changes through shallow copies', async () => {
    const wrapper = mountComposable(() => ({ ready: true }), {
      props: { initial: 1 },
      data: { label: 'before' },
    })

    const initialProps = wrapper.props()
    expect(initialProps).toEqual({ initial: 1 })
    initialProps.initial = 99
    expect(wrapper.props().initial).toBe(1)

    await wrapper.setProps({ initial: 2 })
    expect(wrapper.props().initial).toBe(2)

    await wrapper.setData({ label: 'after' })
    const data = wrapper.data()
    expect(data.label).toBe('after')
    data.label = 'mutated'
    expect(wrapper.data().label).toBe('after')
    expect(wrapper.host.data?.label).toBe('after')

    // 浅拷贝只隔离顶层字段；嵌套对象保持引用是已文档化的语义。
    const shared = { value: 1 }
    const nested = mountComposable(() => ({}), { props: { payload: shared }, data: { payload: shared } })
    expect(nested.props().payload).toBe(shared)
    expect(nested.data().payload).toBe(shared)
    nested.unmount()

    wrapper.unmount()
  })

  it('returns the latest setData payload and an empty object before any call', async () => {
    const empty = mountComposable(() => {})
    expect(empty.lastSetData()).toEqual({})
    empty.unmount()

    const wrapper = mountComposable(() => ({ ready: true }), { data: { label: 'before' } })

    await wrapper.setData({ label: 'after' })
    const last = wrapper.lastSetData()
    expect(last.label).toBe('after')
    last.label = 'mutated'
    expect(wrapper.lastSetData().label).toBe('after')

    // 路径中间对象不存在时 runtime 会展开成嵌套对象；lastSetData() 仍保留调用方的路径键。
    await wrapper.setData({ 'fresh.value': 1 })
    expect(wrapper.lastSetData()).toEqual({ 'fresh.value': 1 })

    wrapper.unmount()
  })

  it('applies dotted setData paths to data, runtime state and vm', async () => {
    const wrapper = mountComposable(() => ({}), { data: { nested: { value: 1 } } })
    await wrapper.setData({ 'nested.value': 2 })

    expect(wrapper.data()).toEqual({ nested: { value: 2 } })
    expect(wrapper.vm.nested.value).toBe(2)
    expect((wrapper.instance as any).state.nested.value).toBe(2)
    expect(wrapper.lastSetData()).toEqual({ 'nested.value': 2 })
    wrapper.unmount()

    const component = mountComponent({
      data: { nested: { value: 1 } },
      setup() {
        return {}
      },
    })
    await component.setData({ 'nested.value': 2 })

    expect(component.data()).toEqual({ nested: { value: 2 } })
    expect(component.vm.nested.value).toBe(2)
    expect((component.instance as any).state.nested.value).toBe(2)
    expect(component.lastSetData()).toEqual({ 'nested.value': 2 })
    component.unmount()
  })

  it('replaces nested objects instead of deep merging, matching host setData', async () => {
    const wrapper = mountComposable(() => ({}), { data: { nested: { a: 1, b: 2 } } })
    await wrapper.setData({ nested: { a: 9 } } as Record<string, any>)

    // runtime state 是整体替换（深合并会保留 b: 2）；宿主快照按 Wevu 协议把被删除的字段记为 null。
    expect((wrapper.instance as any).state.nested).toEqual({ a: 9 })
    expect(wrapper.vm.nested).toEqual({ a: 9 })
    expect(wrapper.data().nested).toEqual({ a: 9, b: null })
    expect(wrapper.lastSetData()).toEqual({ nested: { a: 9 } })
    wrapper.unmount()

    const component = mountComponent({
      data: { nested: { a: 1, b: 2 } },
      setup() {
        return {}
      },
    })
    await component.setData({ nested: { a: 9 } })

    expect((component.instance as any).state.nested).toEqual({ a: 9 })
    expect(component.vm.nested).toEqual({ a: 9 })
    expect(component.data().nested).toEqual({ a: 9, b: null })
    expect(component.lastSetData()).toEqual({ nested: { a: 9 } })
    component.unmount()
  })

  it('reads component properties through props() and validates component triggerHook names', async () => {
    const wrapper = mountComponent({
      properties: { mode: { type: String, value: 'read' } },
      setup() {
        return {}
      },
    }, { props: { mode: 'edit' } })

    const props = wrapper.props()
    expect(props.mode).toBe('edit')
    props.mode = 'mutated'
    expect(wrapper.props().mode).toBe('edit')

    await expect(wrapper.triggerHook('onNope' as any)).rejects.toThrow(/未知的生命周期 hook/)
    wrapper.unmount()
  })

  it('keeps arrays when setData paths pass through index segments', async () => {
    const wrapper = mountComposable(() => ({}), { data: { list: [{ name: 'a' }, { name: 'b' }] } })
    await wrapper.setData({ 'list.0.name': 'z' })
    await wrapper.setData({ 'list[1].name': 'y' })

    expect(Array.isArray(wrapper.data().list)).toBe(true)
    expect(wrapper.data().list).toEqual([{ name: 'z' }, { name: 'y' }])
    expect(wrapper.vm.list[1].name).toBe('y')

    await wrapper.setData({ 'created.0': { name: 'first' } })
    expect((wrapper.data() as Record<string, any>).created).toEqual([{ name: 'first' }])
    wrapper.unmount()

    const component = mountComponent({
      data: { list: [{ name: 'a' }] },
      setup() {
        return {}
      },
    })
    await component.setData({ 'list[0].name': 'z' })

    expect(Array.isArray(component.data().list)).toBe(true)
    expect(component.data().list).toEqual([{ name: 'z' }])
    component.unmount()
  })
})

describe('flushPromises()', () => {
  it('waits for a setTimeout(0) callback after the Wevu queue', async () => {
    const wrapper = mountComposable(() => ({ ready: true }))
    let macroTaskSettled = false
    setTimeout(() => {
      macroTaskSettled = true
    }, 0)

    await flushPromises()

    expect(macroTaskSettled).toBe(true)
    wrapper.unmount()
  })
})

describe('triggerHook() validation', () => {
  it('rejects unknown lifecycle hook names with the available list', async () => {
    const wrapper = mountComposable(() => ({ ready: true }))

    await expect(wrapper.triggerHook('onNope' as any)).rejects.toThrow(/未知的生命周期 hook/)
    await expect(wrapper.triggerHook('onNope' as any)).rejects.toThrow(/onReady/)
    wrapper.unmount()
  })

  it('allows hook keys the runtime registered even when absent from the known list', async () => {
    const wrapper = mountComposable(() => ({ ready: true }))
    const bucket = ((wrapper.host as any)[WEVU_HOOKS_KEY] ??= {}) as Record<string, () => void>
    let calls = 0
    bucket.__wevuFutureHook = () => {
      calls += 1
    }

    // 校验以“runtime 实际注册”为准：wevu 新增生命周期时不会误判为未知名称。
    await wrapper.triggerHook('__wevuFutureHook' as any)
    expect(calls).toBe(1)
    wrapper.unmount()
  })
})
