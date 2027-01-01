import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { aroundAll, expect, it } from 'vitest'
import { MANAGED_PROJECT_JOURNAL_ENV } from 'weapp-ide-cli'
import { closeWindowsKernelQueryScope, currentWindowsKernelQueryScope } from '../../e2e/utils/devProcessCleanup/windowsKernelQueryScope'
import { withMachineE2ELease } from '../../packages/devtools-runtime/src/lease/machine'
import { benchmarkShutdownEnvironment, startBenchmarkDevProcess } from './devShutdown'
import { historicalBaselineSha } from './historicalBaseline.mjs'

// 租约覆盖全部用例和原生收尾；清理失败时保留未完成 scope，阻止释放机器门禁。
aroundAll(async (runSuite) => {
  await withMachineE2ELease(async (lease) => {
    const scope = await lease.createChildScope({ cleanupKey: 'benchmark-dev-shutdown-integration' })
    const nativeScope = currentWindowsKernelQueryScope()
    const previousJournal = process.env[MANAGED_PROJECT_JOURNAL_ENV]
    delete process.env[MANAGED_PROJECT_JOURNAL_ENV]
    try {
      await runSuite()
      await scope.seal()
      // afterAll 会记录清理错误；复用同一 drain，只有资源确认终结后才完成 scope。
      await closeWindowsKernelQueryScope(nativeScope, new Error('Benchmark shutdown integration is closing.'))
      await scope.complete()
    }
    finally {
      if (previousJournal === undefined) {
        delete process.env[MANAGED_PROJECT_JOURNAL_ENV]
      }
      else {
        process.env[MANAGED_PROJECT_JOURNAL_ENV] = previousJournal
      }
    }
  })
}, 0)

const fixture = `
  const { watch } = await import('node:fs')
  const { writeFile } = await import('node:fs/promises')
  const { createServer } = await import('node:net')
  const { join } = await import('node:path')
  const [root, receipt, protocol, code, sassEntry, disposeSass] = process.argv.slice(1)
  // 验证真实监听器的关闭协议，避免 macOS 目录事件积压占用进程退出预算。
  const input = join(root, 'input.scss')
  const source = '$color: red; .fixture { color: $color }'
  await writeFile(input, source)
  const watcher = watch(input, () => {})
  const server = createServer()
  const closed = []
  watcher.on('close', () => closed.push('watcher'))
  server.on('close', () => closed.push('server'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  let compiler
  if (sassEntry) {
    const { createRequire } = await import('node:module')
    const sass = createRequire(sassEntry)(sassEntry)
    compiler = await sass.initAsyncCompiler()
    await compiler.compileStringAsync(source)
    if (disposeSass === 'before') await compiler.dispose()
    if (disposeSass === 'reject') {
      const dispose = Object.getPrototypeOf(compiler).dispose
      compiler.dispose = async function() {
        await dispose.call(this)
        throw new Error('fixture Sass disposal failed')
      }
    }
  }
  const connected = process.connected === true
  const close = async () => {
    await new Promise(resolve => { watcher.once('close', resolve); watcher.close() })
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    await writeFile(receipt, JSON.stringify({ protocol, connected, listening: server.listening, code, closed }))
    if (Number(code)) process.exitCode = Number(code)
  }
  process.once(protocol, () => { void close() })
  console.log('benchmark fixture ready')
`

it.each([
  { side: 'baseline', commit: historicalBaselineSha, protocol: 'SIGINT', connected: true },
  { side: 'optimized', commit: historicalBaselineSha, protocol: 'disconnect', connected: true },
  { side: 'baseline', commit: 'a'.repeat(40), protocol: 'disconnect', connected: true },
] as const)('closes real $side $protocol resources through the selected protocol', async ({ side, commit, protocol, connected }) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'performance-shutdown-'))
  const receipt = path.join(root, 'receipt.json')
  const dev = startBenchmarkDevProcess(['--inspect=127.0.0.1:0', '--input-type=module', '-e', fixture, root, receipt, protocol, '0'], {
    cwd: root,
    env: { ...process.env, ...benchmarkShutdownEnvironment(side, commit) },
    all: true,
  })
  try {
    await dev.waitForOutput('benchmark fixture ready', 'fixture resources', 10_000)
    await dev.stop(2_000, { gracefulTimeoutMs: 10_000 })
    const result: unknown = JSON.parse(await readFile(receipt, 'utf8'))
    expect(result).toEqual({ protocol, connected, listening: false, code: '0', closed: ['watcher', 'server'] })
    await expect(dev.stop()).resolves.toBeUndefined()
  }
  finally {
    await dev.stop(2_000, { gracefulTimeoutMs: 10_000 }).catch(() => {})
    await rm(root, { recursive: true, force: true })
  }
}, 30_000)

