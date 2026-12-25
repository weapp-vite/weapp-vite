import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { batch, computed, effect, effectScope, reactive, ref, stop, watch, watchEffect } from '@/reactivity'
import { nextTick } from '@/scheduler'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 120)

type MutationOp
  = | { kind: 'setA', value: number }
    | { kind: 'setB', value: number }
    | { kind: 'setFactor', value: number }
    | { kind: 'toggleFlag' }

const mutationOpArb: fc.Arbitrary<MutationOp> = fc.oneof(
  fc.record({ kind: fc.constant('setA' as const), value: fc.integer({ min: -50, max: 50 }) }),
  fc.record({ kind: fc.constant('setB' as const), value: fc.integer({ min: -50, max: 50 }) }),
  fc.record({ kind: fc.constant('setFactor' as const), value: fc.integer({ min: -5, max: 5 }) }),
  fc.record({ kind: fc.constant('toggleFlag' as const) }),
)

function applyOp(
  state: { a: number, b: number, flag: boolean },
  factor: { value: number },
  op: MutationOp,
) {
  switch (op.kind) {
    case 'setA':
      state.a = op.value
      break
    case 'setB':
      state.b = op.value
      break
    case 'setFactor':
      factor.value = op.value
      break
    case 'toggleFlag':
      state.flag = !state.flag
      break
  }
}

describe('wevu reactivity & scheduler property-based invariants', () => {
  it('converges diamond computed DAGs identically to synchronous recomputation across arbitrary mutations', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -20, max: 20 }),
        fc.integer({ min: -20, max: 20 }),
        fc.integer({ min: -5, max: 5 }),
        fc.boolean(),
        fc.array(fc.array(mutationOpArb, { minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 8 }),
        async (initA, initB, initFactor, initFlag, batches) => {
          const state = reactive({ a: initA, b: initB, flag: initFlag })
          const factor = ref(initFactor)

          const sum = computed(() => state.a + state.b)
          const diff = computed(() => state.a - state.b)
          const combined = computed(() => (state.flag ? sum.value * factor.value : diff.value + factor.value))

          const oracle = { a: initA, b: initB, flag: initFlag }
          const oracleFactor = { value: initFactor }
          const expectedCombined = () => (oracle.flag
            ? (oracle.a + oracle.b) * oracleFactor.value
            : (oracle.a - oracle.b) + oracleFactor.value)

          expect(combined.value).toBe(expectedCombined())

          for (const ops of batches) {
            batch(() => {
              for (const op of ops) {
                applyOp(state, factor, op)
                applyOp(oracle, oracleFactor, op)
              }
            })
            expect(sum.value).toBe(oracle.a + oracle.b)
            expect(diff.value).toBe(oracle.a - oracle.b)
            expect(combined.value).toBe(expectedCombined())
          }
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('deduplicates same-tick mutations in batch() so sync effects observe only the final state', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: -100, max: 100 }), { minLength: 2, maxLength: 12 }),
        async (values) => {
          const state = reactive({ a: 0, b: 0 })
          const observed: Array<[number, number]> = []

          const runner = effect(() => {
            observed.push([state.a, state.b])
          })
          // 初始执行一次
          expect(observed).toHaveLength(1)

          const finalVal = values.at(-1)!
          batch(() => {
            for (const v of values) {
              state.a = v
              state.b = v * 2
            }
          })

          // batch 内所有写入最多触发一次重新求值，且不会观察到 a 与 b 不一致的中间态
          expect(observed.length).toBeLessThanOrEqual(2)
          for (const [a, b] of observed) {
            expect(b).toBe(a * 2)
          }
          expect(observed.at(-1)).toEqual([finalVal, finalVal * 2])

          stop(runner)
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('coalesces same-tick writes for async watch and converges after nextTick', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -50, max: 50 }),
        fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 1, maxLength: 10 }),
        async (initial, writes) => {
          const count = ref(initial)
          const seen: number[] = []

          const stopWatch = watch(count, (nextVal) => {
            seen.push(nextVal)
          })

          for (const w of writes) {
            count.value = w
          }
          await nextTick()

          const finalVal = writes.at(-1)!
          // 同一微任务批次内异步 watch 最多触发一次
          expect(seen.length).toBeLessThanOrEqual(1)
          if (finalVal !== initial) {
            expect(seen).toEqual([finalVal])
          }

          stopWatch()
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('guarantees zero leaked callbacks after effectScope.stop() or stop()', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(mutationOpArb, { minLength: 1, maxLength: 10 }),
        fc.array(mutationOpArb, { minLength: 1, maxLength: 10 }),
        async (beforeStopOps, afterStopOps) => {
          const state = reactive({ a: 1, b: 2, flag: true })
          const factor = ref(3)
          let callsAfterStop = 0
          let stopped = false

          const scope = effectScope()
          scope.run(() => {
            watchEffect(() => {
              void (state.a + state.b + factor.value + (state.flag ? 1 : 0))
              if (stopped) {
                callsAfterStop += 1
              }
            })
            watch(() => state.a, () => {
              if (stopped) {
                callsAfterStop += 1
              }
            })
          })

          for (const op of beforeStopOps) {
            applyOp(state, factor, op)
          }
          await nextTick()

          stopped = true
          scope.stop()

          for (const op of afterStopOps) {
            applyOp(state, factor, op)
          }
          await nextTick()

          expect(callsAfterStop).toBe(0)
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })
})
