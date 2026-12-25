import * as fc from 'fast-check'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { compileVueStyleToWxss, transformVueDeepSelectors } from './style'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 80)

const classNameArb = fc.stringMatching(/^[a-z][a-z0-9-]{0,8}$/)
const htmlTagArb = fc.constantFrom('div', 'span', 'p', 'section', 'view', 'text')
const colorArb = fc.constantFrom('#111', '#fff', 'red', 'blue', 'transparent')

const deepSelectorArb = fc.oneof(
  fc.tuple(classNameArb, classNameArb).map(([a, b]) => `.${a} :deep(.${b})`),
  fc.tuple(classNameArb, htmlTagArb).map(([a, tag]) => `.${a} :deep(${tag})`),
  fc.tuple(classNameArb, classNameArb).map(([a, b]) => `.${a} ::v-deep(.${b})`),
  fc.tuple(htmlTagArb, classNameArb).map(([tag, b]) => `${tag} > .${b}`),
)

describe('vue style compiler property-based invariants', () => {
  it('transformVueDeepSelectors is idempotent, removes :deep/::v-deep, and always emits valid CSS', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(deepSelectorArb, colorArb), { minLength: 1, maxLength: 5 }),
        async (rules) => {
          const css = rules.map(([sel, color]) => `${sel} { color: ${color}; }`).join('\n')
          const once = transformVueDeepSelectors(css)
          const twice = transformVueDeepSelectors(once)

          // 1. 幂等性
          expect(twice).toBe(once)
          // 2. 不残留 :deep / ::v-deep 伪类
          expect(once).not.toContain(':deep(')
          expect(once).not.toContain('::v-deep(')
          // 3. 输出必须可被 PostCSS 合法解析
          expect(() => postcss.parse(once)).not.toThrow()
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('compileVueStyleToWxss scoped mode injects scope attr and preserves @keyframes validity', async () => {
    await fc.assert(
      fc.asyncProperty(
        classNameArb,
        classNameArb,
        fc.stringMatching(/^[a-f0-9]{8}$/),
        async (cls, anim, scopeHash) => {
          const css = [
            `.${cls} { animation: ${anim} 1s linear; color: red; }`,
            `@keyframes ${anim} { from { opacity: 0; } to { opacity: 1; } }`,
          ].join('\n')

          const result = await compileVueStyleToWxss(
            {
              type: 'style',
              content: css,
              loc: { source: css, start: { column: 1, line: 1, offset: 0 }, end: { column: 1, line: 2, offset: css.length } },
              attrs: { scoped: true },
              scoped: true,
            },
            { id: scopeHash, scoped: true, filename: '/project/src/demo.vue' },
          )

          // 1. 输出可被 PostCSS 合法解析
          const root = postcss.parse(result.code)
          // 2. 注入了 scoped 属性选择器
          expect(result.code).toContain(`[data-v-${scopeHash}]`)
          // 3. @keyframes 规则保留完整
          let keyframesCount = 0
          root.walkAtRules('keyframes', () => {
            keyframesCount += 1
          })
          expect(keyframesCount).toBe(1)
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })
})
