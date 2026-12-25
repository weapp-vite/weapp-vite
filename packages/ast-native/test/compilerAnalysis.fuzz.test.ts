import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse, traverse } from '../../ast/src/babel'
import {
  collectOnPageScrollWarningsWithBabel,
  collectOnPageScrollWarningsWithNative,
} from '../../ast/src/operations/onPageScroll'
import {
  analyzeCompilerScriptsNative,
  collectOnPageScrollDiagnosticsNative,
} from '../index.js'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 100)

const identArb = fc.stringMatching(/^[A-Z][a-zA-Z0-9]{1,8}$/)
const tagKeyArb = fc.oneof(
  identArb,
  fc.stringMatching(/^[a-z][a-z0-9-]{1,8}$/).map(k => JSON.stringify(k)),
)

const compilerScriptArb = fc.record({
  prefix: fc.constantFrom('', '// 中文😀\n', 'const emoji = "🌞";\r\n', '/* block */ '),
  imports: fc.array(
    fc.record({
      local: identArb,
      source: fc.constantFrom('./card.vue', '../badge.vue', 'wevu', './中文-😀.vue'),
      kind: fc.constantFrom<'default' | 'named' | 'namespace'>('default', 'named', 'namespace'),
      typeOnly: fc.boolean(),
    }),
    { maxLength: 3 },
  ),
  topDefineOptionsCount: fc.integer({ min: 0, max: 2 }),
  nestedDefineOptions: fc.boolean(),
  components: fc.uniqueArray(fc.tuple(tagKeyArb, identArb), {
    maxLength: 3,
    selector: ([key]) => key.replace(/^"|"$/g, ''),
  }),
  scrollBody: fc.constantFrom(
    '',
    'this.setData({ top: 1 })',
    'wx.getStorageSync("k")',
    'this.setData({ top: 1 }); wx.getSystemInfoSync()',
    'const ok = 1',
  ),
  includeScrollHook: fc.boolean(),
  useCrlf: fc.boolean(),
}).map(({
  prefix,
  imports,
  topDefineOptionsCount,
  nestedDefineOptions,
  components,
  scrollBody,
  includeScrollHook,
  useCrlf,
}) => {
  const lines: string[] = []
  const usedLocals = new Set<string>()
  for (const imp of imports) {
    if (usedLocals.has(imp.local)) {
      continue
    }
    usedLocals.add(imp.local)
    const typeKw = imp.typeOnly ? 'type ' : ''
    if (imp.kind === 'default') {
      lines.push(`import ${typeKw}${imp.local} from '${imp.source}'`)
    }
    else if (imp.kind === 'namespace') {
      lines.push(`import ${typeKw}* as ${imp.local} from '${imp.source}'`)
    }
    else {
      lines.push(`import ${typeKw}{ ${imp.local} } from '${imp.source}'`)
    }
  }
  for (let i = 0; i < topDefineOptionsCount; i++) {
    lines.push(`defineOptions({ name: "Comp${i}😀" });`)
  }
  if (nestedDefineOptions) {
    lines.push('function helper() { defineOptions({ name: "nested" }); }')
  }
  if (includeScrollHook) {
    lines.push(`onPageScroll(() => { ${scrollBody} });`)
  }
  if (components.length > 0) {
    const entries = components.map(([k, v]) => `${k}: ${v}`).join(', ')
    lines.push(`export default { components: { ${entries} } }`)
  }
  return prefix + lines.join(useCrlf ? '\r\n' : '\n')
})

function collectExpectedDefineOptionsSpans(code: string) {
  const ast = parse(code, BABEL_TS_MODULE_PARSER_OPTIONS)
  const spans: Array<{ start: number, end: number }> = []
  traverse(ast, {
    CallExpression(path) {
      if (
        path.node.callee.type === 'Identifier'
        && path.node.callee.name === 'defineOptions'
        && path.parentPath.isExpressionStatement()
        && path.parentPath.parentPath?.isProgram()
      ) {
        spans.push({ start: path.parentPath.node.start!, end: path.parentPath.node.end! })
      }
    },
  })
  return spans
}

function collectExpectedRegisteredComponents(code: string) {
  const ast = parse(code, BABEL_TS_MODULE_PARSER_OPTIONS)
  const expected: Array<{ name: string, local: string }> = []
  traverse(ast, {
    ExportDefaultDeclaration(path) {
      const declaration = path.node.declaration
      if (declaration.type !== 'ObjectExpression') {
        return
      }
      for (const property of declaration.properties) {
        if (
          property.type !== 'ObjectProperty'
          || !(
            (property.key.type === 'Identifier' && property.key.name === 'components')
            || (property.key.type === 'StringLiteral' && property.key.value === 'components')
          )
          || property.value.type !== 'ObjectExpression'
        ) {
          continue
        }
        for (const registration of property.value.properties) {
          if (registration.type === 'ObjectProperty' && registration.value.type === 'Identifier') {
            const key = registration.key
            if (key.type === 'Identifier' || key.type === 'StringLiteral') {
              expected.push({
                name: key.type === 'Identifier' ? key.name : key.value,
                local: registration.value.name,
              })
            }
          }
        }
      }
    },
  })
  return expected
}

describe('ast-native compilerAnalysis & onPageScroll differential fuzzing', () => {
  it('matches Babel defineOptions spans, registeredComponents, and onPageScroll warnings', async () => {
    await fc.assert(
      fc.property(compilerScriptArb, (code) => {
        const [summary] = analyzeCompilerScriptsNative([{
          code,
          filename: 'component.ts',
          collectOnPageScrollDiagnostics: true,
        }])
        expect(summary).not.toBeNull()
        expect(summary!.defineOptionsStatements).toEqual(collectExpectedDefineOptionsSpans(code))
        if (summary!.registeredComponents !== undefined) {
          expect(summary!.registeredComponents).toEqual(collectExpectedRegisteredComponents(code))
        }

        const directDiagnostics = collectOnPageScrollDiagnosticsNative(code, 'component.ts')
        expect(summary!.onPageScrollDiagnostics).toEqual(directDiagnostics)

        if (directDiagnostics) {
          const nativeWarnings = collectOnPageScrollWarningsWithNative(code, 'component.ts', directDiagnostics)
          const babelWarnings = collectOnPageScrollWarningsWithBabel(code, 'component.ts')
          expect(nativeWarnings).toEqual(babelWarnings)
        }
      }),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('isolates syntax errors and lone surrogates per batch item without corrupting valid neighbors', async () => {
    await fc.assert(
      fc.property(
        compilerScriptArb,
        fc.constantFrom('const =', 'export default {{{', 'defineOptions({ name: "\uD800" })', 'import X from "./\uDC00"'),
        (validCode, brokenCode) => {
          const singleValid = analyzeCompilerScriptsNative([{ code: validCode, filename: 'ok.ts' }])[0]
          const batch = analyzeCompilerScriptsNative([
            { code: brokenCode, filename: 'bad1.ts' },
            { code: validCode, filename: 'ok.ts' },
            { code: brokenCode, filename: 'bad2.ts' },
          ])
          expect(batch).toHaveLength(3)
          expect(batch[0]).toBeNull()
          expect(batch[2]).toBeNull()
          expect(batch[1]).toEqual(singleValid)
        },
      ),
      { seed: PBT_SEED + 1, numRuns: Math.min(PBT_RUNS, 50) },
    )
  })
})
