import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { reactive, ref } from '@/reactivity'
import { diffSnapshots, toPlain } from '@/runtime/diff'
import { markNoSetData } from '@/runtime/noSetData'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 120)

const safeKeyArb = fc.stringMatching(/^[a-z][a-z0-9_]{0,6}$/)

const primitiveValueArb = fc.oneof(
  fc.integer({ min: -1000, max: 1000 }),
  fc.double({ noNaN: false, noDefaultInfinity: true }),
  fc.boolean(),
  fc.string({ maxLength: 16 }),
  fc.constant(null),
  fc.constant(undefined),
)

const stateValueArb: fc.Arbitrary<any> = fc.letrec(tie => ({
  value: fc.oneof(
    { depthSize: 'small' },
    primitiveValueArb,
    fc.array(tie('value'), { maxLength: 5 }),
    fc.dictionary(safeKeyArb, tie('value'), { maxKeys: 5 }),
  ),
})).value

const stateRecordArb = fc.dictionary(safeKeyArb, stateValueArb, { maxKeys: 6 })

function cloneState<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(item => cloneState(item)) as T
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {}
    for (const key of Object.keys(value as Record<string, any>)) {
      out[key] = cloneState((value as Record<string, any>)[key])
    }
    return out as T
  }
  return value
}

function isPlainRecord(value: unknown): value is Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}

/**
 * 按小程序 `setData` 的点路径语义将 diff patch 回放到快照副本上。
 */
function applySetDataPatch(base: Record<string, any>, patch: Record<string, any>): Record<string, any> {
  const result = cloneState(base)
  for (const [dotPath, value] of Object.entries(patch)) {
    const segments = dotPath.split('.')
    let cursor: Record<string, any> = result
    for (let i = 0; i < segments.length - 1; i++) {
      const seg = segments[i]
      if (!isPlainRecord(cursor[seg])) {
        cursor[seg] = {}
      }
      cursor = cursor[seg]
    }
    cursor[segments.at(-1)!] = cloneState(value)
  }
  return result
}

function assertNormalizedEquivalent(patched: any, next: any) {
  if (next === undefined) {
    expect(patched).toBeNull()
    return
  }
  if (Number.isNaN(next)) {
    expect(Number.isNaN(patched)).toBe(true)
    return
  }
  if (Array.isArray(next)) {
    expect(Array.isArray(patched)).toBe(true)
    expect(patched).toHaveLength(next.length)
    for (let i = 0; i < next.length; i++) {
      if (Number.isNaN(next[i])) {
        expect(Number.isNaN(patched[i])).toBe(true)
      }
      else {
        expect(patched[i]).toEqual(next[i])
      }
    }
    return
  }
  if (isPlainRecord(next)) {
    expect(isPlainRecord(patched)).toBe(true)
    for (const key of Object.keys(next)) {
      assertNormalizedEquivalent(patched[key], next[key])
    }
    for (const key of Object.keys(patched)) {
      if (!Object.hasOwn(next, key)) {
        // 小程序 setData 通过置 null 表达删除键，绝不能残留旧非空值。
        expect(patched[key]).toBeNull()
      }
    }
    return
  }
  expect(Object.is(patched, next)).toBe(true)
}

