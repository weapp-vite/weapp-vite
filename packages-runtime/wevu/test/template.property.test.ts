import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ref } from '@/reactivity'
import { normalizeClass, normalizeStyle, resolvePropValue } from '@/runtime/template'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 150)

const classTokenArb = fc.stringMatching(/^[a-z][a-z0-9_-]{0,10}$/)
const styleKeyArb = fc.oneof(
  fc.constantFrom('color', 'fontSize', 'backgroundColor', 'zIndex', 'marginTop', 'borderRadius'),
  fc.stringMatching(/^--[a-z][a-z0-9-]{0,8}$/),
)
const styleValArb = fc.oneof(
  fc.constantFrom('red', '12px', '0', '100%', 'flex', 'none'),
  fc.integer({ min: 0, max: 100 }),
  fc.constant(null),
  fc.constant(undefined),
)

const classInputArb: fc.Arbitrary<any> = fc.letrec(tie => ({
  cls: fc.oneof(
    { depthSize: 'small' },
    classTokenArb,
    fc.constant(''),
    fc.constant(null),
    fc.constant(undefined),
    fc.dictionary(classTokenArb, fc.boolean(), { maxKeys: 5 }),
    fc.array(tie('cls'), { maxLength: 4 }),
  ),
})).cls

describe('wevu runtime template helpers property-based invariants', () => {
  it('normalizeClass flattens nested strings/objects/arrays/refs without leading or trailing spaces', async () => {
    await fc.assert(
      fc.asyncProperty(classInputArb, async (input) => {
        const plain = normalizeClass(input)
        const viaRef = normalizeClass(ref(input))

        // 1. ref 包装与解包结果完全一致
        expect(viaRef).toBe(plain)
        // 2. 幂等性
        expect(normalizeClass(plain)).toBe(plain)
        // 3. 当非空时首尾无多余空白
        if (plain.length > 0 && typeof input !== 'string') {
          expect(plain).toBe(plain.trim())
        }
      }),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('normalizeStyle preserves CSS custom properties, hyphenates camelCase keys, and skips nullish values', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.dictionary(styleKeyArb, styleValArb, { maxKeys: 6 }),
        async (styleObj) => {
          const out = normalizeStyle(styleObj)
          const viaRef = normalizeStyle(ref(styleObj))

          expect(viaRef).toBe(out)
          expect(normalizeStyle([styleObj])).toBe(out)

          for (const [k, v] of Object.entries(styleObj)) {
            if (v == null) {
              continue
            }
            if (k.startsWith('--')) {
              expect(out).toContain(`${k}:${v}`)
            }
            else {
              const kebab = k.replace(/([A-Z])/g, '-$1').toLowerCase()
              expect(out).toContain(`${kebab}:${v}`)
            }
          }
          expect(out).not.toContain(':null')
          expect(out).not.toContain(':undefined')
          expect(out).not.toContain(';;')
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('resolvePropValue respects preferProps vs state precedence and falls back cleanly', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/),
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 101, max: 200 }),
        fc.integer({ min: 201, max: 300 }),
        async (key, stateVal, propVal, fallbackVal) => {
          const target = {
            __wevuProps: { [key]: propVal },
            $state: { [key]: stateVal },
            [key]: stateVal,
          }
          expect(resolvePropValue(target, key, fallbackVal, false)).toBe(stateVal)
          expect(resolvePropValue(target, key, fallbackVal, true)).toBe(propVal)
          expect(resolvePropValue(null, key, fallbackVal)).toBe(fallbackVal)
          expect(resolvePropValue({}, 'missingKey', fallbackVal)).toBe(fallbackVal)
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('preserves trailing semicolon deduplication and leading/trailing whitespace trimming contracts', () => {
    expect(normalizeStyle({ color: 'red;', background: 'blue' })).toBe('color:red;background:blue')
    expect(normalizeStyle({ color: ['red;', 'green'] })).toBe('color:red;color:green')
    expect(normalizeClass(['  foo  '])).toBe('foo')
    expect(normalizeClass({ ' foo ': true })).toBe('foo')
    expect(normalizeClass(['   '])).toBe('')
  })
})
