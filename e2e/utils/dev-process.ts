/* eslint-disable e18e/ban-dependencies -- e2e dev 进程控制需要 execa 驱动子进程并清理残留 watcher。 */
import type { Options, Subprocess } from 'execa'
import type { DevProcessExitInfo, DevProcessForcedShutdown, DevProcessStopOptions } from './devProcessCleanup/shutdown'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { execa } from 'execa'
import { createDevProcessCleanup } from './devProcessCleanup'
import { crashDevProcess } from './devProcessCleanup/crash'
import { waitForNativeDevProcessExit } from './devProcessCleanup/rootExit'
import { createDevProcessShutdownFailure, DEV_PROCESS_GRACEFUL_TIMEOUT_MS } from './devProcessCleanup/shutdown'
import { assertWindowsKernelInspectorReady } from './devProcessCleanup/windowsKernelArtifact'
import { currentWindowsKernelQueryScope, holdWindowsKernelOwner, inWindowsKernelOwnerRecovery, recordWindowsKernelOwnerFailure, registerWindowsKernelOperation, releaseWindowsKernelOwner } from './devProcessCleanup/windowsKernelQueryScope'
import { createDevProcessDiagnostics } from './devProcessDiagnostics'
import { createDevProcessOutput } from './devProcessOutput'
import { captureDevProcessOutput } from './devProcessStdio'
import { createDevProcessTrace } from './devProcessTrace'
import { resolveReportProjectPath } from './ideWarningReport'

interface DevProcessController {
  pid: number | undefined
  waitFor: <T>(task: Promise<T>, description: string) => Promise<T>
  waitForOutput: (matcher: string | RegExp, description: string, timeoutMs?: number) => Promise<string>
  waitForInitialBuild: (timeoutMs?: number) => Promise<string>
  getOutput: () => string
  getBuildErrors: () => readonly string[]
  crash: (timeoutMs?: number) => Promise<void>
  stop: (forceKillDelayMs?: number, options?: DevProcessStopOptions) => Promise<void>
}

interface DevProcessSpawnInfo {
  args: readonly string[]
  command: string
  cwd?: string | URL
}

type DevProcessOptions = Options & {
  /** 原生宿主通过明确控制协议关闭，不能按 Node 可执行文件推定其支持 IPC。 */
  gracefulShutdown?: (settledExit: Promise<DevProcessExitInfo>) => Promise<unknown>
  /** 仅在登记进程与输出均已排空后释放测试控制通道和临时配置。 */
  disposeShutdown?: () => Promise<void>
}

const TRACKED_DEV_DISPOSERS = new Set<(forceKillDelayMs: number, options?: DevProcessStopOptions) => Promise<void>>()

function normalizeErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'string') {
    return error
  }
  return String(error)
}

function formatExitInfo(info: DevProcessExitInfo) {
  const parts = [
    `exitCode=${info.exitCode == null ? 'unknown' : String(info.exitCode)}`,
    `signal=${info.signal ?? 'none'}`,
  ]
  if (info.reason) {
    parts.push(`reason=${info.reason}`)
  }
  return parts.join(', ')
}

function appendRecentOutput(
  message: string,
  outputChunks: string[],
  spawnInfo?: DevProcessSpawnInfo,
) {
  const output = outputChunks.join('')
  const spawnDetail = spawnInfo
    ? [
        `command=${spawnInfo.command}`,
        `args=${spawnInfo.args.join(' ')}`,
        ...(spawnInfo.cwd ? [`cwd=${String(spawnInfo.cwd)}`] : []),
      ].join('\n')
    : ''
  if (!output.trim()) {
    return spawnDetail ? `${message}\n\nDev process:\n${spawnDetail}` : message
  }

  const recentOutput = output.length > 12000
    ? output.slice(-12000)
    : output

  return `${message}${spawnDetail ? `\n\nDev process:\n${spawnDetail}` : ''}\n\nRecent dev output:\n${recentOutput}`
}

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

export async function cleanupTrackedDevProcesses(forceKillDelayMs = 3_000, options: DevProcessStopOptions = {}) {
  for (const dispose of [...TRACKED_DEV_DISPOSERS]) {
    await dispose(forceKillDelayMs, options)
  }
}

