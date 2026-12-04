import { mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { createScanner } from '../src/runtime/watch/fileWatcher/polling/scan'

interface Options {
  directories: number
  filesPerDirectory: number
  iterations: number
}

function parseOptions(argv: string[]): Options {
  const values = new Map<string, number>()
  for (const arg of argv) {
    const match = /^--(directories|files-per-directory|iterations)=(\d+)$/.exec(arg)
    if (!match) {
      continue
    }
    values.set(match[1]!, Number(match[2]))
  }
  return {
    directories: values.get('directories') ?? 40,
    filesPerDirectory: values.get('files-per-directory') ?? 25,
    iterations: values.get('iterations') ?? 10,
  }
}

async function createFixture(options: Options) {
  const root = await mkdtemp(path.join(tmpdir(), 'weapp-polling-scan-bench-'))
  for (let directory = 0; directory < options.directories; directory++) {
    const target = path.join(root, `dir-${directory}`)
    await mkdir(target)
    await Promise.all(Array.from({ length: options.filesPerDirectory }, (_, file) =>
      writeFile(path.join(target, `file-${file}.txt`), `${directory}:${file}`)))
  }
  return root
}

/** 参考实现：每个目录 realpath、文件逐个 stat，对应优化前的串行扫描。 */
async function sequentialScan(root: string) {
  const entries = new Map<string, string>()
  const walk = async (directory: string) => {
    const identity = await realpath(directory).catch(() => directory)
    if (entries.has(identity)) {
      return
    }
    entries.set(identity, 'directory')
    const children = await readdir(directory, { withFileTypes: true })
    for (const child of children) {
      const file = path.join(directory, child.name)
      if (child.isDirectory()) {
        await walk(file)
        continue
      }
      if (child.isFile()) {
        const info = await stat(file)
        entries.set(file, `${info.size}:${info.mtimeMs}`)
      }
    }
  }
  await walk(root)
  return entries
}

function median(samples: number[]) {
  const sorted = [...samples].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!
}

async function measure(task: () => Promise<unknown>, iterations: number) {
  await task()
  const samples: number[] = []
  for (let index = 0; index < iterations; index++) {
    const started = performance.now()
    await task()
    samples.push(performance.now() - started)
  }
  return { median: median(samples), samples }
}

const options = parseOptions(process.argv.slice(2))
const root = await createFixture(options)
try {
  const scan = createScanner({}, () => [root])
  const reference = await measure(() => sequentialScan(root), options.iterations)
  const optimized = await measure(() => scan(), options.iterations)
  const referenceEntries = await sequentialScan(root)
  const optimizedEntries = await scan()
  if ([...optimizedEntries.values()].filter(entry => entry.kind === 'file').length !== options.directories * options.filesPerDirectory) {
    throw new Error('Optimized scanner did not discover every fixture file')
  }
  const ratio = reference.median / optimized.median
  console.log(JSON.stringify({
    fixture: { directories: options.directories, filesPerDirectory: options.filesPerDirectory, files: options.directories * options.filesPerDirectory },
    iterations: options.iterations,
    reference: { medianMs: Number(reference.median.toFixed(2)), samples: reference.samples.map(value => Number(value.toFixed(2))) },
    optimized: { medianMs: Number(optimized.median.toFixed(2)), samples: optimized.samples.map(value => Number(value.toFixed(2))) },
    speedup: Number(ratio.toFixed(2)),
    referenceEntries: referenceEntries.size,
    optimizedEntries: optimizedEntries.size,
  }, null, 2))
}
finally {
  await rm(root, { recursive: true, force: true })
}
