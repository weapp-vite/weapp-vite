import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import { connectOpenedAutomator, resolveProjectAutomatorPort, resolveWechatDevtoolsTarget } from 'weapp-ide-cli'
import { measureE2EPhase } from '../scripts/verification/timing'
import { enhanceMiniProgramWithRuntimeLogs } from './automator'
import { readWechatE2ESelection } from './devtoolsCli'
import { assertSelectedWechatDevtoolsRuntime } from './devtoolsSelection'
import { resolveReportProjectPath } from './ideWarningReport'

interface OpenedAutomatorSessionMetadata {
  projectPath: string
  updatedAt: string
  wsEndpoint: string
}

interface WaitForOpenedAutomatorOptions {
  appReadyTimeoutMs?: number
  connectTimeoutMs?: number
  intervalMs?: number
  readyRoute?: string
  skipAppReady?: boolean
  timeoutMs?: number
}

const DEFAULT_APP_READY_TIMEOUT = 15_000

function isOpenedMiniProgram(value: unknown): value is MiniProgram {
  return !!value && typeof value === 'object' && typeof Reflect.get(value, 'currentPage') === 'function'
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function formatOpenedAutomatorError(error: unknown) {
  return error instanceof Error ? error.message : String(error ?? 'unknown')
}

class OpenedAutomatorCleanupError extends AggregateError {}
class OpenedAutomatorRuntimeError extends Error {}

async function closeStaleMiniProgram(miniProgram: unknown, failure: unknown) {
  if (!miniProgram || typeof miniProgram !== 'object') {
    return
  }

  const disconnect = Reflect.get(miniProgram, 'disconnect')
  if (typeof disconnect === 'function') {
    try {
      await disconnect.call(miniProgram)
    }
    catch (error) {
      throw new OpenedAutomatorCleanupError([failure, error], 'Opened automator failed and socket closure remains unconfirmed')
    }
  }
}

function normalizeRoute(route: string) {
  return route.split(/[?#]/, 1)[0].replace(/^\/+|\/+$/g, '')
}

async function waitForOpenedMiniProgramReady(miniProgram: MiniProgram, timeoutMs: number, intervalMs: number, readyRoute?: string) {
  const deadline = Date.now() + timeoutMs
  const expectedRoute = readyRoute ? normalizeRoute(readyRoute) : undefined
  let latestRoute = ''
  while (Date.now() < deadline) {
    // 启动和导航属于 dev:open；连接探针不能用 reLaunch 改写尚未完成的首屏加载。
    const page = await miniProgram.currentPage({
      retries: 1,
      timeout: Math.max(1, deadline - Date.now()),
    })
    latestRoute = typeof page?.path === 'string' ? normalizeRoute(page.path) : ''
    if (latestRoute && (!expectedRoute || latestRoute === expectedRoute)) {
      return
    }
    const remaining = deadline - Date.now()
    if (remaining > 0) {
      await delay(Math.min(intervalMs, remaining))
    }
  }
  throw new Error(`Opened automator page is not ready: expected ${expectedRoute ?? '<any route>'}, current ${latestRoute || '<none>'}`)
}

async function waitForOpenedAutomatorWithoutTiming(
  projectPath: string,
  options: WaitForOpenedAutomatorOptions,
) {
  const {
    appReadyTimeoutMs = DEFAULT_APP_READY_TIMEOUT,
    connectTimeoutMs = 5_000,
    intervalMs = 500,
    readyRoute,
    skipAppReady = false,
    timeoutMs = 120_000,
  } = options
  const selection = readWechatE2ESelection()
  const target = await resolveWechatDevtoolsTarget(selection)
  const start = Date.now()
  let lastError: unknown
  const expectedWsEndpoint = `ws://127.0.0.1:${resolveProjectAutomatorPort(projectPath)}`
  while (Date.now() - start <= timeoutMs) {
    try {
      const miniProgram = await connectOpenedAutomator({
        ...selection,
        projectPath,
        timeout: connectTimeoutMs,
      })
      if (!isOpenedMiniProgram(miniProgram)) {
        throw new TypeError('Opened automator did not return a MiniProgram session with currentPage().')
      }
      const sessionMetadata = Reflect.get(miniProgram, '__WEAPP_VITE_SESSION_METADATA') as { wsEndpoint?: unknown } | undefined
      const wsEndpoint = typeof sessionMetadata?.wsEndpoint === 'string'
        ? sessionMetadata.wsEndpoint
        : expectedWsEndpoint
      try {
        enhanceMiniProgramWithRuntimeLogs(miniProgram, resolveReportProjectPath(projectPath))
        await miniProgram.enableLog(appReadyTimeoutMs, { structured: true })
      }
      catch (error) {
        await closeStaleMiniProgram(miniProgram, error)
        throw new Error(`Opened automator runtime log subscription failed: ${formatOpenedAutomatorError(error)}`, { cause: error })
      }
      if (!skipAppReady) {
        try {
          await waitForOpenedMiniProgramReady(miniProgram, Math.min(appReadyTimeoutMs, Math.max(1, timeoutMs - (Date.now() - start))), intervalMs, readyRoute)
        }
        catch (error) {
          lastError = error
          await closeStaleMiniProgram(miniProgram, error)
          await delay(intervalMs)
          continue
        }
      }
      try {
        await assertSelectedWechatDevtoolsRuntime(target, miniProgram)
      }
      catch (error) {
        await closeStaleMiniProgram(miniProgram, error)
        throw new OpenedAutomatorRuntimeError(`Opened automator runtime verification failed: ${formatOpenedAutomatorError(error)}`, { cause: error })
      }
      return {
        metadata: {
          projectPath,
          updatedAt: new Date().toISOString(),
          wsEndpoint,
        } satisfies OpenedAutomatorSessionMetadata,
        miniProgram,
      }
    }
    catch (error) {
      if (error instanceof OpenedAutomatorCleanupError || error instanceof OpenedAutomatorRuntimeError) {
        throw error
      }
      lastError = error
    }
    await delay(intervalMs)
  }

  const reason = formatOpenedAutomatorError(lastError)
  throw new Error(`Timed out waiting for opened automator ${expectedWsEndpoint} after ${timeoutMs}ms: ${reason}`)
}

export async function waitForOpenedAutomator(
  projectPath: string,
  options: WaitForOpenedAutomatorOptions = {},
) {
  return await measureE2EPhase('opened-automator-ready', () => waitForOpenedAutomatorWithoutTiming(projectPath, options))
}
