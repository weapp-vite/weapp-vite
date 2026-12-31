import { describe, expect, it, vi } from 'vitest'
import { reactive, ref, toRaw } from '@/reactivity'
import { addMutationRecorder, mutationRecorders, removeMutationRecorder } from '@/reactivity/reactive/mutation'
import { bumpAncestorVersions, bumpRawVersion, getRawVersion, recordParentLink, resolvePathToTarget } from '@/reactivity/reactive/patchState'

describe('reactivity: patch state helpers', () => {
  it('tracks mutation recorders', () => {
    const recorder = vi.fn()
    addMutationRecorder(recorder)
    expect(mutationRecorders.has(recorder)).toBe(true)
    removeMutationRecorder(recorder)
    expect(mutationRecorders.has(recorder)).toBe(false)
  })

  it('resolves paths for unique parents', () => {
    const root = {}
    const child = {}
    recordParentLink(child, root, 'child')

    expect(resolvePathToTarget(root, child)).toEqual(['child'])
  })

  it('returns undefined path for multi-parent nodes', () => {
    const parentA = {}
    const parentB = {}
    const child = {}
    recordParentLink(child, parentA, 'a')
    recordParentLink(child, parentB, 'b')

    expect(resolvePathToTarget(parentA, child)).toBeUndefined()
  })

  it('resolves reused rows against the live list and preserves aliases until detached', () => {
    const row = { count: 0 }
    const first = [row, { count: 1 }]
    const root = { list: first, other: first }
    const state = reactive(root)
    expect(state.other[0]).toBe(state.list[0])
    state.list = [...state.list].reverse()
    expect(toRaw(state.list[1])).toBe(row)
    expect(resolvePathToTarget(root, row)).toBeUndefined()
    state.other = []
    expect(resolvePathToTarget(root, row)).toEqual(['list', '1'])
    for (let i = 0; i < 8; i++) {
      state.list = [...state.list].reverse()
      const index = i % 2
      expect(toRaw(state.list[index])).toBe(row)
      expect(resolvePathToTarget(root, row)).toEqual(['list', String(index)])
    }
    state.other = first
    expect(toRaw(state.other[0])).toBe(row)
    expect(resolvePathToTarget(root, row)).toBeUndefined()
  })

  it('moves a reused row out of replaced ref roots and nested containers', () => {
    const item = { count: 0 }
    const rows = ref([item])
    const state = reactive({ box: { rows: [{ count: 1 }] } })
    const child = toRaw(state.box.rows[0]!)
    for (let i = 0; i < 8; i++) {
      rows.value = [...rows.value]
      state.box = { rows: [...state.box.rows] }
      expect(toRaw(rows.value[0]!)).toBe(item)
      expect(resolvePathToTarget(toRaw(rows.value), item)).toEqual(['0'])
      expect(toRaw(state.box.rows[0]!)).toBe(child)
      expect(resolvePathToTarget(toRaw(state), child)).toEqual(['box', 'rows', '0'])
    }
  })

  it('records updates under the replacement ref root rather than its discarded predecessor', () => {
    const rows = ref([{ count: 0 }])
    const before = toRaw(rows.value)
    rows.value = [...rows.value]
    const notify = vi.fn()
    addMutationRecorder(notify)
    try {
      rows.value[0]!.count++
      expect(notify).toHaveBeenCalledOnce()
      expect(notify.mock.calls[0]![0].root).toBe(toRaw(rows.value))
      expect(notify.mock.calls[0]![0].root).not.toBe(before)
    }
    finally {
      removeMutationRecorder(notify)
    }
  })

  it.each([true, false])('records deep mutations after attaching a former ref root beneath another state (cached: %s)', (cached) => {
    const row = { a: { b: { n: 0 } } }
    const holder = ref<typeof row | null>(row)
    const old = holder.value!
    const deep = old.a.b
    holder.value = null
    const state = reactive({ box: {} as typeof row })
    state.box = old
    const notify = vi.fn()
    addMutationRecorder(notify)
    try {
      const target = cached ? deep : state.box.a.b
      target.n++
      expect(notify.mock.calls[0]![0].root).toBe(toRaw(state))
      expect(notify.mock.calls[0]![0].path).toBe('box.a.b.n')
    }
    finally {
      removeMutationRecorder(notify)
    }
  })

  it('clears detached root state when a previously detached raw object is reassigned to a ref', () => {
    const row = { count: 0 }
    const first = [row]
    const holder = ref<typeof first | null>(first)
    expect(toRaw(holder.value![0]!)).toBe(row)
    holder.value = null
    holder.value = first
    const other = reactive({ item: row })
    expect(toRaw(other.item)).toBe(row)
    // row 同时挂载在 holder 与 other 下，应被识别为多父节点而非误判 holder 已脱离。
    expect(resolvePathToTarget(toRaw(other), row)).toBeUndefined()
    other.item = { count: 1 }
    expect(resolvePathToTarget(first, row)).toEqual(['0'])
  })

  it('bumps versions for ancestors', () => {
    const root = {}
    const child = {}
    recordParentLink(child, root, 'child')

    bumpRawVersion(root)
    expect(getRawVersion(root)).toBe(1)
    bumpAncestorVersions(child)
    expect(getRawVersion(root)).toBe(2)
  })
})
