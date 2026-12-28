import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { normalizeJsExpressionWithContext } from './js'
import { generateExpression, parseBabelExpressionFile } from './parse'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 120)

function createContext(overrides: Record<string, any> = {}) {
  return {
    diagnostics: [],
    filename: '/project/src/demo.vue',
    rewriteScopedSlot: false,
    scopeStack: [],
    slotPropStack: [],
    forStack: [],
    inlineExpressions: [],
    inlineExpressionSeed: 0,
    ...overrides,
  } as any
}

const stateIdArb = fc.constantFrom('count', 'title', 'flag', 'items')
const globalCallArb = fc.constantFrom(
  'Math.max(1, 2)',
  'JSON.stringify(count)',
  'Number(flag)',
  'Array.isArray(items)',
)
const propKeyArb = fc.constantFrom('label', 'active', 'size', 'theme')

const jsExprArb: fc.Arbitrary<string> = fc.letrec(tie => ({
  expr: fc.oneof(
    { depthSize: 'small' },
    stateIdArb,
    globalCallArb,
    fc.constant('item.name'),
    fc.constant('idx + 1'),
    fc.tuple(propKeyArb, stateIdArb).map(([k, v]) => `({ ${k}: ${v} })`),
    fc.tuple(stateIdArb).map(([v]) => `((x) => x + ${v})(1)`),
    fc.tuple(tie('expr'), tie('expr')).map(([l, r]) => `(${l} ? ${r} : 0)`),
  ),
})).expr

describe('normalizeJsExpressionWithContext property-based invariants', () => {
  it('always produces parseable JS while preserving globals, arrow params, v-for locals, and object keys', async () => {
    await fc.assert(
      fc.asyncProperty(
        jsExprArb,
        fc.constantFrom<'default' | 'helper'>('default', 'helper'),
        fc.boolean(),
        async (expr, runtimePropAccess, unrefMemberAccess) => {
          const context = createContext({
            forStack: [{ item: 'item', index: 'idx', listExp: 'items' }],
          })
          const astNode = normalizeJsExpressionWithContext(expr, context, {
            runtimePropAccess,
            unrefMemberAccess,
            preserveForItems: true,
          })
          expect(astNode).not.toBeNull()

          const output = generateExpression(astNode!)
          // 1. 生成结果必须可被 Babel 合法解析
          expect(parseBabelExpressionFile(output)).not.toBeNull()

          // 2. JS 运行时全局标识符不能被改写为 this.Math / this.JSON 等
          expect(output).not.toMatch(/\bthis\.(?:Math|JSON|Number|Array)\b/)

          // 3. v-for 局部变量与箭头函数形参 x 不能被改写为 this.item / this.idx / this.x
          expect(output).not.toMatch(/\bthis\.(?:item|idx|x)\b/)

          // 4. unrefMemberAccess 模式下方法调用的 callee 不能被错误包裹为 __wevuUnref(obj.fn)(...)
          if (unrefMemberAccess) {
            expect(output).not.toMatch(/__wevuUnref\([^()]*\.(?:max|stringify|isArray)\)\s*\(/)
          }
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('expands shorthand object properties without losing the original property key', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(stateIdArb, { minLength: 1, maxLength: 4 }),
        async (keys) => {
          const expr = `({ ${keys.join(', ')} })`
          const context = createContext()
          const astNode = normalizeJsExpressionWithContext(expr, context, {
            runtimePropAccess: 'helper',
          })
          expect(astNode).not.toBeNull()
          const output = generateExpression(astNode!)
          expect(parseBabelExpressionFile(output)).not.toBeNull()

          for (const key of keys) {
            // 每个简写属性都应保留原始键名并展开为 `key: __wevuUnref(...)`
            expect(output).toContain(`${key}:`)
            expect(output).toContain(`this.${key}`)
          }
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })
})