export function startDevProcess(
  command: string,
  args: readonly string[],
  options?: DevProcessOptions,
): DevProcessController {
  assertWindowsKernelInspectorReady()
  const queryScope = currentWindowsKernelQueryScope()
  if (queryScope.closing) {
    throw new Error('Cannot start a dev process while its kernel query scope is closing.')
  }
  const { gracefulShutdown, disposeShutdown, ...spawnOptions } = options ?? {}
  const spawnInfo: DevProcessSpawnInfo = {
    args,
    command,
    cwd: options?.cwd,
  }
  const projectPath = options?.cwd instanceof URL ? fileURLToPath(options.cwd) : options?.cwd
  const project = resolveReportProjectPath(projectPath)
  const trace = createDevProcessTrace(project)
  const withTraceFailure = (error: unknown) => {
    const traceFailure = trace?.getFailure()
    return traceFailure ? new AggregateError([error, traceFailure], 'Dev process and output trace failed.', { cause: error }) : error
  }
  const spawn = () => {
    try {
      return execa(command, args, {
        ...captureDevProcessOutput(spawnOptions),
        // 结构化收据跨多个 stdout 分块，必须保留流身份，不能提前混入 stderr。
        all: false,
        // Windows 没有可捕获的 SIGTERM；直接 Node 入口通过 IPC 正常释放开发会话。
        ipc: options?.ipc ?? (!gracefulShutdown && (command === process.execPath || /(?:^|[/\\])node(?:\.exe)?$/i.test(command))),
        env: options?.env ?? process.env,
        extendEnv: false,
      })
    }
    catch (error) {
      trace?.close({ reason: 'spawn-failed' })
      throw withTraceFailure(error)
    }
  }
  const child = spawn()
  const queryOwner = holdWindowsKernelOwner(queryScope, child.pid)
  let exited = false
  let shutdownStarted = false
  let stopTask: Promise<void> | undefined
  let inspectionController: AbortController | undefined
  let stopSucceeded = false
  let crashTask: Promise<void> | undefined
  let crashRequested = false
  const outputChunks: string[] = []
  const diagnostics = createDevProcessDiagnostics(project)
  const output = createDevProcessOutput((text) => {
    outputChunks.push(text)
    diagnostics.write(text)
  })

  const appendOutput = (stream: 'all' | 'stdout' | 'stderr', chunk: unknown) => {
    if (typeof chunk === 'string' || chunk instanceof Uint8Array) {
      trace?.write(stream, chunk)
      output.write(stream, chunk)
    }
  }

  const observeOutput = (streams: Pick<Subprocess, 'all' | 'stdout' | 'stderr'>) => {
    if (!streams.stdout && !streams.stderr && streams.all) {
      streams.all.on('data', chunk => appendOutput('all', chunk))
      streams.all.on('end', () => output.end('all'))
    }
    else {
      streams.stdout?.on('data', chunk => appendOutput('stdout', chunk))
      streams.stderr?.on('data', chunk => appendOutput('stderr', chunk))
      streams.stdout?.on('end', () => output.end('stdout'))
      streams.stderr?.on('end', () => output.end('stderr'))
    }
  }
  observeOutput(child)

  const settledExit: Promise<DevProcessExitInfo> = child
    .then(result => ({
      exitCode: result.exitCode,
      signal: result.signal ?? undefined,
      reason: 'process exited unexpectedly',
    }))
    .catch((error: unknown) => {
      const candidate = error as {
        exitCode?: number | null
        signal?: string
        shortMessage?: string
        stderr?: string
      }
      const reason = candidate.stderr?.trim() || candidate.shortMessage || normalizeErrorMessage(error)
      return {
        exitCode: candidate.exitCode,
        signal: candidate.signal,
        reason,
        error,
      }
    })

  const waitFor = async <T>(task: Promise<T>, description: string) => {
    const winner = await Promise.race([
      task
        .then(value => ({ type: 'task' as const, value }))
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          throw withTraceFailure(new Error(appendRecentOutput(message, outputChunks, spawnInfo), { cause: error }))
        }),
      settledExit.then(info => ({ type: 'exit' as const, info })),
    ])
    if (winner.type === 'task') {
      if (trace?.getFailure()) {
        throw trace.getFailure()
      }
      return winner.value
    }
    throw withTraceFailure(new Error(appendRecentOutput(
      `Dev process exited before ${description}: ${formatExitInfo(winner.info)}`,
      outputChunks,
      spawnInfo,
    ), { cause: winner.info.error }))
  }

  const waitForOutput = async (matcher: string | RegExp, description: string, timeoutMs = 90_000) => {
    if (!child.all && !child.stdout && !child.stderr) {
      throw new Error(appendRecentOutput(`Waiting for ${description} requires captured stdout or stderr; use pipe or inherit output`, outputChunks, spawnInfo))
    }
    const deadline = Date.now() + timeoutMs
    while (true) {
      const output = outputChunks.join('')
      const matched = typeof matcher === 'string'
        ? output.includes(matcher)
        : matcher.test(output)
      if (matched) {
        return output
      }
      // 超时只限制等待新输出，已捕获的内容始终先检查一次。
      const remaining = deadline - Date.now()
      if (!(remaining > 0)) {
        break
      }
      const exited = await Promise.race([
        sleep(Math.min(200, remaining)).then(() => false),
        settledExit.then(() => true),
      ])
      if (exited) {
        break
      }
    }
    throw withTraceFailure(new Error(appendRecentOutput(`Timed out waiting for dev output: ${description}`, outputChunks, spawnInfo)))
  }

  let exitedAfterIpc = false
  let forcedShutdown: DevProcessForcedShutdown | undefined
  const isRootHeld = () => !exited && child.nodeChildProcess?.exitCode == null && child.nodeChildProcess?.signalCode == null
  const cleanup = createDevProcessCleanup({
    pid: child.pid,
    settledExit,
    requestRootShutdown: gracefulShutdown ? () => gracefulShutdown(settledExit) : undefined,
    onIpcExit: () => {
      exitedAfterIpc = true
    },
    onForcedRootExit: (evidence) => {
      forcedShutdown ??= evidence
    },
    isRootHeld,
    confirmRootExit: timeoutMs => waitForNativeDevProcessExit(child.nodeChildProcess, timeoutMs),
    disconnectRoot: () => {
      if (!child.nodeChildProcess?.connected) {
        if (options?.ipc === true) {
          throw new Error('IPC channel is disconnected before graceful shutdown.')
        }
        return false
      }
      child.nodeChildProcess.disconnect()
      return true
    },
  })

  const stop = (forceKillDelayMs = 3_000, options: DevProcessStopOptions = {}) => {
    shutdownStarted = true
    const traceFailure = trace?.getFailure()
    if (stopSucceeded && traceFailure) {
      // 已完成的清理不重跑；迟到输出使后续 stop 稳定观察到新的采集失败。
      stopSucceeded = false
      stopTask = Promise.reject(traceFailure)
    }
    if (!stopTask) {
      inspectionController = new AbortController()
      const controller = inspectionController
      // 并发调用共享同一次清理；只有核验退出和输出排空后才撤销登记。
      let shutdownFailure: unknown
      // crash 自己保留原错误；即使模拟失败，stop 仍须独立排空已登记资源。
      const recover = queryScope.closing
      const runCleanup = () => cleanup(forceKillDelayMs, { ...options, inspectionSignal: controller.signal, gracefulTimeoutMs: options.gracefulTimeoutMs ?? DEV_PROCESS_GRACEFUL_TIMEOUT_MS })
      const drain = () => recover ? inWindowsKernelOwnerRecovery(queryScope, queryOwner, runCleanup) : runCleanup()
      const cleanupTask = (crashTask ? crashTask.then(drain, drain) : drain()).then(async () => {
        if (crashRequested || forcedShutdown || exitedAfterIpc || gracefulShutdown || spawnOptions.ipc === true) {
          const info = await settledExit
          shutdownFailure = createDevProcessShutdownFailure(info, formatExitInfo(info), message => appendRecentOutput(message, outputChunks, spawnInfo), forcedShutdown)
        }
        try {
          await disposeShutdown?.()
        }
        catch (error) {
          throw shutdownFailure
            ? new AggregateError([shutdownFailure, error], 'Development shutdown and control disposal failed', { cause: shutdownFailure })
            : error
        }
        TRACKED_DEV_DISPOSERS.delete(stop)
        releaseWindowsKernelOwner(queryScope, queryOwner)
      }).catch((error: unknown) => {
        recordWindowsKernelOwnerFailure(queryScope, queryOwner, error)
        stopTask = undefined
        throw withTraceFailure(error)
      })
      stopTask = cleanupTask.then(() => {
        if (shutdownFailure) {
          throw withTraceFailure(shutdownFailure)
        }
        if (trace?.getFailure()) {
          throw trace.getFailure()
        }
        stopSucceeded = true
      })
      registerWindowsKernelOperation(queryScope, {
        cancel: () => controller.abort(new Error('Dev process inspection owner is closing.')),
        settled: stopTask,
      }, recover ? queryOwner : undefined)
    }
    // afterEach 接管尚在执行的 stop 时仍能取消同一个检查；不能另起查询或丢失原始结果。
    if (options.inspectionSignal) {
      const controller = inspectionController!
      const signal = options.inspectionSignal
      const abort = () => controller.abort(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      if (signal.aborted) {
        abort()
      }
      void stopTask.then(() => signal.removeEventListener('abort', abort), () => signal.removeEventListener('abort', abort))
    }
    return stopTask
  }
  TRACKED_DEV_DISPOSERS.add(stop)

  const crash = (timeoutMs = 3_000) => {
    if (!crashTask) {
      if (shutdownStarted) {
        return Promise.reject(new Error('Cannot crash a dev process after shutdown has started.'))
      }
      crashTask = crashDevProcess({
        root: child.nodeChildProcess,
        isRootHeld,
        capture: cleanup.capture,
        onSignal: () => crashRequested = true,
      }, timeoutMs)
    }
    return crashTask
  }

  void settledExit.then((info) => {
    try {
      output.flush()
      diagnostics.flush()
    }
    finally {
      trace?.close({ exitCode: info.exitCode, signal: info.signal, reason: 'process-exited' })
      exited = true
    }
  })

  return {
    pid: child.pid,
    waitFor,
    waitForOutput,
    waitForInitialBuild: (timeoutMs?: number) => waitForOutput('小程序初次构建完成', 'mini program initial build completion', timeoutMs),
    getOutput: () => outputChunks.join(''),
    getBuildErrors: diagnostics.getBuildErrors,
    crash,
    stop,
  }
}
