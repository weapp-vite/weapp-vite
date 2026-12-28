import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createPinia, defineStore, MutationType, setActivePinia, storeToRefs } from '@/store'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 120)

type StoreOp
  = | { kind: 'patchObj', count: number, label: string }
    | { kind: 'patchFn', delta: number }
    | { kind: 'directRef', count: number }
    | { kind: 'reset' }

const storeOpArb: fc.Arbitrary<StoreOp> = fc.oneof(
  fc.record({
    kind: fc.constant('patchObj' as const),
    count: fc.integer({ min: -50, max: 50 }),
    label: fc.stringMatching(/^[a-z0-9]{0,6}$/),
  }),
  fc.record({
    kind: fc.constant('patchFn' as const),
    delta: fc.integer({ min: -10, max: 10 }),
  }),
  fc.record({
    kind: fc.constant('directRef' as const),
    count: fc.integer({ min: -50, max: 50 }),
  }),
  fc.record({ kind: fc.constant('reset' as const) }),
)

describe('wevu store property-based invariants', () => {
  it('maintains state, getters, storeToRefs, and $subscribe consistency across arbitrary $patch/$reset sequences', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -20, max: 20 }),
        fc.stringMatching(/^[a-z]{1,6}$/),
        fc.array(storeOpArb, { minLength: 1, maxLength: 15 }),
        async (initCount, initLabel, ops) => {
          setActivePinia(createPinia())
          const useCounter = defineStore('pbt-counter', {
            state: () => ({
              count: initCount,
              label: initLabel,
            }),
            getters: {
              doubled(state) {
                return state.count * 2
              },
            },
          })

          const store = useCounter()
          const refs = storeToRefs(store)
          const events: Array<{ type: MutationType, count: number, label: string }> = []
          const unsubscribe = store.$subscribe((mutation, state) => {
            events.push({
              type: mutation.type,
              count: state.count,
              label: state.label,
            })
          })

          const oracle = { count: initCount, label: initLabel }

          for (const op of ops) {
            const beforeEvents = events.length
            switch (op.kind) {
              case 'patchObj':
                store.$patch({ count: op.count, label: op.label })
                oracle.count = op.count
                oracle.label = op.label
                expect(events.length).toBe(beforeEvents + 1)
                expect(events.at(-1)?.type).toBe(MutationType.patchObject)
                break
              case 'patchFn':
                store.$patch((state) => {
                  state.count += op.delta
                })
                oracle.count += op.delta
                expect(events.length).toBe(beforeEvents + 1)
                expect(events.at(-1)?.type).toBe(MutationType.patchFunction)
                break
              case 'directRef':
                refs.count.value = op.count
                oracle.count = op.count
                break
              case 'reset':
                store.$reset()
                oracle.count = initCount
                oracle.label = initLabel
                break
            }

            // 不变量：state、storeToRefs 与 getter 始终与模型严格一致
            expect(store.count).toBe(oracle.count)
            expect(store.label).toBe(oracle.label)
            expect(refs.count.value).toBe(oracle.count)
            expect(refs.label.value).toBe(oracle.label)
            expect(store.doubled).toBe(oracle.count * 2)
          }

          // 退订后不再接收任何变更通知
          const countAfterUnsub = events.length
          unsubscribe()
          store.$patch({ count: oracle.count + 1 })
          expect(events.length).toBe(countAfterUnsub)
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })
})
