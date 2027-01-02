import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { compilerCases } from './cases.ts'
import { installDiagnostics } from './diagnostics.ts'

const root = resolve(import.meta.dirname, '../..')
const baseline = process.argv[2]
if (!baseline || resolve(baseline) === root || process.env.WEAPP_VITE_NATIVE === '1') {
  throw new Error('请提供已构建的基线工作树路径并关闭 native addon')
}
const diagnostic = process.argv.includes('--diagnostic')
const tracker = diagnostic ? installDiagnostics() : undefined
function loadCompiler(dir) {
  return import(pathToFileURL(resolve(dir, 'packages-runtime/wevu-compiler/dist/index.mjs')).href)
}
const base = await loadCompiler(baseline)
const head = await loadCompiler(root)
const groups = {
  compileVueFile: compilerCases.map(c => ({ file: `${c.project}/${c.file}`, isPage: c.isPage })),
  compileJsxFile: execFileSync('git', ['ls-files', '-z', 'apps/wevu-jsx-tsx-demo/src/pages/**'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(f => /\.[tj]sx$/.test(f))
    .map(file => ({ file, isPage: true })),
}
const arms = [
  ['base', base, undefined],
  ['baseOxc', base, 'oxc'],
  ['head', head, undefined],
  ['headBabel', head, 'babel'],
  ['headOxc', head, 'oxc'],
]
function stat(values, p = 0.5) {
  return +values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1].toFixed(3)
}
try {
  for (const [method, items] of Object.entries(groups)) {
    assert.ok(items.length)
    const rows = items.map(({ file, isPage }) => {
      const filename = resolve(root, file)
      const source = readFileSync(filename, 'utf8')
      assert.equal(source, readFileSync(resolve(baseline, file), 'utf8'))
      return { filename, source, isPage }
    })
    for (const sourceMap of [false, true]) {
      let reference
      const samples = Object.fromEntries(arms.map(([name]) => [name, []]))
      for (let trial = -5; trial < (diagnostic ? 1 : 40); trial++) {
        // 让五组均匀覆盖各个执行位置，同时交替正逆序，降低预热和回收顺序偏差。
        const offset = (trial + arms.length) % arms.length
        const rotated = [...arms.slice(offset), ...arms.slice(0, offset)]
        const order = trial % 2 === 0 ? rotated : rotated.toReversed()
        for (const [name, compiler, astEngine] of order) {
          const outputs = []
          tracker?.reset()
          const cpu = process.cpuUsage()
          const start = performance.now()
          for (const { source, filename, isPage } of rows) {
            const warnings = []
            const result = await compiler[method](source, filename, {
              isPage,
              sourceMap,
              astEngine,
              warn: message => warnings.push(message),
            })
            outputs.push({ result, warnings })
          }
          const ms = performance.now() - start
          const elapsed = process.cpuUsage(cpu)
          const memory = process.memoryUsage()
          // 独立安装会产生不同的类原型。结构化复制保留 undefined、集合和完整映射。
          const value = structuredClone(outputs)
          reference ??= value
          assert.deepEqual(value, reference)
          if (trial >= 0) {
            samples[name].push({
              ms,
              cpu: (elapsed.user + elapsed.system) / 1000,
              rss: memory.rss,
              heap: memory.heapUsed,
            })
            if (tracker) {
              console.log(JSON.stringify({ method, sourceMap, name, counters: tracker.counters }))
            }
          }
        }
      }
      if (!diagnostic) {
        const summary = Object.fromEntries(
          Object.entries(samples).map(([name, values]) => [
            name,
            {
              p50: stat(values.map(x => x.ms)),
              p95: stat(
                values.map(x => x.ms),
                0.95,
              ),
              cpu: stat(values.map(x => x.cpu)),
            },
          ]),
        )
        const paired = stat(samples.base.map((x, i) => 100 * (samples.head[i].ms / x.ms - 1)))
        console.log(
          JSON.stringify({
            node: process.version,
            method,
            sourceMap,
            count: rows.length,
            summary,
            paired,
            samples,
          }),
        )
      }
    }
  }
}
finally {
  tracker?.close()
}
