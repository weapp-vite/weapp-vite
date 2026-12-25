import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { normalizeWxmlExpression } from './wxml'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 120)

const safeTextArb = fc.stringMatching(/^[a-z0-9 _-]{0,8}$/)

const leafExprArb = fc.oneof(
  fc.constant('a'),
  fc.constant('b'),
  fc.constant('obj?.x'),
  fc.constant('obj?.nested?.y'),
  fc.constant('obj?.items?.[0]'),
  fc.constant('fn?.(a)'),
  fc.constant('1_000'),
  fc.constant('0x10'),
  fc.constant('0b101'),
  fc.integer({ min: -20, max: 20 }).map(String),
  safeTextArb.map(s => `'${s}'`),
)

const wxmlExprArb: fc.Arbitrary<string> = fc.letrec(tie => ({
  expr: fc.oneof(
    { depthSize: 'small' },
    leafExprArb,
    fc.tuple(tie('expr'), tie('expr')).map(([l, r]) => `(${l} ?? ${r})`),
    fc.tuple(safeTextArb, tie('expr'), safeTextArb).map(([pre, mid, post]) => `\`${pre}\${${mid}}${post}\``),
    fc.tuple(tie('expr'), tie('expr'), tie('expr')).map(([cond, yes, no]) => `(${cond} ? ${yes} : ${no})`),
  ),
})).expr

const runtimeEnvArb = fc.record({
  a: fc.oneof(fc.integer({ min: -5, max: 5 }), fc.constant(0), fc.constant(''), fc.constant(null), fc.constant(undefined)),
  b: fc.oneof(fc.integer({ min: -5, max: 5 }), fc.constant('fallback'), fc.constant(null), fc.constant(undefined)),
  obj: fc.oneof(
    fc.constant(null),
    fc.constant(undefined),
    fc.record({
      x: fc.oneof(fc.integer({ min: 0, max: 10 }), fc.constant(null), fc.constant(undefined)),
      nested: fc.oneof(
        fc.constant(null),
        fc.constant(undefined),
        fc.record({ y: fc.oneof(fc.string({ maxLength: 5 }), fc.constant(undefined)) }),
      ),
      items: fc.oneof(fc.constant(undefined), fc.array(fc.integer({ min: 1, max: 9 }), { maxLength: 3 })),
    }),
  ),
  hasFn: fc.boolean(),
})

function evalExpr(code: string, env: { a: unknown, b: unknown, obj: unknown, fn: ((v: unknown) => unknown) | undefined }) {
  // eslint-disable-next-line no-new-func
  return new Function('a', 'b', 'obj', 'fn', `return (${code})`)(env.a, env.b, env.obj, env.fn)
}

describe('normalizeWxmlExpression property-based invariants', () => {
  it('lowers ES2020/TS template expressions to semantically equivalent WXML-safe expressions', async () => {
    await fc.assert(
      fc.asyncProperty(wxmlExprArb, runtimeEnvArb, async (expr, rawEnv) => {
        const normalized = normalizeWxmlExpression(expr)

        // 1. 降级后不能残留 WXML 不支持的语法
        expect(normalized).not.toContain('?.')
        expect(normalized).not.toContain('??')
        expect(normalized).not.toContain('`')

        // 2. 幂等性：再次规范化输出完全一致
        expect(normalizeWxmlExpression(normalized)).toBe(normalized)

        // 3. 运行时求值语义等价
        const env = {
          a: rawEnv.a,
          b: rawEnv.b,
          obj: rawEnv.obj,
          fn: rawEnv.hasFn ? (v: unknown) => `fn:${String(v)}` : undefined,
        }
        const expected = evalExpr(expr, env)
        const actual = evalExpr(normalized, env)
        expect(actual).toEqual(expected)
      }),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('rewrites $slots optional and member accesses in a single pass with idempotence', async () => {
    const slotKeyArb = fc.constantFrom('default', 'header', 'footer', 'extra')
    const slotsExprArb = fc.oneof(
      slotKeyArb.map(k => `$slots.${k}`),
      slotKeyArb.map(k => `$slots?.${k}`),
      slotKeyArb.map(k => `$slots['${k}']`),
      slotKeyArb.map(k => `$slots?.${k} ?? 'empty'`),
      slotKeyArb.map(k => `Boolean($slots.${k}) ? $slots.${k} : $slots`),
    )

    await fc.assert(
      fc.asyncProperty(
        slotsExprArb,
        fc.oneof(
          fc.constant(undefined),
          fc.record({
            default: fc.boolean(),
            header: fc.boolean(),
            footer: fc.boolean(),
            extra: fc.boolean(),
          }),
        ),
        async (expr, vueSlots) => {
          const normalized = normalizeWxmlExpression(expr)
          expect(normalized).not.toContain('$slots')
          expect(normalized).not.toContain('?.')
          expect(normalized).not.toContain('??')
          expect(normalizeWxmlExpression(normalized)).toBe(normalized)

          // eslint-disable-next-line no-new-func
          const evaluate = new Function('vueSlots', `return (${normalized})`)
          expect(() => evaluate(vueSlots)).not.toThrow()
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('lowers nested optional chains inside $slots computed properties without leaving ?.', () => {
    const nestedCases = [
      '$slots?.[obj?.key]',
      '$slots?.[getKey?.()]',
      '$slots?.[a?.b?.c]',
    ]
    for (const expr of nestedCases) {
      const normalized = normalizeWxmlExpression(expr)
      expect(normalized).not.toContain('?.')
      expect(normalized).not.toContain('$slots')
      expect(normalizeWxmlExpression(normalized)).toBe(normalized)
    }
  })
})
