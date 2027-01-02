import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { isDeepStrictEqual as eq } from 'node:util'
import { parseSync } from 'oxc-parser'
import { parse } from 'vue/compiler-sfc'
import { collectWevuPageFeatureFlagsFromCode as flags } from '../../packages-runtime/wevu-compiler/src/ast/operations/pageFeatures.ts'
import { WE_VU_PAGE_HOOK_TO_FEATURE as hooks } from '../../packages-runtime/wevu-compiler/src/constants.ts'
import * as A from '../../packages/ast/src/index.ts'

const files = execFileSync('git', [
  'ls-files',
  '-z',
  'apps/**/src/**',
  'templates/**/src/**',
  'e2e-apps/**/src/**',
])
  .toString()
  .split('\0')
  .filter(x => /\.(?:[jt]sx?|vue|wxml)$/.test(x) && !x.endsWith('.d.ts'))
const setups = []
const scripts = []
const wxml = []
const badSfc = []
for (const f of files) {
  const code = readFileSync(f, 'utf8')
  if (f.endsWith('.vue')) {
    const { descriptor: d, errors } = parse(code, { filename: f })
    if (errors.length) {
      badSfc.push(f)
      continue
    }
    for (const block of [d.script, d.scriptSetup]) {
      if (!block?.content?.trim() || block.src) {
        continue
      }
      const row = { f: `${f}.${block.lang || 'js'}`, code: block.content }
      scripts.push(row)
      if (block === d.scriptSetup) {
        const names = new Set()
        const visit = (n) => {
          if (n.type === 1 && n.tagType === 1) {
            names.add(n.tag)
            names.add(n.tag.replace(/(?:^|-)([a-z])/g, (_, c) => c.toUpperCase()))
          }
          for (const x of n.children || []) {
            visit(x)
          }
        }
        if (d.template?.ast) {
          visit(d.template.ast)
        }
        setups.push({ ...row, names })
      }
    }
  }
  else if (f.endsWith('.wxml')) {
    if (code.includes('{{')) {
      wxml.push({ f, code })
    }
  }
  else if (code.trim()) {
    scripts.push({ f, code })
  }
}
const good = []
const bad = [0, 0, 0]
for (const x of scripts) {
  let b = true
  let o = true
  try {
    A.parseJsLike(x.code)
  }
  catch {
    b = false
  }
  try {
    const p = parseSync(x.f, x.code)
    if (p.errors.length) {
      o = false
    }
    else if (!eq(p.program, A.oxcAstEngine.parseJsLike(x.code, x.f))) {
      throw new Error('oxc program mismatch')
    }
  }
  catch {
    o = false
  }
  if (b && o) {
    good.push(x)
  }
  else {
    bad[!b && !o ? 2 : !b ? 0 : 1]++
  }
}
console.log(
  JSON.stringify({
    node: process.version,
    files: files.length,
    invalidSfc: badSfc.length,
    scripts: scripts.length,
    parseBoth: good.length,
    babelOnlyFailure: bad[0],
    oxcOnlyFailure: bad[1],
    bothFail: bad[2],
    bytes: good.reduce((n, x) => n + Buffer.byteLength(x.code), 0),
  }),
)
let sink = 0
let failed = false
function stat(a, p = 0.5) {
  const sorted = a.toSorted((x, y) => x - y)
  return +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3)
}
function bench(label, items, fn, rep = 1) {
  const mismatches = []
  let n = 0
  for (const x of items) {
    const b = fn(x, 'babel')
    const o = fn(x, 'oxc')
    if (!eq(b, o)) {
      mismatches.push(x.f)
    }
    if (b?.size || b?.length || b?.imports?.length || b?.templateTags?.size) {
      n++
    }
  }
  if (!items.length) {
    return
  }
  function test(e) {
    const start = performance.now()
    for (let k = 0; k < rep; k++) {
      for (const x of items) {
        const v = fn(x, e)
        sink
          += typeof v === 'number'
            ? v
            : (v.size ?? v.length ?? v.imports?.length ?? v.templateTags?.size ?? 0)
      }
    }
    return (performance.now() - start) / rep
  }
  const b = []
  const o = []
  for (let i = -8; i < 40; i++) {
    let t, u
    if (i % 2) {
      t = test('babel')
      u = test('oxc')
    }
    else {
      u = test('oxc')
      t = test('babel')
    }
    if (i >= 0) {
      b.push(t)
      o.push(u)
    }
  }
  if (mismatches.length) {
    failed = true
  }
  console.log(
    JSON.stringify({
      label,
      samples: { babel: b, oxc: o },
      n: items.length,
      nonempty: n,
      disagree: mismatches.length,
      first: mismatches.slice(0, 3),
      b50: stat(b),
      o50: stat(o),
      b95: stat(b, 0.95),
      o95: stat(o, 0.95),
      pairedSavings: stat(b.map((x, i) => (1 - o[i] / x) * 100)),
      wins: b.filter((x, i) => x > o[i]).length,
    }),
  )
}
bench('parse+read body length', good, ({ f, code }, engine) => {
  const ast = A.parseJsLikeWithEngine(code, { filename: f, engine })
  return (ast.program ?? ast).body.length
})
bench(
  'setup imports',
  setups.filter(x => A.mayContainRelevantScriptSetupImports(x.code, x.names)),
  ({ code, names }, astEngine) => A.analyzeScriptSetupImportsFromCode(code, names, { astEngine }),
  3,
)
bench(
  'component props',
  good.filter(x => A.mayContainComponentPropsShape(x.code)),
  ({ code }, astEngine) => [...A.collectComponentPropsFromCode(code, { astEngine })],
  2,
)
bench(
  'wevu feature flags',
  good.filter(x => A.mayContainFeatureFlagHints(x.code, 'wevu', hooks)),
  ({ code }, astEngine) => [...flags(code, { astEngine })],
  5,
)
bench(
  'scroll diagnostics',
  good.filter(x => x.code.includes('onPageScroll')),
  ({ code, f }, engine) => A.collectOnPageScrollPerformanceWarnings(code, f, { engine }),
  5,
)
bench(
  'jsx autocomponents',
  good.filter(x => /\.[jt]sx$/.test(x.f) && A.mayContainJsxAutoComponentEntry(x.code)),
  ({ code }, astEngine) =>
    A.collectJsxAutoComponentsFromCode(code, {
      astEngine,
      isCollectableTag: t => /^[A-Z]/.test(t),
    }),
  5,
)
bench('wxml pick', wxml, ({ code }, astEngine) =>
  A.collectSetDataPickKeysFromTemplateCode(code, { astEngine }))
if (!sink || failed || bad.some(Boolean)) {
  throw new Error('analysis mismatch')
}
