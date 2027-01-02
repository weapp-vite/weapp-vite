import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'

const root = process.cwd()
const args = process.argv.slice(2)

function readOption(name, fallback) {
  const inline = args.find(arg => arg.startsWith(`${name}=`))
  if (inline) {
    return inline.slice(name.length + 1)
  }
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : fallback
}

const runs = Number.parseInt(readOption('--runs', '5'), 10)
const project = path.resolve(root, readOption('--project', 'packages/weapp-vite/tsconfig.json'))

if (!Number.isInteger(runs) || runs < 1) {
  throw new Error('--runs must be a positive integer')
}

const compilers = [
  {
    name: 'TypeScript 6.0.3',
    path: path.join(root, 'node_modules/typescript/bin/tsc'),
  },
  {
    name: 'TypeScript 7.1.2',
    path: path.join(root, 'node_modules/@typescript/native/bin/tsc'),
  },
]

/** 使用相同项目配置运行指定编译器并返回墙钟耗时。 */
function runCompiler(compiler) {
  const start = performance.now()
  const result = spawnSync(process.execPath, [compiler.path, '-p', project, '--noEmit'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  })
  const durationMs = performance.now() - start

  if (result.error || result.status !== 0) {
    const details = [result.error?.message, result.stdout, result.stderr].filter(Boolean).join('\n')
    throw new Error(`${compiler.name} failed with exit code ${result.status ?? 'unknown'}\n${details}`)
  }

  return durationMs
}

/** 计算已排序耗时的中位数。 */
function median(values) {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

for (const compiler of compilers) {
  runCompiler(compiler)
}

const samples = new Map(compilers.map(compiler => [compiler.name, []]))
for (let run = 0; run < runs; run += 1) {
  for (const compiler of compilers) {
    samples.get(compiler.name).push(runCompiler(compiler))
  }
}

const sixMedian = median(samples.get(compilers[0].name))
const sevenMedian = median(samples.get(compilers[1].name))

console.log(`项目 ${path.relative(root, project)}`)
console.log(`每个版本的预热运行数 1，正式运行数 ${runs}`)
for (const compiler of compilers) {
  const durations = samples.get(compiler.name).map(value => `${(value / 1000).toFixed(2)} 秒`).join('、')
  console.log(`${compiler.name} ${durations}，中位数 ${(median(samples.get(compiler.name)) / 1000).toFixed(2)} 秒`)
}
console.log(`TypeScript 7.1.2 中位数快 ${(sixMedian / sevenMedian).toFixed(1)} 倍，耗时降低 ${(100 * (1 - sevenMedian / sixMedian)).toFixed(1)}%`)