describe('runtime: diffSnapshots & toPlain property tests', () => {
  it('soundness: applying diffSnapshots(toPlain(prev), toPlain(next)) reconstructs normalized next snapshot', async () => {
    await fc.assert(
      fc.property(stateRecordArb, stateRecordArb, (prevRaw, nextRaw) => {
        const prev = toPlain(prevRaw)
        const next = toPlain(nextRaw)
        const diff = diffSnapshots(prev, next)
        const patched = applySetDataPatch(prev, diff)
        assertNormalizedEquivalent(patched, next)
      }),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('minimality: diffSnapshots(state, clone(state)) is always empty and emits no ancestor/descendant conflicts', async () => {
    await fc.assert(
      fc.property(stateRecordArb, stateRecordArb, (prevRaw, nextRaw) => {
        const prev = toPlain(prevRaw)
        const next = toPlain(nextRaw)
        expect(diffSnapshots(prev, cloneState(prev))).toEqual({})

        const diff = diffSnapshots(prev, next)
        const keys = Object.keys(diff)
        for (const key of keys) {
          expect(diff[key]).not.toBeUndefined()
          const prefix = `${key}.`
          for (const other of keys) {
            if (other !== key) {
              expect(other.startsWith(prefix)).toBe(false)
            }
          }
        }
      }),
      { seed: PBT_SEED + 1, numRuns: PBT_RUNS },
    )
  })

  it('skipKeys isolation: skipped top-level keys never appear in emitted patch paths', async () => {
    await fc.assert(
      fc.property(
        stateRecordArb,
        stateRecordArb,
        fc.array(safeKeyArb, { maxLength: 4 }),
        (prevRaw, nextRaw, skippedList) => {
          const skipKeys = new Set(skippedList)
          const diff = diffSnapshots(toPlain(prevRaw), toPlain(nextRaw), { skipKeys })
          for (const patchPath of Object.keys(diff)) {
            const topKey = patchPath.split('.')[0]
            expect(skipKeys.has(topKey)).toBe(false)
          }
        },
      ),
      { seed: PBT_SEED + 2, numRuns: PBT_RUNS },
    )
  })

  it('toPlain idempotence, reactive cache parity, and special value safety', async () => {
    const richValueArb = fc.record({
      num: fc.oneof(fc.integer(), fc.constant(Number.NaN), fc.constant(-0)),
      big: fc.bigInt({ min: -(10n ** 20n), max: 10n ** 20n }),
      date: fc.date({ noInvalidDate: true }),
      text: fc.string({ maxLength: 20 }),
      items: fc.array(fc.oneof(fc.integer(), fc.string({ maxLength: 8 }), fc.constant(null)), { maxLength: 5 }),
      nested: fc.dictionary(safeKeyArb, fc.oneof(fc.integer(), fc.boolean(), fc.string({ maxLength: 8 })), { maxKeys: 4 }),
    })

    await fc.assert(
      fc.property(richValueArb, fc.integer(), (input, delta) => {
        const plainOnce = toPlain(input)
        const plainTwice = toPlain(plainOnce)
        expect(plainTwice).toEqual(plainOnce)

        // 验证带 cache 的 reactive 对象在变更前后与无缓存结果严格一致
        const count = ref(delta)
        const state = reactive({
          ...cloneState(input),
          count,
          skipped: markNoSetData({ secret: delta }),
        })
        const cache = new WeakMap<object, { version: number, value: any }>()
        const cacheEligibility = new WeakMap<object, boolean>()

        const firstCached = toPlain(state, new WeakMap(), { cache, cacheEligibility })
        const firstUncached = toPlain(state)
        expect(firstCached).toEqual(firstUncached)
        expect(firstCached.skipped).toBeUndefined()

        count.value = delta + 1
        state.nested.mutated = delta
        const secondCached = toPlain(state, new WeakMap(), { cache, cacheEligibility })
        const secondUncached = toPlain(state)
        expect(secondCached).toEqual(secondUncached)
        expect(secondCached.count).toBe(delta + 1)
        expect(secondCached.nested.mutated).toBe(delta)
      }),
      { seed: PBT_SEED + 3, numRuns: PBT_RUNS },
    )
  })

  it('handles circular references and arbitrary unicode keys without throwing or leaking undefined', async () => {
    await fc.assert(
      fc.property(
        fc.dictionary(fc.string({ minLength: 1, maxLength: 10 }), fc.oneof(fc.integer(), fc.string({ maxLength: 8 }), fc.constant(undefined)), { maxKeys: 5 }),
        (record) => {
          const cyclic: Record<string, any> = { ...record }
          cyclic.self = cyclic
          const plain = toPlain(cyclic)
          expect(plain.self).toBeUndefined()

          const diff = diffSnapshots({}, plain)
          for (const value of Object.values(diff)) {
            expect(value).not.toBeUndefined()
          }
        },
      ),
      { seed: PBT_SEED + 4, numRuns: PBT_RUNS },
    )
  })
})