it('preserves a real historical shutdown failure after its resources close', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'performance-shutdown-failure-'))
  const receipt = path.join(root, 'receipt.json')
  const dev = startBenchmarkDevProcess(['--inspect=127.0.0.1:0', '--input-type=module', '-e', fixture, root, receipt, 'SIGINT', '7'], {
    cwd: root,
    env: { ...process.env, ...benchmarkShutdownEnvironment('baseline', historicalBaselineSha) },
    all: true,
  })
  try {
    await dev.waitForOutput('benchmark fixture ready', 'fixture resources', 10_000)
    await expect(dev.stop(2_000, { gracefulTimeoutMs: 10_000 })).rejects.toThrow('Dev process failed during graceful shutdown: exitCode=7')
    const result: unknown = JSON.parse(await readFile(receipt, 'utf8'))
    expect(result).toMatchObject({ protocol: 'SIGINT', listening: false, code: '7', closed: ['watcher', 'server'] })
  }
  finally {
    await dev.stop(2_000, { gracefulTimeoutMs: 10_000 }).catch(() => {})
    await rm(root, { recursive: true, force: true })
  }
}, 30_000)

// 真实 Sass 子进程必须通过官方 dispose 退出；提前 disposed 也不跳过其完成回执。
it.each(['forgotten', 'before'] as const)('naturally exits with a real %s Sass compiler', async (disposeSass) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'performance-sass-shutdown-'))
  const receipt = path.join(root, 'receipt.json')
  const sassEntry = createRequire(import.meta.url).resolve('sass-embedded')
  const dev = startBenchmarkDevProcess(['--inspect=127.0.0.1:0', '--input-type=module', '-e', fixture, root, receipt, 'SIGINT', '0', sassEntry, disposeSass], {
    cwd: root,
    env: { ...process.env, ...benchmarkShutdownEnvironment('baseline', historicalBaselineSha) },
    all: true,
  })
  try {
    await dev.waitForOutput('benchmark fixture ready', 'real Sass resource', 10_000)
    await dev.stop(2_000, { gracefulTimeoutMs: 10_000 })
    const result: unknown = JSON.parse(await readFile(receipt, 'utf8'))
    expect(result).toMatchObject({ protocol: 'SIGINT', listening: false, code: '0', closed: ['watcher', 'server'] })
  }
  finally {
    await dev.stop(2_000, { gracefulTimeoutMs: 10_000 }).catch(() => {})
    await rm(root, { recursive: true, force: true })
  }
}, 30_000)

it('retains a real Sass disposal failure after normal SIGINT resource cleanup', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'performance-sass-failure-'))
  const receipt = path.join(root, 'receipt.json')
  const sassEntry = createRequire(import.meta.url).resolve('sass-embedded')
  const dev = startBenchmarkDevProcess(['--inspect=127.0.0.1:0', '--input-type=module', '-e', fixture, root, receipt, 'SIGINT', '0', sassEntry, 'reject'], {
    cwd: root,
    env: { ...process.env, ...benchmarkShutdownEnvironment('baseline', historicalBaselineSha) },
    all: true,
  })
  try {
    await dev.waitForOutput('benchmark fixture ready', 'failing Sass disposer', 10_000)
    await expect(dev.stop(2_000, { gracefulTimeoutMs: 10_000 })).rejects.toMatchObject({
      name: 'DevProcessGracefulShutdownError',
      cause: expect.objectContaining({ errors: expect.arrayContaining([expect.objectContaining({ message: expect.stringContaining('fixture Sass disposal failed') })]) }),
    })
    const result: unknown = JSON.parse(await readFile(receipt, 'utf8'))
    expect(result).toMatchObject({ listening: false, closed: ['watcher', 'server'] })
    await expect(dev.stop()).rejects.toThrow()
  }
  finally {
    await dev.stop(2_000, { gracefulTimeoutMs: 10_000 }).catch(() => {})
    await rm(root, { recursive: true, force: true })
  }
}, 30_000)
