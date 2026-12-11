import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { observePhase } from './watcherThrottleDiagnostic/phase.mjs'
import { fault, requireFact, safeError, sha256 } from './watcherThrottleDiagnostic/support.mjs'

const repo = process.cwd()
const output = path.resolve(repo, '.cache/web-watcher-throttle/primitive.json')
const cancellation = new AbortController()
const onInterrupt = () => cancellation.abort(fault('CANCELLED_SIGINT'))
const onTerminate = () => cancellation.abort(fault('CANCELLED_SIGTERM'))
const report = {
  diagnosticOnly: true,
  productFailureReproduced: false,
  productFixVerified: false,
  complete: false,
  node: process.version,
  platform: process.platform,
  phases: [],
  generatedAt: new Date().toISOString(),
  timeOriginMs: performance.timeOrigin,
}
const context = { report, cancellation, forceOwnProcessExit: false }
let outputOwned = false

process.on('SIGINT', onInterrupt)
process.on('SIGTERM', onTerminate)
try {
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' })
  outputOwned = true
  requireFact(process.platform === 'linux', 'DIAGNOSTIC_HOST_MISMATCH')
  // 主机钉子改为派生而非冻结：原断言写死 Node v24.18.0 与 Vite 8.3.2，依赖升级后 workflow 已无法供给该主机，
  // 作业在第一道断言就失败并空转一个多月。现在只要求主机落在已登记的 CI 支持线内，
  // 精确版本由 report.node / report.vite 记录进产物，证据自带身份。
  const policy = JSON.parse(await readFile(new URL('../../../.github/ci-toolchain.json', import.meta.url), 'utf8'))
  const supportedMajors = Object.keys(policy.node?.support ?? {}).map(Number)
  requireFact(supportedMajors.includes(Number(process.versions.node.split('.')[0])), 'DIAGNOSTIC_NODE_UNSUPPORTED')
  const require = createRequire(path.join(repo, 'package.json'))
  report.vite = JSON.parse(await readFile(require.resolve('vite/package.json'), 'utf8')).version
  const workspaceLines = (await readFile(path.join(repo, 'pnpm-workspace.yaml'), 'utf8')).split(/\r?\n/)
  // 只在 catalog 块内取 vite 版本：importer 段也可能出现同名键，不能按全文首个匹配。
  const catalogStart = workspaceLines.findIndex(line => line.trimEnd() === 'catalog:')
  const catalogEnd = workspaceLines.findIndex((line, index) => index > catalogStart && /^\S/.test(line))
  const catalogBlock = (catalogStart === -1 ? [] : workspaceLines.slice(catalogStart + 1, catalogEnd === -1 ? undefined : catalogEnd)).join('\n')
  const catalog = /^\s+vite:\s*\^?(\d+)\./mu.exec(catalogBlock)
  requireFact(catalog, 'VITE_CATALOG_MISSING')
  requireFact(report.vite.split('.')[0] === catalog[1], 'VITE_VERSION_MISMATCH')
  const viteEntry = require.resolve('vite')
  report.viteEntrySha256 = sha256(await readFile(viteEntry))
  const { withMachineE2ELease } = await import(pathToFileURL(path.join(repo, 'packages/devtools-runtime/src/lease/machine.ts')).href)
  await withMachineE2ELease(async (lease) => {
    requireFact(lease.borrowed, 'OWNED_COMMAND_WRAPPER_REQUIRED')
    report.machineLease = 'verified-borrowed-scope'
    const { createServer } = await import(pathToFileURL(viteEntry).href)
    for (const requestedDelayMs of [20, 80]) {
      await observePhase(createServer, requestedDelayMs, context)
      await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
    }
  })
  cancellation.signal.throwIfAborted()
  report.complete = true
}
catch (error) {
  report.error = safeError(error)
  process.exitCode = 1
}
finally {
  process.off('SIGINT', onInterrupt)
  process.off('SIGTERM', onTerminate)
  report.signalListenersRemoved = true
  report.forcedOwnProcessExit = context.forceOwnProcessExit
  try {
    if (outputOwned) {
      await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
    }
  }
  catch {
    process.exitCode = 1
  }
}
console.log(`[watcher-throttle] complete=${report.complete}; ${report.phases.map(phase => `${phase.requestedDelayMs}ms:${phase.outcome}`).join(', ')}; diagnostic only, not product acceptance`)
// 关闭未确认时仅终止本脚本；外层 owned command 仍核验其进程组并管理租约。
if (context.forceOwnProcessExit) {
  process.exit(1)
}
