import type { MiniProgram, Page } from '@weapp-vite/miniprogram-automator'
import type { ResolvedWechatDevtoolsTarget } from '../../packages/weapp-ide-cli/src/devtoolsTarget'
import type { HeadlessAutomatorLaunchOptions } from './automator.headless'
import type { RelaunchFailureInput, RelaunchFailureObserver, RelaunchFailurePhase } from './automatorRelaunchFailure'
import type { TerminalRuntimeLaunchGuard } from './terminalRuntimeLaunchGuard'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import process from 'node:process'
import { Automator, isRecoverableOperationError } from '@weapp-vite/miniprogram-automator'
// eslint-disable-next-line e18e/ban-dependencies
import { execa } from 'execa'
import { runWechatIdeEngineBuildByHttp } from '../../packages/weapp-ide-cli/src/cli/engine'
import { openWechatIdeProjectByHttp, resetWechatIdeFileUtilsByHttp } from '../../packages/weapp-ide-cli/src/cli/http'
import { ensureManagedWechatProject } from '../../packages/weapp-ide-cli/src/cli/managedProjectGate'
import { getRuntimeWechatDevtoolsServicePort, setRuntimeWechatDevtoolsServicePort } from '../../packages/weapp-ide-cli/src/cli/wechatDevtoolsRuntimePort'
import { cleanupManagedWechatProjects, closeManagedWechatProject, MANAGED_PROJECT_JOURNAL_ENV } from '../../packages/weapp-ide-cli/src/devtoolsProjectOwnership'
import { normalizeRuntimeConsoleText } from '../ide/runtimeErrors'
import { measureE2EPhase } from '../scripts/verification/timing'
import { extractWechatDevtoolsServicePort } from './automator.cli-bridge'
import { launchHeadlessAutomator } from './automator.headless'
import { createDevtoolsSimulatorBootLogMonitor, DEVTOOLS_LOG_SCAN_INTERVAL, DevtoolsSimulatorBootLogError } from './automatorBootLogMonitor'
import { attachBridgeWrapperSyncCleanup, cleanupFailedBridgeLaunch, createRetryableCleanup } from './automatorBridgeCleanup'
import { copyDistEntryForBridgeWrapper, safeReadDirectory, safeStat } from './automatorBridgeFiles'
import { createAutomatorLaunchEvidence } from './automatorLaunchEvidence'
import { AutomatorLaunchLifecycle } from './automatorLaunchLifecycle'
import { createAutomatorProjectTrust } from './automatorProjectTrust'
import { registerAutomatorReconnect } from './automatorReconnect'
import { observeRelaunchFailureBeforeClose, snapshotRelaunchPageIdentity } from './automatorRelaunchFailure'
import { resolveWechatCliPath } from './devtoolsCli'
import { DEVTOOLS_HOST_CLAIMED_ENV, inspectDevtoolsHost } from './devtoolsHostLifecycle'
import { recordDevtoolsHostReceipt } from './devtoolsHostReceipt'
import { createDevtoolsProjectJournal, ownDevtoolsCleanup } from './devtoolsProcessOwnership'
import { assertSelectedWechatDevtoolsRuntime, resolveSelectedWechatDevtools } from './devtoolsSelection'
import { createWrapperWatcherId, recordWrapperResourceEvent } from './devtoolsTaskResources/wrappers'
import { cleanupResidualDevtoolsProcesses } from './ide-devtools-cleanup'
import {
  appendIdeReportEvent,
  resolveReportProjectPath,
} from './ideWarningReport'
import { attachManagedProjectSession } from './managedProjectSession'
import { registerRuntimeConsoleSession } from './runtimeConsoleSessions'
import { captureRuntimeLogDiagnostics } from './runtimeLogDiagnostics.ts'
import { createRuntimeLogSubscription, waitForRuntimeLogSubscription } from './runtimeLogSubscription'
import {
  assertRuntimeProviderImplemented,
  resolveRuntimeProviderName,
} from './runtimeProvider'
import { createStartupProtocolDiagnostics } from './startupProtocolDiagnostics'
import { classifyTerminalRuntimeFailure, TERMINAL_RUNTIME_FAILURE_MARKER } from './terminalRuntimeFailure'
import { createTerminalRuntimeLaunchGuard } from './terminalRuntimeLaunchGuard'
import { watchResolvedDirectory } from './watchResolvedDirectory'

export { reconnectAutomator } from './automatorReconnect'

/** 直接启动路径由任务宿主认领后，持久化精确身份供中断恢复核验。 */
export async function recordOwnedDirectDevtoolsHostReceipt(target: ResolvedWechatDevtoolsTarget) {
  if (process.env[DEVTOOLS_HOST_CLAIMED_ENV] !== '1') {
    return
  }
  const snapshot = await inspectDevtoolsHost(target)
  if (snapshot.state === 'selected') {
    await recordDevtoolsHostReceipt(target, snapshot)
  }
}

/** 直接启动可能在 automator 连接返回前打开宿主，先保存可跨进程恢复的精确身份。 */
export async function launchDirectAutomatorWithHostReceipt<T>(
  target: ResolvedWechatDevtoolsTarget,
  launch: () => Promise<T>,
  signal?: AbortSignal,
) {
  let settled = false
  let recorded = false
  const observeHost = async () => {
    while (!signal?.aborted && !recorded && process.env[DEVTOOLS_HOST_CLAIMED_ENV] === '1') {
      if (settled) {
        return
      }
      try {
        const snapshot = await inspectDevtoolsHost(target)
        if (snapshot.state === 'selected') {
          await recordDevtoolsHostReceipt(target, snapshot)
          recorded = true
          return
        }
      }
      catch {
        // 启动窗口的锁和进程身份可能在两个观察 turn 之间暂时不可读。
      }
      await new Promise<void>(resolve => setTimeout(resolve, 100))
    }
  }
  const observation = observeHost()
  try {
    return await launch()
  }
  finally {
    settled = true
    await observation
    if (!recorded) {
      await recordOwnedDirectDevtoolsHostReceipt(target)
    }
  }
}

const DEFAULT_LIB_VERSION = '3.13.2'
const DEVTOOLS_HTTP_PORT_ERROR = 'Failed to launch wechat web devTools, please make sure http port is open'
const DEVTOOLS_INFRA_ERROR_PATTERNS = [
  /WECHAT_DEVTOOLS_HTTP_TIMEOUT/i,
  /#initialize-error:\s*wait IDE port timeout/i,
  /IDE may already started at port/i,
  /wait IDE port timeout/i,
  /listen EPERM/i,
  /operation not permitted 0\.0\.0\.0/i,
  /EACCES/i,
  /ECONNREFUSED/i,
  /connect ECONNREFUSED/i,
]
const DEVTOOLS_CONNECTION_CLOSED_PATTERNS = [
  /Connection closed, check if wechat web devTools is still running/i,
  /WebSocket is not open/i,
  /fetch failed/i,
  /other side closed/i,
  /socket hang up/i,
  /UND_ERR_SOCKET/i,
]
const DEVTOOLS_CLI_EARLY_EXIT_PATTERNS = [
  /Failed to launch wechat web devTools, please make sure cliPath is correctly specified/i,
  /WeChat DevTools CLI exited before automator socket was ready/i,
  /ERR_INVALID_ARG_TYPE/i,
  /The ["']path["'] argument must be of type string/i,
]
const DEVTOOLS_ENGINE_BUILD_ENDPOINT_MISSING_PATTERNS = [
  /Cannot GET \/engine\/build\b/i,
  /Cannot GET \/engine\/buildResult\//i,
]
const DEVTOOLS_TOOL_COMPILE_UNSUPPORTED_PATTERNS = [
  /^unimplemented$/i,
]
const DEVTOOLS_TOOL_COMPILE_TIMEOUT_PATTERNS = [
  /Timeout in compile project/i,
]
const DEVTOOLS_LOGIN_REQUIRED_PATTERNS = [
  /code\s*[:=]\s*10/i,
  /需要重新登录/,
  /need\s+re-?login/i,
  /re-?login/i,
]
const RUNTIME_LOG_META_KEY = '__weappViteRuntimeLogMeta'
const RELAUNCH_PATCH_META_KEY = '__weappViteRelaunchPatchMeta'
const DEFAULT_LOGIN_PREFLIGHT_TIMEOUT = 30_000
const DEVTOOLS_LOGIN_CONFIRM_ATTEMPTS = 3
const DEVTOOLS_LOGIN_CONFIRM_DELAY = 750
const DEFAULT_RELUNCH_READY_TIMEOUT = 30_000
const DEFAULT_RELUNCH_SETTLE_DELAY = 260
const QUICK_CURRENT_ROUTE_READY_TIMEOUT = 300
const DEFAULT_LAUNCH_RETRIES = 5
const DEFAULT_LAUNCH_RETRY_DELAY = 1_200
const DEFAULT_WARMUP_RELAUNCH_RETRY_DELAY = 1_600
const DEFAULT_LAUNCH_ATTEMPT_TIMEOUT = 24_000
const DEFAULT_APP_CONFIG_READY_TIMEOUT = 12_000
const DEFAULT_ENGINE_BUILD_FALLBACK_SETTLE_MS = 1_200
const DEFAULT_PROJECT_REFRESH_TIMEOUT = 60_000
const DEFAULT_TOOL_COMPILE_TIMEOUT = 30_000
const DEFAULT_PAGE_ROOT_QUERY_TIMEOUT = 1_000
const CURRENT_PAGE_READY_RETRY_DELAY = 220
const ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT = 1_500
const DEFAULT_BRIDGE_CONNECT_SETTLE_DELAY = 5_000
const DEFAULT_BRIDGE_APP_READY_TIMEOUT = 30_000
const AUTOMATOR_LAUNCH_MODE_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_LAUNCH_MODE'
const AUTOMATOR_LAUNCH_MODE_BRIDGE = 'bridge'
const AUTOMATOR_PREBUILD_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_PREBUILD'
const AUTOMATOR_BRIDGE_PREBUILD_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_BRIDGE_PREBUILD'
const AUTOMATOR_POST_CONNECT_REFRESH_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_POST_CONNECT_REFRESH'
const AUTOMATOR_BRIDGE_POST_CONNECT_REFRESH_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_BRIDGE_POST_CONNECT_REFRESH'
const AUTOMATOR_DISABLE_RELAUNCH_CURRENT_READY_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_DISABLE_RELAUNCH_CURRENT_READY'
const AUTOMATOR_BRIDGE_WRAPPER_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_BRIDGE_WRAPPER'
const AUTOMATOR_CLI_BRIDGE_PATH = path.resolve(import.meta.dirname, './automator.cli-bridge.ts')
const AUTOMATOR_BRIDGE_WRAPPER_ROOT = path.resolve(import.meta.dirname, '../../.tmp/e2e-ide-bridge-projects')
let bridgeWrapperLaunchSequence = 0
const AUTOMATOR_SKIP_WARMUP_ENV = 'WEAPP_VITE_E2E_AUTOMATOR_SKIP_WARMUP'
const DEVTOOLS_SIMULATOR_BOOT_ERROR_PATTERNS = [
  /simulator launch failed/i,
  /simulator not found/i,
  /模拟器启动失败/,
  /WeChat DevTools simulator boot error detected in IDE log/i,
  /cannot read propert(?:y|ies)\s+['"]subPackages['"]\s+of\s+undefined/i,
  /cannot read propert(?:y|ies)\s+\(reading\s+['"]subPackages['"]\)/i,
  /getPageMetaByWebviewId/i,
]
const ERROR_CONSOLE_TEXT_PATTERN = /\b(?:TypeError|ReferenceError|SyntaxError|Error|RangeError)\b/
const WARN_CONSOLE_TEXT_PATTERN = /\b(?:warn(?:ing)?|deprecated|deprecation)\b/i
const COMPONENT_WARN_PATTERN = /\[Component\]/
const RELAUNCH_CACHE_RECOVERY_PATTERNS = [
  /Wait timed out after/i,
  /Timeout in raw reLaunch/i,
  /Timeout in warmup reLaunch/i,
  /Timeout in warmup current page/i,
  /Timeout in read current page/i,
  /Operation timed out after \d+ms/i,
  /reLaunch returned empty page/i,
  /timed out waiting page root/i,
  /Failed to find page root/i,
]
const RELAUNCH_RETRYABLE_PATTERNS = [
  ...RELAUNCH_CACHE_RECOVERY_PATTERNS,
  /Execution context was destroyed/i,
  /Connection closed, check if .*DevTools is still running/i,
  /Target closed/i,
  /timeout waiting for automator response/i,
  /DevTools did not respond to protocol method App\.getCurrentPage within \d+ms/i,
  /\bDEVTOOLS_PROTOCOL_TIMEOUT\b/i,
  /ECONNRESET/i,
  /not connected/i,
]
const LEADING_SLASH_PATTERN = /^\/+/
const TRIM_ROUTE_SLASH_PATTERN = /^\/+|\/+$/g
const DUPLICATE_SLASH_PATTERN = /\/{2,}/g
const LOGIN_REQUIRED_TEXT_PATTERN = /需要重新登录/
const LOGIN_REQUIRED_ENGLISH_PATTERN = /need\s+re-?login|re-?login/i
const LINE_SPLIT_PATTERN = /\r?\n/
const ERROR_LOG_PREFIX_PATTERN = /^\[error\]\s*/i
const ERROR_PREFIX_PATTERN = /^error\s*:\s*/i
const LOGIN_REQUIRED_CODE_PATTERN = /code\s*[:=]\s*(\d+)/i
const BRIDGE_CONNECT_TIMEOUT_PATTERN = /Timeout in connect automator bridge/i
const BRIDGE_CONNECT_FAILURE_PATTERN = /Failed connecting to /
const BRIDGE_APP_READY_TIMEOUT_PATTERN = /Timeout in bridge AppService readiness after \d+ms/i
const APP_READY_TIMEOUT_PATTERN = /Timed out waiting App domain readiness|App\.getCurrentPage returned no ready page with a valid pageId and path|DevTools did not respond to protocol method App\.(?:getCurrentPage|callFunction) within \d+ms|timeout waiting for automator response/i
const COMPACT_WHITESPACE_PATTERN = /\s+/g
const LAUNCH_TIMEOUT_PATTERN = /Timeout in launch automator#/i
const PROJECT_REFRESH_TIMEOUT_PATTERN = /Timeout in refresh project/i
const DEVTOOLS_COMPILE_CACHE_CORRUPTION_PATTERNS = [
  /TypeError\s*\[ERR_INVALID_ARG_TYPE\]/i,
  /The ["']path["'] argument must be of type string\. Received undefined/i,
  /SummerCompiler\._getPackageFiles/i,
  /miniprogram-builder\/modules\/corecompiler\/summerCompiler/i,
] as const
const DEVTOOLS_ISLOGIN_JSON_PATTERN = /"login"\s*:\s*(true|false)/i
const DEVTOOLS_CLI_ENGINE_BUILD_OPENED_PATTERN = /打开项目成功|project\s+opened|open\s+project\s+success/i

function resolvePositiveIntEnv(raw: string | undefined, fallback: number) {
  const parsed = Number.parseInt(raw ?? '', 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }
  return parsed
}

function resolveNonNegativeInt(value: number | undefined, fallback: number) {
  if (value == null || !Number.isFinite(value)) {
    return fallback
  }
  return Math.max(0, Math.trunc(value))
}

const RELAUNCH_READY_TIMEOUT = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_RELUNCH_READY_TIMEOUT,
  DEFAULT_RELUNCH_READY_TIMEOUT,
)
const RELAUNCH_SETTLE_DELAY = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_RELUNCH_SETTLE_DELAY,
  DEFAULT_RELUNCH_SETTLE_DELAY,
)
const LAUNCH_RETRIES = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_LAUNCH_RETRIES,
  DEFAULT_LAUNCH_RETRIES,
)
const LAUNCH_RETRY_DELAY = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_LAUNCH_RETRY_DELAY,
  DEFAULT_LAUNCH_RETRY_DELAY,
)
const LAUNCH_ATTEMPT_TIMEOUT = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_LAUNCH_ATTEMPT_TIMEOUT,
  DEFAULT_LAUNCH_ATTEMPT_TIMEOUT,
)
const APP_CONFIG_READY_TIMEOUT = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_APP_CONFIG_READY_TIMEOUT,
  DEFAULT_APP_CONFIG_READY_TIMEOUT,
)
const PROJECT_REFRESH_TIMEOUT = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_PROJECT_REFRESH_TIMEOUT,
  DEFAULT_PROJECT_REFRESH_TIMEOUT,
)
const TOOL_COMPILE_TIMEOUT = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_TOOL_COMPILE_TIMEOUT,
  DEFAULT_TOOL_COMPILE_TIMEOUT,
)
const BRIDGE_CONNECT_SETTLE_DELAY = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_BRIDGE_CONNECT_SETTLE_DELAY,
  DEFAULT_BRIDGE_CONNECT_SETTLE_DELAY,
)
const BRIDGE_APP_READY_TIMEOUT = resolvePositiveIntEnv(
  process.env.WEAPP_VITE_E2E_BRIDGE_APP_READY_PROBE_TIMEOUT,
  DEFAULT_BRIDGE_APP_READY_TIMEOUT,
)
const isProjectPathTrustedByEnv = createAutomatorProjectTrust()

let loginPreflightPassed = false
let localhostListenPatched = false
const automator = new Automator()

export interface RuntimeLogStats {
  debug: number
  info: number
  log: number
  warn: number
  error: number
  exception: number
  total: number
}

interface RuntimeLogMeta {
  project: string
  entries: RuntimeLogEntry[]
  stats: RuntimeLogStats
  dispose: () => void
  reset: () => void
  closed: boolean
  closing: boolean
  closeWrapped: boolean
  startSubscription: () => void
}

export type MiniProgramWithRuntimeLogs = MiniProgram & {
  __weappViteRuntimeLogMeta?: RuntimeLogMeta
}

interface RelaunchPatchMeta {
  wrapped: boolean
}

export interface RelaunchRecoveryOptions {
  checkDevtoolsLog?: (label: string) => void
  cliPath?: string
  cwd?: string
  disableSessionRecovery?: boolean
  /** 默认关闭；仅在原流程决定关闭会话后，使用原 case 预算观察已有失败现场。 */
  onRelaunchFailureBeforeClose?: RelaunchFailureObserver
  project: string
  projectPath?: string
  retryDelayMs?: number
  rootSelectors?: string[]
  /** 限定显式根节点所属路由；未提供时保持直接调用方的全路由配置。 */
  rootSelectorsRoute?: string
  skipPageRootCheck?: boolean
}

type RuntimeLogLevel = 'debug' | 'info' | 'log' | 'warn' | 'error' | 'exception'

interface RuntimeLogEntry {
  level: RuntimeLogLevel
  text: string
}

interface LaunchProjectMeta {
  appConfigPath: string
  warmupRoute?: string
}

interface BridgeWrapperProject {
  distRoot: string
  path: string
  runtimeRoot: string
  stopSync?: () => void
  cleanup?: () => Promise<void>
}

interface BridgeWrapperSyncOptions {
  preserveRoots?: string[]
}

class LaunchAppConfigNotReadyError extends Error {
  constructor(appConfigPath: string, reason: string) {
    super(`[runtime:launch-preflight] app.json not ready: ${appConfigPath} reason=${reason}`)
    this.name = 'WechatIdeLaunchAppConfigNotReadyError'
  }
}

class ManagedEngineBuildGateError extends Error {
  constructor(cause: unknown) {
    super('Managed DevTools project verification failed before engine build; stop launch recovery.', { cause })
    this.name = 'ManagedEngineBuildGateError'
  }
}

interface LaunchAppConfigValidationResult {
  ready: boolean
  reason?: string
  warmupRoute?: string
}

type AutomatorLaunchOptions = Parameters<typeof automator.launch>[0]

export type AutomatorBridgeProjectMode = 'direct' | 'snapshot'

interface LaunchAutomatorOptions extends AutomatorLaunchOptions {
  /** 仅通知本次实际创建的独立快照，允许调用者登记失败启动的资源。 */
  onOwnedSnapshot?: (project: { projectPath: string, cliPath: string }) => Promise<void>
  /** 在桥接握手前暴露已获得的端点，不转移共享 IDE 宿主所有权。 */
  onSessionMetadata?: (metadata: { projectPath: string, wsEndpoint: string, port: number, managedProject?: { id: string, journalPath: string } }) => Promise<void>
  onRelaunchFailureBeforeClose?: RelaunchFailureObserver
  configureHeadlessSession?: HeadlessAutomatorLaunchOptions['configureSession']
  /** 编译模板按宿主注册代际固定；普通原生模板保留独立刷新能力。 */
  headlessCompiledTemplatePaths?: HeadlessAutomatorLaunchOptions['compiledTemplatePaths']
  /** HMR 验收直连构建器输出；snapshot 仅用于需要独立项目快照的验收。 */
  bridgeProjectMode?: AutomatorBridgeProjectMode
  disableRelaunchSessionRecovery?: boolean
  engineBuildFallbackSettleMs?: number
  launchMode?: 'bridge' | 'direct'
  maxLaunchRetries?: number
  refreshProjectAfterConnect?: boolean
  retryWarmupTimeout?: boolean
  skipRelaunchPageRootCheck?: boolean
  skipWarmup?: boolean
  warmupAllowRelaunch?: boolean
  warmupAnyPage?: boolean
  warmupRootSelectors?: string[]
  warmupRoute?: string
}

interface AutomatorCliBridgePayload {
  launchEvidenceId?: string
  projectPath?: string
  cliPath?: string
  cwd?: string
  timeout?: number
  trustProject?: boolean
  args?: string[]
  projectConfig?: Record<string, any>
}

interface AutomatorCliBridgeResult {
  servicePort?: number
  wsEndpoint: string
  managedProject?: { id: string, journalPath: string }
}

function patchNetListenToLoopback() {
  if (localhostListenPatched) {
    return
  }
  localhostListenPatched = true

  const rawListen = net.Server.prototype.listen
  net.Server.prototype.listen = function patchedListen(this: net.Server, ...args: any[]) {
    const firstArg = args[0]
    if (firstArg && typeof firstArg === 'object' && !Array.isArray(firstArg)) {
      if (!('host' in firstArg) || !firstArg.host) {
        args[0] = {
          ...firstArg,
          host: '127.0.0.1',
        }
      }
      return rawListen.apply(this, args as any)
    }

    if ((typeof firstArg === 'number' || typeof firstArg === 'string') && typeof args[1] !== 'string') {
      args.splice(1, 0, '127.0.0.1')
    }

    return rawListen.apply(this, args as any)
  } as typeof net.Server.prototype.listen
}

export function resolveAutomatorLaunchMode() {
  return process.env[AUTOMATOR_LAUNCH_MODE_ENV]?.trim().toLowerCase() || AUTOMATOR_LAUNCH_MODE_BRIDGE
}

function shouldSkipAutomatorWarmup(skipWarmup?: boolean) {
  return skipWarmup === true || process.env[AUTOMATOR_SKIP_WARMUP_ENV] === '1'
}

export function shouldPrebuildAutomatorProject() {
  return process.env[AUTOMATOR_PREBUILD_ENV] === '1'
}

export function resolveLaunchRetryCount(maxLaunchRetries: number | undefined) {
  if (maxLaunchRetries == null) {
    return LAUNCH_RETRIES
  }
  if (!Number.isFinite(maxLaunchRetries)) {
    return LAUNCH_RETRIES
  }
  return Math.max(1, Math.min(LAUNCH_RETRIES, Math.trunc(maxLaunchRetries)))
}

function shouldPrebuildAutomatorBridgeProject() {
  const bridgePrebuild = process.env[AUTOMATOR_BRIDGE_PREBUILD_ENV]
  if (bridgePrebuild === '0') {
    return false
  }
  if (bridgePrebuild === '1') {
    return true
  }
  return shouldPrebuildAutomatorProject()
}

function shouldRefreshAutomatorBridgeProjectAfterConnect() {
  return process.env[AUTOMATOR_POST_CONNECT_REFRESH_ENV] === '1'
    || process.env[AUTOMATOR_BRIDGE_POST_CONNECT_REFRESH_ENV] === '1'
}

function shouldDisableAutomatorRelaunchCurrentReady() {
  return process.env[AUTOMATOR_DISABLE_RELAUNCH_CURRENT_READY_ENV] !== '0'
}

export function resolveAutomatorBridgeProjectMode(requestedMode?: AutomatorBridgeProjectMode): AutomatorBridgeProjectMode {
  return requestedMode ?? (process.env[AUTOMATOR_BRIDGE_WRAPPER_ENV] === '0' ? 'direct' : 'snapshot')
}

function resolveConsolePayload(entry: any) {
  if (entry && typeof entry === 'object' && entry.entry && typeof entry.entry === 'object') {
    return entry.entry
  }
  if (entry && typeof entry === 'object' && entry.message && typeof entry.message === 'object') {
    return entry.message
  }
  if (entry && typeof entry === 'object' && entry.params && typeof entry.params === 'object') {
    return entry.params
  }
  return entry
}

function isErrorConsoleEntry(entry: any) {
  const payload = resolveConsolePayload(entry)
  const level = String(payload?.level ?? payload?.type ?? '').toLowerCase()
  if (level === 'error' || level === 'fatal') {
    return true
  }
  const text = normalizeRuntimeConsoleText(entry)
  return ERROR_CONSOLE_TEXT_PATTERN.test(text)
}

function isWarnConsoleEntry(entry: any) {
  const payload = resolveConsolePayload(entry)
  const level = String(payload?.level ?? payload?.type ?? '').toLowerCase()
  if (level === 'warn' || level === 'warning') {
    return true
  }
  const text = normalizeRuntimeConsoleText(entry)
  return WARN_CONSOLE_TEXT_PATTERN.test(text)
    || COMPONENT_WARN_PATTERN.test(text)
}

function resolveConsoleLevel(entry: any): Exclude<RuntimeLogLevel, 'exception'> {
  const payload = resolveConsolePayload(entry)
  const rawLevel = String(payload?.level ?? payload?.type ?? '').toLowerCase()
  if (rawLevel === 'debug') {
    return 'debug'
  }
  if (rawLevel === 'info') {
    return 'info'
  }
  if (rawLevel === 'warn' || rawLevel === 'warning') {
    return 'warn'
  }
  if (rawLevel === 'error' || rawLevel === 'fatal') {
    return 'error'
  }
  if (isErrorConsoleEntry(entry)) {
    return 'error'
  }
  if (isWarnConsoleEntry(entry)) {
    return 'warn'
  }
  return 'log'
}

function ensureRuntimeLogMeta(miniProgram: any, project: string): RuntimeLogMeta {
  const existing = (miniProgram as Record<string, any>)[RUNTIME_LOG_META_KEY] as RuntimeLogMeta | undefined
  if (existing) {
    return existing
  }

  const entries: RuntimeLogEntry[] = []
  const sessionId = crypto.randomUUID()
  let subscriptionId = crypto.randomUUID()
  const stats: RuntimeLogStats = {
    debug: 0,
    info: 0,
    log: 0,
    warn: 0,
    error: 0,
    exception: 0,
    total: 0,
  }

  const appendRuntimeLogEvent = (entry: RuntimeLogEntry, payload: unknown) => {
    appendIdeReportEvent({
      source: 'runtime',
      kind: 'message',
      project,
      level: entry.level,
      channel: entry.level === 'exception' ? 'exception' : 'runtime',
      text: entry.text,
      runtimeLogDiagnostics: captureRuntimeLogDiagnostics(payload, { sessionId, subscriptionId, receivedAtMonotonicMs: performance.now() }),
    })
  }

  const onConsole = (entry: any) => {
    const text = normalizeRuntimeConsoleText(entry)
    if (!text) {
      return
    }
    const level = resolveConsoleLevel(entry)
    stats[level] += 1
    stats.total += 1
    const runtimeEntry = { level, text }
    entries.push(runtimeEntry)
    appendRuntimeLogEvent(runtimeEntry, entry)
  }

  const onException = (entry: any) => {
    const text = typeof entry?.exceptionDetails?.text === 'string' && entry.exceptionDetails.text.trim()
      ? entry.exceptionDetails.text
      : normalizeRuntimeConsoleText(entry) || '<empty exception payload>'
    stats.exception += 1
    stats.total += 1
    const runtimeEntry = { level: 'exception', text } satisfies RuntimeLogEntry
    entries.push(runtimeEntry)
    appendRuntimeLogEvent(runtimeEntry, entry)
  }

  // SDK 的 on('console') 会隐式发起无超时订阅；先被动挂监听，由启动流程统一等待 enableLog。
  const addListener = typeof miniProgram.addListener === 'function'
    ? miniProgram.addListener.bind(miniProgram)
    : miniProgram.on.bind(miniProgram)
  addListener('console', onConsole)
  addListener('exception', onException)
  const unregisterConsoleSession = registerRuntimeConsoleSession(miniProgram, project)

  const meta: RuntimeLogMeta = {
    project,
    entries,
    stats,
    startSubscription() {
      subscriptionId = crypto.randomUUID()
    },
    dispose() {
      unregisterConsoleSession()
      miniProgram.removeListener('console', onConsole)
      miniProgram.removeListener('exception', onException)
    },
    reset() {
      entries.length = 0
      stats.warn = 0
      stats.error = 0
      stats.exception = 0
      stats.log = 0
      stats.info = 0
      stats.debug = 0
      stats.total = 0
    },
    closed: false,
    closing: false,
    closeWrapped: false,
  }

  ;(miniProgram as Record<string, any>)[RUNTIME_LOG_META_KEY] = meta
  return meta
}

function isLikelyDevtoolsInfraErrorMessage(message: string) {
  return message.includes(DEVTOOLS_HTTP_PORT_ERROR)
    || DEVTOOLS_INFRA_ERROR_PATTERNS.some(pattern => pattern.test(message))
}

function isLikelyDevtoolsCompileCacheCorruptionMessage(message: string) {
  return DEVTOOLS_COMPILE_CACHE_CORRUPTION_PATTERNS.some(pattern => pattern.test(message))
}

function isLikelySimulatorBootErrorMessage(message: string) {
  return DEVTOOLS_SIMULATOR_BOOT_ERROR_PATTERNS.some(pattern => pattern.test(message))
}

function isLikelyDevtoolsLaunchCacheStaleMessage(message: string) {
  return isLikelyDevtoolsCompileCacheCorruptionMessage(message)
    || isLikelySimulatorBootErrorMessage(message)
    || LAUNCH_TIMEOUT_PATTERN.test(message)
    || RELAUNCH_CACHE_RECOVERY_PATTERNS.some(pattern => pattern.test(message))
}

export function extractDevtoolsCliLoginState(output: string | undefined) {
  const normalized = typeof output === 'string' ? output : ''
  const match = normalized.match(DEVTOOLS_ISLOGIN_JSON_PATTERN)
  if (!match) {
    return null
  }
  return match[1]?.toLowerCase() === 'true'
}

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

async function resolveDevtoolsCliLoginState(cliPath?: string) {
  const resolvedCliPath = resolveWechatCliPath(cliPath)
  for (let attempt = 1; attempt <= DEVTOOLS_LOGIN_CONFIRM_ATTEMPTS; attempt += 1) {
    const result = await execa(resolvedCliPath, ['islogin'], {
      reject: false,
      timeout: DEFAULT_LOGIN_PREFLIGHT_TIMEOUT,
    })
    const stdout = typeof result.stdout === 'string' ? result.stdout.trim() : ''
    const stderr = typeof result.stderr === 'string' ? result.stderr.trim() : ''
    const loginState = extractDevtoolsCliLoginState(`${stdout}\n${stderr}`)

    if (loginState === true) {
      return true
    }
    if (loginState === false) {
      if (attempt < DEVTOOLS_LOGIN_CONFIRM_ATTEMPTS) {
        await sleep(DEVTOOLS_LOGIN_CONFIRM_DELAY)
        continue
      }
      return false
    }

    if ((result.exitCode ?? 1) !== 0) {
      const output = `${stderr}\n${stdout}`
      if (isLikelyDevtoolsInfraErrorMessage(output)
        || DEVTOOLS_CONNECTION_CLOSED_PATTERNS.some(pattern => pattern.test(output))) {
        return null
      }
      throw new Error(stderr || stdout || `Failed to verify WeChat DevTools login: exit ${(result.exitCode ?? 1)}`)
    }

    return null
  }

  return null
}

function extractExecutionErrorText(error: unknown, seen = new Set<unknown>()) {
  if (!error || typeof error !== 'object') {
    return ''
  }
  if (seen.has(error)) {
    return ''
  }
  seen.add(error)

  const parts: string[] = []
  const candidate = error as {
    cause?: unknown
    message?: unknown
    shortMessage?: unknown
    stderr?: unknown
    stdout?: unknown
  }

  for (const field of [candidate.message, candidate.shortMessage, candidate.stderr, candidate.stdout]) {
    if (typeof field === 'string' && field.trim()) {
      parts.push(field)
    }
  }

  const causeText = extractExecutionErrorText(candidate.cause, seen)
  if (causeText) {
    parts.push(causeText)
  }

  return parts.join('\n')
}

async function cleanupDevtoolsProcessStateAfterLaunchFailure(error: unknown, project: string) {
  const message = extractExecutionErrorText(error) || String(error)
  if (!isLikelyDevtoolsLaunchCacheStaleMessage(message)
    && !isLikelyDevtoolsInfraErrorMessage(message)
    && !isLikelySimulatorBootErrorMessage(message)
    && !DEVTOOLS_CLI_EARLY_EXIT_PATTERNS.some(pattern => pattern.test(message))) {
    return
  }

  process.stdout.write(`[warn] [runtime:launch-recover] cleanup-devtools project=${project}\n`)
  appendIdeReportEvent({
    source: 'runtime',
    kind: 'message',
    project,
    level: 'warn',
    channel: 'launch-recover',
    text: 'cleanup-devtools',
  })
  await cleanupResidualDevtoolsProcesses().catch((cleanupError) => {
    const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
    process.stdout.write(`[warn] [runtime:launch-recover] cleanup-devtools-failed project=${project} reason=${cleanupMessage.slice(0, 240)}\n`)
  })
}

function normalizeRouteForCompare(value: string) {
  return value
    .split('?', 1)[0]
    .replace(LEADING_SLASH_PATTERN, '')
    .replace(TRIM_ROUTE_SLASH_PATTERN, '')
}

function routeHasQuery(value: string) {
  return value.includes('?')
}

function isRunWithTimeoutError(error: unknown, label: string) {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes(`Timeout in ${label} after`)
}

async function runWithTimeout<T>(
  factory: () => Promise<T>,
  timeoutMs: number,
  label: string,
  onLateResolve?: (value: T) => Promise<void> | void,
) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let settled = false
  let timedOut = false
  const task = Promise.resolve()
    .then(factory)
    .then((value) => {
      settled = true
      return value
    })
    .catch((error) => {
      settled = true
      throw error
    })

  try {
    return await Promise.race([
      task,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true
          reject(new Error(`Timeout in ${label} after ${timeoutMs}ms`))
        }, timeoutMs)
      }),
    ])
  }
  finally {
    if (timer) {
      clearTimeout(timer)
    }
    if (!settled) {
      void task
        .then(async (value) => {
          if (timedOut && onLateResolve) {
            await onLateResolve(value)
          }
        })
        .catch(() => {})
    }
  }
}

async function runWithDevtoolsLogMonitor<T>(
  factory: () => Promise<T>,
  timeoutMs: number,
  label: string,
  monitor: ReturnType<typeof createDevtoolsSimulatorBootLogMonitor>,
  onLateResolve?: (value: T) => Promise<void> | void,
) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let interval: ReturnType<typeof setInterval> | null = null
  let settled = false
  let timedOut = false
  const task = Promise.resolve()
    .then(factory)
    .then((value) => {
      settled = true
      return value
    })
    .catch((error) => {
      settled = true
      throw error
    })

  try {
    return await Promise.race([
      task,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true
          reject(new Error(`Timeout in ${label} after ${timeoutMs}ms`))
        }, timeoutMs)
        interval = setInterval(() => {
          try {
            monitor.assertClean(label)
          }
          catch (error) {
            timedOut = true
            reject(error)
          }
        }, DEVTOOLS_LOG_SCAN_INTERVAL)
      }),
    ])
  }
  finally {
    if (timer) {
      clearTimeout(timer)
    }
    if (interval) {
      clearInterval(interval)
    }
    if (!settled) {
      void task
        .then(async (value) => {
          if (timedOut && onLateResolve) {
            await onLateResolve(value)
          }
        })
        .catch(() => {})
    }
  }
}

function isGenericDevtoolsRelaunchError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return message === 'Uncaught [object Object]'
}

export function isTransientDevtoolsPageMetadataError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return isGenericDevtoolsRelaunchError(error) || /getPageMetaByWebviewId/i.test(message)
}

export function isAppServiceReadinessTimeoutError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (error && typeof error === 'object'
    && 'code' in error && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT'
    && 'method' in error && (error.method === 'App.getCurrentPage' || error.method === 'App.callFunction')) {
    return true
  }
  return BRIDGE_APP_READY_TIMEOUT_PATTERN.test(message)
    || APP_READY_TIMEOUT_PATTERN.test(message)
    || /^(?:\[loader\] )?unexpected current frame status timedout$/i.test(message)
    || /getPageMetaByWebviewId/i.test(message)
}

export function isLikelyRelaunchRetryableError(error: unknown) {
  if (error instanceof DevtoolsSimulatorBootLogError) {
    return false
  }
  const message = error instanceof Error ? error.message : String(error)
  return isGenericDevtoolsRelaunchError(error)
    || isLikelySimulatorBootErrorMessage(message)
    || RELAUNCH_RETRYABLE_PATTERNS.some(pattern => pattern.test(message))
}

export function isWarmupRelaunchTimeoutError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /Timeout in warmup reLaunch/i.test(message)
}

export function isWarmupPageRootTimeoutError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /Timed out waiting page root after warmup reLaunch/i.test(message)
}

export function shouldCloseCurrentPageQueryTimeout(closeOnQueryTimeout: boolean | undefined, queryTimeoutMs: number) {
  return closeOnQueryTimeout === true && queryTimeoutMs > CURRENT_PAGE_READY_RETRY_DELAY
}

function readJsonObject(filePath: string): Record<string, any> | undefined {
  try {
    const content = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(content)
    return parsed && typeof parsed === 'object' ? parsed as Record<string, any> : undefined
  }
  catch {
    return undefined
  }
}

function writeJsonObject(filePath: string, value: Record<string, any>) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function normalizeProjectRelativeRoot(rawRoot: unknown) {
  if (typeof rawRoot !== 'string') {
    return undefined
  }
  const normalized = rawRoot.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '')
  if (!normalized || normalized === '.') {
    return undefined
  }
  if (normalized.split('/').includes('..')) {
    return undefined
  }
  return normalized
}

export function createBridgeWrapperProjectConfig(
  source: Record<string, any>,
  patch: Record<string, any> = {},
  options: { miniprogramRoot?: string, precompiled?: boolean } = {},
) {
  const {
    miniprogramRoot: _miniprogramRoot,
    srcMiniprogramRoot: _srcMiniprogramRoot,
    qcloudRoot: _qcloudRoot,
    ...rest
  } = source
  const {
    miniprogramRoot: _patchMiniprogramRoot,
    srcMiniprogramRoot: _patchSrcMiniprogramRoot,
    qcloudRoot: _patchQcloudRoot,
    ...patchRest
  } = patch

  const sourceSetting = source.setting && typeof source.setting === 'object' ? source.setting : {}
  const patchSetting = patch.setting && typeof patch.setting === 'object' ? patch.setting : {}
  const finalSetting = {
    ...sourceSetting,
    ...patchSetting,
  }
  finalSetting.packNpmManually = false
  finalSetting.packNpmRelationList = []
  const normalizedMiniprogramRoot = normalizeProjectRelativeRoot(options.miniprogramRoot)
  const miniprogramRoot = normalizedMiniprogramRoot ? `${normalizedMiniprogramRoot}/` : './'

  if (options.precompiled) {
    const {
      simulatorPluginLibVersion: _simulatorPluginLibVersion,
      simulatorType: _simulatorType,
      ...stableRest
    } = {
      ...rest,
      ...patchRest,
    }
    return {
      compileType: 'miniprogram',
      ...stableRest,
      miniprogramRoot,
      srcMiniprogramRoot: miniprogramRoot,
      setting: finalSetting,
      condition: {
        ...(source.condition && typeof source.condition === 'object' ? source.condition : {}),
        ...(patch.condition && typeof patch.condition === 'object' ? patch.condition : {}),
      },
    }
  }

  const config = {
    compileType: 'miniprogram',
    ...rest,
    ...patchRest,
    miniprogramRoot,
    srcMiniprogramRoot: miniprogramRoot,
    setting: finalSetting,
    condition: {
      ...(source.condition && typeof source.condition === 'object' ? source.condition : {}),
      ...(patch.condition && typeof patch.condition === 'object' ? patch.condition : {}),
    },
  }
  return config
}

function resolveMiniprogramRoot(projectPath: string) {
  for (const fileName of ['project.config.json', 'project.private.config.json']) {
    const config = readJsonObject(path.join(projectPath, fileName))
    if (!config) {
      continue
    }
    const miniprogramRoot = config.miniprogramRoot
    if (typeof miniprogramRoot === 'string' && miniprogramRoot.trim()) {
      return miniprogramRoot.trim()
    }
  }
  return 'dist'
}

function resolveBridgeWrapperProjectConfig(projectPath: string) {
  return readJsonObject(path.join(projectPath, 'project.config.json')) ?? {}
}

function shouldPreserveBridgeWrapperPath(relativePath: string, preserveRoots: string[]) {
  const normalized = relativePath.replace(/\\/g, '/')
  return normalized === 'project.config.json'
    || normalized === 'project.private.config.json'
    || preserveRoots.some(root => normalized === root || normalized.startsWith(`${root}/`))
}

function removeStaleBridgeWrapperDistEntries(distRoot: string, wrapperRoot: string, preserveRoots: string[]) {
  if (!fs.existsSync(wrapperRoot)) {
    return
  }

  const entries = safeReadDirectory(wrapperRoot)
  if (!entries) {
    return
  }
  for (const entry of entries) {
    const targetPath = path.join(wrapperRoot, entry.name)
    const relativePath = path.relative(wrapperRoot, targetPath)
    if (shouldPreserveBridgeWrapperPath(relativePath, preserveRoots)) {
      continue
    }
    if (!fs.existsSync(path.join(distRoot, relativePath))) {
      fs.rmSync(targetPath, { recursive: true, force: true })
    }
  }
}

function copyBridgeWrapperDistSnapshot(
  distRoot: string,
  wrapperRoot: string,
  options: BridgeWrapperSyncOptions = {},
) {
  const distEntries = safeReadDirectory(distRoot)
  if (!distEntries) {
    return
  }

  const preserveRoots = options.preserveRoots ?? []
  fs.mkdirSync(wrapperRoot, { recursive: true })
  removeStaleBridgeWrapperDistEntries(distRoot, wrapperRoot, preserveRoots)

  const orderedEntries = [...distEntries].sort((left, right) => {
    if (left.name === 'app.json') {
      return 1
    }
    if (right.name === 'app.json') {
      return -1
    }
    return 0
  })
  for (const entry of orderedEntries) {
    const sourcePath = path.join(distRoot, entry.name)
    const targetPath = path.join(wrapperRoot, entry.name)
    const relativePath = path.relative(wrapperRoot, targetPath)
    if (shouldPreserveBridgeWrapperPath(relativePath, preserveRoots)) {
      continue
    }
    copyDistEntryForBridgeWrapper(sourcePath, targetPath, entry.isDirectory())
  }
}

function copyProjectRootForBridgeWrapper(projectPath: string, wrapperRoot: string, relativeRoot: string) {
  const sourcePath = path.join(projectPath, relativeRoot)
  if (!fs.existsSync(sourcePath)) {
    return
  }

  const targetPath = path.join(wrapperRoot, relativeRoot)
  const entry = safeStat(sourcePath)
  if (!entry) {
    return
  }
  copyDistEntryForBridgeWrapper(sourcePath, targetPath, entry.isDirectory())
}

function isPathInsideRoot(root: string, candidate: string) {
  const relative = path.relative(root, candidate)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function copyBridgeWrapperDistPath(distRoot: string, wrapperRoot: string, sourcePath: string) {
  if (!isPathInsideRoot(distRoot, sourcePath) || !fs.existsSync(sourcePath)) {
    return
  }

  const relativePath = path.relative(distRoot, sourcePath)
  const targetPath = path.join(wrapperRoot, relativePath)
  const sourceStat = safeStat(sourcePath)
  if (!sourceStat) {
    return
  }
  copyDistEntryForBridgeWrapper(sourcePath, targetPath, sourceStat.isDirectory())
}

function removeBridgeWrapperDistPath(distRoot: string, wrapperRoot: string, sourcePath: string) {
  if (!isPathInsideRoot(distRoot, sourcePath)) {
    return
  }

  const relativePath = path.relative(distRoot, sourcePath)
  fs.rmSync(path.join(wrapperRoot, relativePath), { recursive: true, force: true })
}

function startBridgeWrapperDistSync(
  distRoot: string,
  wrapperRoot: string,
  options: BridgeWrapperSyncOptions = {},
) {
  const preserveRoots = options.preserveRoots ?? []
  const pendingPaths = new Set<string>()
  let watcher: fs.FSWatcher | undefined
  let watcherId: string | undefined
  let timer: NodeJS.Timeout | undefined
  let reconcileTimer: NodeJS.Timeout | undefined
  let closed = false
  let watchDirectory: () => void = () => {}

  const closeWatchers = () => {
    if (timer) {
      clearTimeout(timer)
      timer = undefined
    }
    pendingPaths.clear()
    try {
      watcher?.close()
    }
    catch (error) {
      recordWrapperResourceEvent('watcher-stop-error', wrapperRoot, watcherId, error)
      throw error
    }
    watcher = undefined
    watcherId = undefined
  }

  const closeSync = () => {
    // 停止接收同步任务不代表 watcher 已释放；关闭失败时保留其引用供下次重试。
    closed = true
    if (reconcileTimer) {
      clearInterval(reconcileTimer)
      reconcileTimer = undefined
    }
    closeWatchers()
  }

  const syncSnapshot = () => {
    if (closed) {
      return
    }
    if (!fs.existsSync(distRoot)) {
      closeWatchers()
      return
    }
    watchDirectory()
    copyBridgeWrapperDistSnapshot(distRoot, wrapperRoot, { preserveRoots })
  }

  const flush = () => {
    timer = undefined
    if (!fs.existsSync(distRoot)) {
      closeWatchers()
      return
    }
    const paths = Array.from(pendingPaths)
    pendingPaths.clear()

    for (const changedPath of paths) {
      if (closed) {
        return
      }
      if (fs.existsSync(changedPath)) {
        copyBridgeWrapperDistPath(distRoot, wrapperRoot, changedPath)
      }
      else {
        removeBridgeWrapperDistPath(distRoot, wrapperRoot, changedPath)
      }
    }
  }

  const schedule = (changedPath: string) => {
    if (closed) {
      return
    }
    pendingPaths.add(changedPath)
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(flush, 80)
  }

  watchDirectory = () => {
    const directoryPath = distRoot
    if (closed || watcher || !fs.existsSync(directoryPath)) {
      return
    }

    const nextWatcher = watchResolvedDirectory(directoryPath, (_eventType, fileName) => {
      if (!fileName) {
        syncSnapshot()
        return
      }

      const changedPath = path.join(directoryPath, fileName.toString())
      schedule(changedPath)
    }, { recursive: true })
    if (!nextWatcher) {
      return
    }
    const nextWatcherId = createWrapperWatcherId()
    nextWatcher.on('close', () => recordWrapperResourceEvent('watcher-stopped', wrapperRoot, nextWatcherId))
    nextWatcher.on('error', (error) => {
      recordWrapperResourceEvent('watcher-error', wrapperRoot, nextWatcherId, error)
      if (watcher === nextWatcher) {
        watcher = undefined
        watcherId = undefined
      }
      syncSnapshot()
    })
    nextWatcher.unref()
    watcher = nextWatcher
    watcherId = nextWatcherId
    recordWrapperResourceEvent('watcher-started', wrapperRoot, nextWatcherId)
  }

  // Node 20+ 支持递归监听；单个根 watcher 覆盖新增子目录，避免逐目录注册和关闭的成本。
  watchDirectory()
  reconcileTimer = setInterval(syncSnapshot, 2_000)
  reconcileTimer.unref()

  return closeSync
}

function routeToPageScriptPath(projectRoot: string, route: string) {
  const normalizedRoute = route
    .split('?', 1)[0]!
    .split('#', 1)[0]!
    .replace(LEADING_SLASH_PATTERN, '')
  if (!normalizedRoute) {
    return undefined
  }
  return path.join(projectRoot, `${normalizedRoute}.js`)
}

function isReadablePageScript(source: string) {
  return source.includes('Page(')
    || source.includes('Component(')
    || source.includes('module.exports')
    || source.includes('exports.')
    || source.includes('createWevuComponent')
}

export async function waitForBridgeWrapperWarmupAsset(
  bridgeWrapperProject: BridgeWrapperProject | undefined,
  route: string | undefined,
  project: string,
) {
  if (!bridgeWrapperProject?.stopSync || !route) {
    return
  }
  const pageScriptPath = routeToPageScriptPath(bridgeWrapperProject.runtimeRoot, route)
  const sourcePageScriptPath = routeToPageScriptPath(bridgeWrapperProject.distRoot, route)
  if (!pageScriptPath || !sourcePageScriptPath) {
    return
  }
  const source = fs.existsSync(sourcePageScriptPath)
    ? fs.readFileSync(sourcePageScriptPath, 'utf8')
    : ''
  if (!isReadablePageScript(source)) {
    return
  }

  const startedAt = Date.now()
  let latest = ''
  while (Date.now() - startedAt <= APP_CONFIG_READY_TIMEOUT) {
    latest = fs.existsSync(pageScriptPath) ? fs.readFileSync(pageScriptPath, 'utf8') : ''
    if (isReadablePageScript(latest)) {
      process.stdout.write(`[info] [runtime:launch-step] bridge-wrapper-warmup-asset-ready route=${route} project=${project}\n`)
      return
    }
    await sleep(120)
  }

  throw new Error(`Timed out waiting bridge wrapper warmup page script: ${resolveReportProjectPath(pageScriptPath)}\nLatest content:\n${latest.slice(0, 1000)}`)
}

export function prepareAutomatorBridgeWrapperProject(
  projectPath: string | undefined,
  projectMeta: LaunchProjectMeta | undefined,
  bridgeProjectMode?: AutomatorBridgeProjectMode,
): BridgeWrapperProject | undefined {
  if (!projectPath || !projectMeta) {
    return projectPath ? { distRoot: '', path: projectPath, runtimeRoot: projectPath } : undefined
  }

  const distRoot = path.dirname(projectMeta.appConfigPath)
  // 保留 CLI bridge 连接能力，直接验收 Vite 输出，不创建第二个文件写入者或改写项目配置。
  if (resolveAutomatorBridgeProjectMode(bridgeProjectMode) === 'direct') {
    return { distRoot, path: projectPath, runtimeRoot: distRoot }
  }
  const projectConfig = resolveBridgeWrapperProjectConfig(projectPath)
  if (projectConfig.compileType === 'plugin') {
    return { distRoot, path: projectPath, runtimeRoot: distRoot }
  }
  if (!fs.existsSync(distRoot)) {
    return { distRoot, path: projectPath, runtimeRoot: distRoot }
  }

  // DevTools 按项目路径缓存 Builder；每次启动使用独立完整快照，避免沿用旧编译状态。
  const wrapperLaunchId = `${Date.now()}-${process.pid}-${bridgeWrapperLaunchSequence += 1}`
  const hash = crypto
    .createHash('sha1')
    .update(path.resolve(projectPath))
    .update('\0')
    .update(path.resolve(distRoot))
    .update('\0')
    .update(wrapperLaunchId)
    .digest('hex')
    .slice(0, 16)
  const wrapperRoot = path.join(AUTOMATOR_BRIDGE_WRAPPER_ROOT, hash)
  copyBridgeWrapperDistSnapshot(distRoot, wrapperRoot)
  recordWrapperResourceEvent('snapshot-created', wrapperRoot)

  const pluginRoot = normalizeProjectRelativeRoot(projectConfig.pluginRoot)
  const preserveRoots = pluginRoot ? [pluginRoot] : []
  if (pluginRoot) {
    copyProjectRootForBridgeWrapper(projectPath, wrapperRoot, pluginRoot)
  }

  const projectPrivateConfigPath = path.join(projectPath, 'project.private.config.json')
  const projectPrivateConfig = readJsonObject(projectPrivateConfigPath) ?? {}
  const bridgePrivateConfig: Record<string, unknown> = {
    ...projectPrivateConfig,
    simulatorType: 'wechat',
    simulatorPluginLibVersion: {},
  }
  delete bridgePrivateConfig.miniprogramRoot
  delete bridgePrivateConfig.qcloudRoot
  delete bridgePrivateConfig.srcMiniprogramRoot
  const wrapperProjectConfigPath = path.join(wrapperRoot, 'project.config.json')
  const wrapperProjectConfig = createBridgeWrapperProjectConfig(projectConfig, bridgePrivateConfig)
  writeJsonObject(wrapperProjectConfigPath, wrapperProjectConfig)
  const wrapperPrivateConfigPath = path.join(wrapperRoot, 'project.private.config.json')
  if (Object.keys(bridgePrivateConfig).length > 0) {
    writeJsonObject(wrapperPrivateConfigPath, bridgePrivateConfig)
  }
  else {
    fs.rmSync(wrapperPrivateConfigPath, { force: true })
  }

  const stopSync = startBridgeWrapperDistSync(distRoot, wrapperRoot, { preserveRoots })
  const cleanup = createRetryableCleanup(async () => {
    stopSync()
    try {
      await fs.promises.rm(wrapperRoot, {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 100,
      })
      recordWrapperResourceEvent('snapshot-deleted', wrapperRoot)
    }
    catch (error) {
      recordWrapperResourceEvent('snapshot-delete-error', wrapperRoot, undefined, error)
      throw error
    }
  })

  return {
    distRoot,
    path: wrapperRoot,
    runtimeRoot: wrapperRoot,
    stopSync,
    cleanup,
  }
}

function resolveRouteFromAppConfig(config: Record<string, any>) {
  const pages = Array.isArray(config.pages) ? config.pages : []
  const firstPage = pages.find(item => typeof item === 'string' && item.trim())
  if (typeof firstPage === 'string') {
    return `/${firstPage.replace(LEADING_SLASH_PATTERN, '')}`
  }

  const subPackages = [
    ...(Array.isArray(config.subPackages) ? config.subPackages : []),
    ...(Array.isArray(config.subpackages) ? config.subpackages : []),
  ]
  for (const subPackage of subPackages) {
    if (!subPackage || typeof subPackage !== 'object') {
      continue
    }
    const root = typeof subPackage.root === 'string' ? subPackage.root.replace(TRIM_ROUTE_SLASH_PATTERN, '') : ''
    const packagePages: unknown[] = Array.isArray(subPackage.pages) ? subPackage.pages : []
    const packagePage = packagePages.find(item => typeof item === 'string' && item.trim())
    if (typeof packagePage !== 'string') {
      continue
    }
    const segments = [root, packagePage].filter(Boolean)
    if (segments.length > 0) {
      return `/${segments.join('/').replace(DUPLICATE_SLASH_PATTERN, '/')}`
    }
  }

  return undefined
}

function validateLaunchAppConfig(config: Record<string, any>): LaunchAppConfigValidationResult {
  const pages = Array.isArray(config.pages) ? config.pages : []
  const hasPage = pages.some(item => typeof item === 'string' && item.trim())
  if (!hasPage) {
    return {
      ready: false,
      reason: 'pages is empty',
    }
  }

  if (Object.hasOwn(config, 'subPackages') && !Array.isArray(config.subPackages)) {
    return {
      ready: false,
      reason: 'subPackages is not an array',
      warmupRoute: resolveRouteFromAppConfig(config),
    }
  }

  if (config.subpackages != null && !Array.isArray(config.subpackages)) {
    return {
      ready: false,
      reason: 'subpackages is not an array',
      warmupRoute: resolveRouteFromAppConfig(config),
    }
  }

  for (const subPackage of [...(Array.isArray(config.subPackages) ? config.subPackages : []), ...(Array.isArray(config.subpackages) ? config.subpackages : [])]) {
    if (!subPackage || typeof subPackage !== 'object') {
      return {
        ready: false,
        reason: 'subPackages contains non-object item',
        warmupRoute: resolveRouteFromAppConfig(config),
      }
    }
    if (!Array.isArray(subPackage.pages)) {
      return {
        ready: false,
        reason: 'subPackages contains item without pages array',
        warmupRoute: resolveRouteFromAppConfig(config),
      }
    }
  }

  return {
    ready: true,
    warmupRoute: resolveRouteFromAppConfig(config),
  }
}

export function validateLaunchProjectAssets(appConfigPath: string, config: Record<string, any>) {
  const outputRoot = path.dirname(appConfigPath)
  const routes: string[] = []
  if (Array.isArray(config.pages)) {
    const pageItems: unknown[] = config.pages
    routes.push(...pageItems.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0,
    ))
  }
  for (const subPackage of [
    ...(Array.isArray(config.subPackages) ? config.subPackages : []),
    ...(Array.isArray(config.subpackages) ? config.subpackages : []),
  ]) {
    if (!subPackage || typeof subPackage !== 'object' || typeof subPackage.root !== 'string' || !Array.isArray(subPackage.pages)) {
      continue
    }
    const pageItems: unknown[] = subPackage.pages
    routes.push(...pageItems
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((page: string) => path.join(subPackage.root as string, page)))
  }
  const missingRoute = routes.find(route => !fs.existsSync(path.join(outputRoot, `${route}.js`)))
  return missingRoute
    ? { ready: false, reason: `page bundle is missing: ${missingRoute.replace(/\\/g, '/')}.js` }
    : { ready: true as const }
}

async function resolveLaunchProjectMeta(projectPath: string | undefined): Promise<LaunchProjectMeta | undefined> {
  if (!projectPath) {
    return undefined
  }

  const appConfigPath = path.resolve(projectPath, resolveMiniprogramRoot(projectPath), 'app.json')
  const start = Date.now()
  let lastReason = 'app.json is not readable'
  while (Date.now() - start <= APP_CONFIG_READY_TIMEOUT) {
    const config = readJsonObject(appConfigPath)
    if (config) {
      const validation = validateLaunchAppConfig(config)
      lastReason = validation.reason ?? 'app.json is ready'
      if (validation.ready) {
        const assets = validateLaunchProjectAssets(appConfigPath, config)
        if (!assets.ready) {
          lastReason = assets.reason
          await sleep(120)
          continue
        }
        return {
          appConfigPath,
          warmupRoute: validation.warmupRoute,
        }
      }
    }
    await sleep(120)
  }

  const timeoutLine = `[warn] [runtime:launch-preflight] app.json not ready within ${APP_CONFIG_READY_TIMEOUT}ms: ${appConfigPath} reason=${lastReason}`
  process.stdout.write(`${timeoutLine}\n`)
  appendIdeReportEvent({
    source: 'runtime',
    kind: 'message',
    project: resolveReportProjectPath(projectPath),
    level: 'warn',
    channel: 'launch-preflight',
    text: `app.json not ready within ${APP_CONFIG_READY_TIMEOUT}ms: ${resolveReportProjectPath(appConfigPath)} reason=${lastReason}`,
  })
  throw new LaunchAppConfigNotReadyError(appConfigPath, lastReason)
}

function extractLoginRequiredMessage(text: string) {
  if (!text) {
    return ''
  }
  if (LOGIN_REQUIRED_TEXT_PATTERN.test(text)) {
    return '需要重新登录'
  }

  const englishMatch = text.match(LOGIN_REQUIRED_ENGLISH_PATTERN)
  if (englishMatch?.[0]) {
    return englishMatch[0].toLowerCase()
  }

  const firstLine = text
    .split(LINE_SPLIT_PATTERN)
    .map(line => line.trim())
    .find(line => Boolean(line) && !line.startsWith('at '))

  if (!firstLine) {
    return ''
  }

  return firstLine
    .replace(ERROR_LOG_PREFIX_PATTERN, '')
    .replace(ERROR_PREFIX_PATTERN, '')
    .slice(0, 120)
}

export function isDevtoolsLoginRequiredError(error: unknown) {
  const text = extractExecutionErrorText(error)
  if (!text) {
    return false
  }
  return DEVTOOLS_LOGIN_REQUIRED_PATTERNS.some(pattern => pattern.test(text))
}

export function formatDevtoolsLoginRequiredError(error: unknown) {
  const text = extractExecutionErrorText(error)
  const code = text.match(LOGIN_REQUIRED_CODE_PATTERN)?.[1]
  const message = extractLoginRequiredMessage(text)

  const lines = ['微信开发者工具返回登录错误：']
  if (code) {
    lines.push(`- code: ${code}`)
  }
  if (message) {
    lines.push(`- message: ${message}`)
  }
  if (!code && !message) {
    lines.push('- message: 需要重新登录')
  }

  return lines.join('\n')
}

function createDevtoolsLoginRequiredError(error: unknown) {
  const details = formatDevtoolsLoginRequiredError(error)
  const next = new Error(
    `检测到微信开发者工具登录状态失效，请先登录后再执行 e2e。\n${details}`,
    { cause: error as Error },
  ) as Error & { code: number, exitCode: number }
  next.name = 'WechatIdeLoginRequiredError'
  next.code = 10
  next.exitCode = 10
  return next
}

export function isLikelyLaunchRetryableError(error: unknown) {
  if (error instanceof ManagedEngineBuildGateError || classifyTerminalRuntimeFailure(error) || isDevtoolsLoginRequiredError(error)) {
    return false
  }

  const message = extractExecutionErrorText(error) || String(error)
  return isLikelyDevtoolsInfraErrorMessage(message)
    || isLikelyDevtoolsLaunchCacheStaleMessage(message)
    || LAUNCH_TIMEOUT_PATTERN.test(message)
    || PROJECT_REFRESH_TIMEOUT_PATTERN.test(message)
    || isAppServiceReadinessTimeoutError(error)
    || DEVTOOLS_CONNECTION_CLOSED_PATTERNS.some(pattern => pattern.test(message))
    || DEVTOOLS_CLI_EARLY_EXIT_PATTERNS.some(pattern => pattern.test(message))
    || isLikelySimulatorBootErrorMessage(message)
    || isLikelyRelaunchRetryableError(error)
}

function handleLaunchError(error: unknown, project: string): never {
  const terminalFailure = classifyTerminalRuntimeFailure(error)
  if (terminalFailure) {
    // 只在最终失败出口通知外层 runner；待就绪日志与可恢复重试不发布终态标记。
    process.stderr.write(`${TERMINAL_RUNTIME_FAILURE_MARKER}${JSON.stringify(terminalFailure)}\n`)
  }
  const message = extractExecutionErrorText(error) || String(error)
  const isInfraError = isLikelyDevtoolsInfraErrorMessage(message)
  const isLoginRequiredError = isDevtoolsLoginRequiredError(error)
  const summary = isInfraError
    ? '[e2e-runtime-stats] warn=0 error=0 exception=0 total=0'
    : '[e2e-runtime-stats] warn=0 error=1 exception=0 total=1'
  const logLine = isInfraError
    ? `[runtime:launch-infra] ${message}`
    : isLoginRequiredError
      ? `[error] [runtime:launch-login] ${formatDevtoolsLoginRequiredError(error)}`
      : `[error] [runtime:launch] ${message}`
  if (isInfraError) {
    process.stdout.write(`${summary}\n`)
    process.stdout.write(`${logLine}\n`)
  }
  else {
    process.stderr.write(`${summary}\n`)
    process.stderr.write(`${logLine}\n`)
  }
  appendIdeReportEvent({
    source: 'runtime',
    kind: 'stats',
    project,
    warn: 0,
    error: isInfraError ? 0 : 1,
    exception: 0,
    total: isInfraError ? 0 : 1,
  })
  appendIdeReportEvent({
    source: 'runtime',
    kind: 'message',
    project,
    level: isInfraError ? 'warn' : 'error',
    channel: isInfraError
      ? 'launch-infra'
      : isLoginRequiredError
        ? 'launch-login'
        : 'launch',
    text: isInfraError
      ? message
      : isLoginRequiredError
        ? formatDevtoolsLoginRequiredError(error)
        : message,
  })
  if (isLoginRequiredError) {
    throw createDevtoolsLoginRequiredError(error)
  }
  throw error
}

async function waitForRelaunchPageRoot(page: any, timeoutMs = RELAUNCH_READY_TIMEOUT, rootSelectors: string[] = [], signal?: AbortSignal) {
  const start = Date.now()
  const hasExplicitRootSelectors = rootSelectors.length > 0
  // 根节点是任一命中的关系；单次并集查询避免缺失首项耗尽其它根的预算。
  const renderedSelector = hasExplicitRootSelectors ? rootSelectors.join(', ') : '*'
  const selectors = hasExplicitRootSelectors
    ? rootSelectors
    : ['page', 'body', 'weapp-app-shell', 'view']
  while (Date.now() - start <= timeoutMs) {
    signal?.throwIfAborted()
    try {
      if (typeof page?.waitForRendered === 'function') {
        const remaining = Math.max(1, timeoutMs - (Date.now() - start))
        const probeTimeout = Math.min(ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT, remaining)
        try {
          await runWithTimeout(
            () => page.waitForRendered({
              selector: renderedSelector,
              timeout: probeTimeout,
            }),
            probeTimeout + 500,
            `wait rendered page node ${renderedSelector}`,
          )
          signal?.throwIfAborted()
          return { selector: renderedSelector }
        }
        catch {
          signal?.throwIfAborted()
          // 旧版 DevTools 的 Page.getElement 可能不可用，但 selectorQuery 失败时仍继续走历史探测。
        }
        if (!hasExplicitRootSelectors) {
          const remaining = Math.max(1, timeoutMs - (Date.now() - start))
          const probeTimeout = Math.min(ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT, remaining)
          try {
            const wxml = await runWithTimeout(
              () => page.waitForRendered({
                timeout: probeTimeout,
              }),
              probeTimeout + 500,
              'wait rendered page wxml',
            )
            signal?.throwIfAborted()
            if (typeof wxml === 'string' && wxml.trim() && wxml.trim() !== '<text></text>') {
              return { source: 'wxml' }
            }
          }
          catch {
            signal?.throwIfAborted()
            // Page.getElement 在部分 DevTools 页面会短暂不可用，继续走其它探测。
          }
        }
      }
      for (const selector of selectors) {
        signal?.throwIfAborted()
        try {
          const remaining = timeoutMs - (Date.now() - start)
          if (remaining <= 0) {
            break
          }
          const queryTimeout = Math.min(DEFAULT_PAGE_ROOT_QUERY_TIMEOUT, remaining)
          if (typeof page?.$$ === 'function') {
            const roots = await runWithTimeout(
              () => page.$$(selector),
              queryTimeout,
              `query page roots ${selector}`,
            )
            signal?.throwIfAborted()
            if (Array.isArray(roots) && roots.length > 0) {
              return roots[0]
            }
          }
          signal?.throwIfAborted()
          const singleRemaining = timeoutMs - (Date.now() - start)
          if (singleRemaining <= 0) {
            break
          }
          const root = await runWithTimeout(
            () => page?.$(selector),
            Math.min(DEFAULT_PAGE_ROOT_QUERY_TIMEOUT, singleRemaining),
            `query page root ${selector}`,
          )
          signal?.throwIfAborted()
          if (root) {
            return root
          }
        }
        catch {
          signal?.throwIfAborted()
          // 无效选择器或当前项的协议错误不能阻断后续合法根；所有项共用原剩余预算。
        }
      }
    }
    catch {
      signal?.throwIfAborted()
      // Ignore transient query errors during devtools route swaps.
    }

    if (typeof page?.waitFor === 'function') {
      await page.waitFor(120)
    }
    else {
      await sleep(120)
    }
  }
  signal?.throwIfAborted()
  return null
}

const disconnectedLaunchSessions = new WeakMap<object, Promise<void>>()

/** 启动失败和迟到结果仅释放所持连接，不关闭可能由用户打开的项目。 */
function disconnectLaunchSession(miniProgram: any): Promise<void> {
  if (!miniProgram) {
    return Promise.resolve()
  }
  const pending = disconnectedLaunchSessions.get(miniProgram)
  if (pending) {
    return pending
  }
  let disconnecting: Promise<void>
  try {
    disconnecting = Promise.resolve(miniProgram.disconnect?.())
  }
  catch (error) {
    disconnecting = Promise.reject(error)
  }
  disconnecting = disconnecting.catch((error: unknown) => {
    disconnectedLaunchSessions.delete(miniProgram)
    throw error
  })
  disconnectedLaunchSessions.set(miniProgram, disconnecting)
  return disconnecting
}

async function disconnectFailedLaunchSession(miniProgram: any, failure: unknown) {
  try {
    await disconnectLaunchSession(miniProgram)
  }
  catch (error) {
    throw new AggregateError([failure, error], 'Automator operation failed and socket closure remains unconfirmed', { cause: failure })
  }
}

async function waitForCurrentRouteReady(
  miniProgram: any,
  route: string,
  timeoutMs = RELAUNCH_READY_TIMEOUT,
  options: { onStartupProtocolError?: (error: unknown) => void, signal?: AbortSignal, checkDevtoolsLog?: (label: string) => void, closeOnQueryTimeout?: boolean, queryTimeoutMs?: number, rootSelectors?: string[] } = {},
) {
  if (typeof miniProgram?.currentPage !== 'function') {
    return null
  }

  const normalizedRoute = normalizeRouteForCompare(route)
  const start = Date.now()
  while (Date.now() - start <= timeoutMs) {
    options.signal?.throwIfAborted()
    const remaining = Math.max(1, timeoutMs - (Date.now() - start))
    const label = `read current page for route ${route}`
    const queryTimeout = Math.min(options.queryTimeoutMs ?? 2_000, remaining)
    options.checkDevtoolsLog?.(label)
    try {
      const currentPage = await runWithTimeout<Page | null>(
        () => miniProgram.currentPage({
          appFunctionFallback: false,
          pageStackFallback: false,
          retries: 1,
          timeout: queryTimeout,
        }),
        queryTimeout,
        label,
      )
      if (normalizeRouteForCompare(currentPage?.path ?? '') === normalizedRoute) {
        const pageRoot = await waitForRelaunchPageRoot(currentPage, Math.min(2_000, remaining), options.rootSelectors, options.signal)
        if (pageRoot) {
          return currentPage
        }
      }
    }
    catch (error) {
      options.onStartupProtocolError?.(error)
      options.signal?.throwIfAborted()
      if (shouldCloseCurrentPageQueryTimeout(options.closeOnQueryTimeout, queryTimeout) && isRunWithTimeoutError(error, label)) {
        await disconnectFailedLaunchSession(miniProgram, error)
        throw error
      }
      // DevTools 模拟器创建期间 currentPage 可能短暂不可用，继续轮询。
    }
    await sleep(Math.min(CURRENT_PAGE_READY_RETRY_DELAY, Math.max(1, timeoutMs - (Date.now() - start))))
  }

  return null
}

async function waitForAnyCurrentPageReady(
  miniProgram: any,
  timeoutMs = RELAUNCH_READY_TIMEOUT,
  options: { onStartupProtocolError?: (error: unknown) => void, signal?: AbortSignal, checkDevtoolsLog?: (label: string) => void, closeOnQueryTimeout?: boolean, queryTimeoutMs?: number } = {},
) {
  if (typeof miniProgram?.currentPage !== 'function') {
    return null
  }

  const start = Date.now()
  while (Date.now() - start <= timeoutMs) {
    options.signal?.throwIfAborted()
    const remaining = Math.max(1, timeoutMs - (Date.now() - start))
    const label = 'read current page'
    const queryTimeout = Math.min(options.queryTimeoutMs ?? 2_000, remaining)
    options.checkDevtoolsLog?.(label)
    try {
      const currentPage = await runWithTimeout<Page | null>(
        () => miniProgram.currentPage({
          appFunctionFallback: false,
          pageStackFallback: false,
          retries: 1,
          timeout: queryTimeout,
        }),
        queryTimeout,
        label,
      )
      const pageRoot = await waitForRelaunchPageRoot(currentPage, Math.min(2_000, remaining), [], options.signal)
      if (pageRoot) {
        return currentPage
      }
    }
    catch (error) {
      options.onStartupProtocolError?.(error)
      options.signal?.throwIfAborted()
      if (shouldCloseCurrentPageQueryTimeout(options.closeOnQueryTimeout, queryTimeout) && isRunWithTimeoutError(error, label)) {
        await disconnectFailedLaunchSession(miniProgram, error)
        throw error
      }
      // DevTools 模拟器创建期间 currentPage 可能短暂不可用，继续轮询。
    }
    await sleep(Math.min(CURRENT_PAGE_READY_RETRY_DELAY, Math.max(1, timeoutMs - (Date.now() - start))))
  }

  return null
}

export function formatRuntimeStatsLine(stats: RuntimeLogStats) {
  const runtimeIssueCount = stats.warn + stats.error + stats.exception
  return `[e2e-runtime-stats] warn=${stats.warn} error=${stats.error} exception=${stats.exception} total=${runtimeIssueCount} log=${stats.log} info=${stats.info} debug=${stats.debug} all=${stats.total}`
}

function logRuntimeStats(meta: RuntimeLogMeta) {
  const runtimeLogCount = meta.stats.debug + meta.stats.info + meta.stats.log
  const runtimeIssueCount = meta.stats.warn + meta.stats.error + meta.stats.exception
  const summary = formatRuntimeStatsLine(meta.stats)
  appendIdeReportEvent({
    source: 'runtime',
    kind: 'stats',
    project: meta.project,
    log: meta.stats.log + meta.stats.debug,
    info: meta.stats.info,
    warn: meta.stats.warn,
    error: meta.stats.error,
    exception: meta.stats.exception,
    total: runtimeIssueCount,
  })
  if (runtimeIssueCount > 0) {
    process.stderr.write(`${summary}\n`)
    for (const entry of meta.entries) {
      if (entry.level === 'log' || entry.level === 'info' || entry.level === 'debug') {
        continue
      }
      if (entry.level === 'warn') {
        const logLine = `[warn] [runtime] ${entry.text}`
        process.stderr.write(`${logLine}\n`)
        continue
      }
      if (entry.level === 'error') {
        const logLine = `[error] [runtime] ${entry.text}`
        process.stderr.write(`${logLine}\n`)
        continue
      }
      const logLine = `[error] [runtime:exception] ${entry.text}`
      process.stderr.write(`${logLine}\n`)
    }
    return
  }
  process.stdout.write(`${summary}\n`)
  if (runtimeLogCount > 0) {
    process.stdout.write(`[e2e-runtime-logs] log=${meta.stats.log} info=${meta.stats.info} debug=${meta.stats.debug}\n`)
  }
}

function finalizeRuntimeLogMeta(meta: RuntimeLogMeta) {
  if (meta.closed) {
    return
  }
  meta.closed = true
  meta.dispose()
  logRuntimeStats(meta)
}

export function enhanceMiniProgramWithRuntimeLogs(miniProgram: any, project: string) {
  const meta = ensureRuntimeLogMeta(miniProgram, project)
  if (meta.closeWrapped) {
    return miniProgram
  }
  meta.closeWrapped = true

  const rawClose = miniProgram.close.bind(miniProgram)
  const rawDisconnect = typeof miniProgram.disconnect === 'function' ? miniProgram.disconnect.bind(miniProgram) : undefined
  let closePromise: Promise<any> | undefined
  let disconnectPromise: Promise<void> | undefined
  if (rawDisconnect) {
    miniProgram.disconnect = (...args: any[]) => {
      if (disconnectPromise) {
        return disconnectPromise
      }
      try {
        disconnectPromise = Promise.resolve(rawDisconnect(...args))
      }
      catch (error) {
        disconnectPromise = Promise.reject(error)
      }
      finally {
        finalizeRuntimeLogMeta(meta)
      }
      disconnectPromise = disconnectPromise.catch((error: unknown) => {
        disconnectPromise = undefined
        throw error
      })
      return disconnectPromise
    }
  }
  miniProgram.close = (...args: any[]) => {
    closePromise ??= (async () => {
      meta.closing = true
      try {
        let flushFailed = false
        let flushError: unknown
        try {
          if (!meta.closed) {
            await miniProgram.flushConsole?.()
          }
        }
        catch (error) {
          flushFailed = true
          flushError = error
        }
        let result
        try {
          result = await rawClose(...args)
        }
        catch (error) {
          if (flushFailed) {
            throw new AggregateError([flushError, error], 'Console inspection and session close both failed')
          }
          throw error
        }
        if (flushFailed) {
          throw flushError
        }
        return result
      }
      finally {
        meta.closing = false
        finalizeRuntimeLogMeta(meta)
      }
    })().catch((error: unknown) => {
      closePromise = undefined
      throw error
    })
    return closePromise
  }

  return miniProgram
}

/** 重连只重建同一会话的日志订阅，不触发项目启动或导航。 */
export async function enableReconnectedAutomatorRuntimeLogs(
  miniProgram: MiniProgram,
  project: string,
  lifecycle: AutomatorLaunchLifecycle,
  assertClean: () => void,
) {
  enhanceMiniProgramWithRuntimeLogs(miniProgram, project)
  await lifecycle.step(() => waitForRuntimeLogSubscription({
    deadlineAt: lifecycle.deadlineAt,
    signal: lifecycle.signal,
    subscribe: (timeoutMs) => {
      ensureRuntimeLogMeta(miniProgram, project).startSubscription()
      return miniProgram.enableLog(timeoutMs, { structured: true })
    },
    assertClean,
    onRetry: ({ attempt, elapsedMs, remainingMs, error }) => {
      lifecycle.recordFailure(error)
      const message = error instanceof Error ? error.message : String(error)
      process.stdout.write(`[info] [runtime:reconnect-log-subscription-retry] ${JSON.stringify({ attempt, elapsedMs: Math.round(elapsedMs), remainingMs, project, error: message })}\n`)
    },
  }), { stage: 'reconnect runtime log subscription' })
}

export function resetAutomatorRuntimeLogs(miniProgram: any) {
  const meta = (miniProgram as Record<string, any>)[RUNTIME_LOG_META_KEY] as RuntimeLogMeta | undefined
  meta?.reset()
}

async function resolveCurrentPageAfterWarmupFailure(
  miniProgram: any,
  route: string,
  error: unknown,
  project: string,
  rootSelectors: string[] = [],
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  if (typeof miniProgram.currentPage !== 'function') {
    return undefined
  }

  try {
    const queryTimeout = Math.min(DEFAULT_PAGE_ROOT_QUERY_TIMEOUT, RELAUNCH_READY_TIMEOUT)
    const currentPage = await runWithTimeout<Page | null>(
      () => miniProgram.currentPage({
        appFunctionFallback: false,
        pageStackFallback: false,
        retries: 1,
        timeout: queryTimeout,
      }),
      queryTimeout,
      `read current page after warmup failure ${route}`,
    )
    const currentRoute = currentPage?.path ?? ''
    if (normalizeRouteForCompare(currentRoute) !== normalizeRouteForCompare(route)) {
      process.stdout.write(`[info] [runtime:warmup-current-page] route=${route} current=${currentRoute || '<none>'} project=${project}\n`)
      return undefined
    }

    const pageRoot = await waitForRelaunchPageRoot(currentPage, RELAUNCH_READY_TIMEOUT, rootSelectors, signal)
    if (!pageRoot) {
      process.stdout.write(`[info] [runtime:warmup-current-page] route=${route} current=${currentRoute} root=<missing> project=${project}\n`)
      return undefined
    }

    process.stdout.write(`[info] [runtime:warmup-fallback] route=${route} project=${project} reason=${error instanceof Error ? error.message : String(error)}\n`)
    return currentPage
  }
  catch {
    signal?.throwIfAborted()
    return undefined
  }
}

async function warmupMiniProgramRouteImpl(
  miniProgram: any,
  route: string,
  project: string,
  options: { onStartupProtocolError?: (error: unknown) => void, signal?: AbortSignal, allowAnyPage?: boolean, allowRelaunch?: boolean, checkDevtoolsLog?: (label: string) => void, rootSelectors?: string[] } = {},
) {
  options.signal?.throwIfAborted()
  // 冷启动不能复用普通切页的 300ms 快速探测；先等待首屏，再尝试同会话导航恢复。
  const currentPageReadyTimeout = RELAUNCH_READY_TIMEOUT
  if (options.allowRelaunch === false && options.allowAnyPage) {
    const bootedPage = await waitForAnyCurrentPageReady(miniProgram, currentPageReadyTimeout, {
      onStartupProtocolError: options.onStartupProtocolError,
      checkDevtoolsLog: options.checkDevtoolsLog,
      signal: options.signal,
      closeOnQueryTimeout: false,
      queryTimeoutMs: 1_500,
    })
    options.signal?.throwIfAborted()
    if (bootedPage) {
      process.stdout.write(`[info] [runtime:launch-step] warmup-ready route=${route} source=current-page-any current=${bootedPage?.path ?? '<unknown>'} project=${project}\n`)
      return true
    }
    process.stdout.write(`[warn] [runtime:launch-step] warmup-any-page-timeout route=${route} project=${project}\n`)
    return false
  }
  const currentPage = await waitForCurrentRouteReady(miniProgram, route, currentPageReadyTimeout, {
    onStartupProtocolError: options.onStartupProtocolError,
    checkDevtoolsLog: options.checkDevtoolsLog,
    signal: options.signal,
    closeOnQueryTimeout: options.allowRelaunch === false,
    queryTimeoutMs: Math.min(2_000, currentPageReadyTimeout),
    rootSelectors: options.rootSelectors,
  })
  options.signal?.throwIfAborted()
  if (currentPage) {
    process.stdout.write(`[info] [runtime:launch-step] warmup-ready route=${route} source=current-page project=${project}\n`)
    return true
  }
  if (options.allowRelaunch === false) {
    const bootedPage = await waitForAnyCurrentPageReady(miniProgram, currentPageReadyTimeout, {
      onStartupProtocolError: options.onStartupProtocolError,
      checkDevtoolsLog: options.checkDevtoolsLog,
      signal: options.signal,
      closeOnQueryTimeout: !options.allowAnyPage,
      queryTimeoutMs: Math.min(2_000, currentPageReadyTimeout),
    })
    options.signal?.throwIfAborted()
    if (bootedPage) {
      process.stdout.write(`[info] [runtime:launch-step] warmup-ready route=${route} source=current-page-any current=${bootedPage?.path ?? '<unknown>'} project=${project}\n`)
      return true
    }
    if (options.allowAnyPage) {
      process.stdout.write(`[warn] [runtime:launch-step] warmup-any-page-timeout route=${route} project=${project}\n`)
      return false
    }
    const failure = new Error(`Timeout in warmup current page ${route} after ${currentPageReadyTimeout}ms`)
    await disconnectFailedLaunchSession(miniProgram, failure)
    throw failure
  }

  options.signal?.throwIfAborted()
  let page: any
  try {
    page = await runWithTimeout(
      () => miniProgram.reLaunch(route),
      RELAUNCH_READY_TIMEOUT,
      `warmup reLaunch ${route}`,
    )
  }
  catch (error) {
    options.signal?.throwIfAborted()
    const currentPage = isLikelyRelaunchRetryableError(error)
      ? await resolveCurrentPageAfterWarmupFailure(miniProgram, route, error, project, options.rootSelectors, options.signal)
      : undefined
    options.signal?.throwIfAborted()
    if (currentPage) {
      page = currentPage
    }
    else if (isGenericDevtoolsRelaunchError(error)) {
      process.stdout.write(`[warn] [runtime:launch-step] warmup-relaunch-retry route=${route} project=${project} delay=${DEFAULT_WARMUP_RELAUNCH_RETRY_DELAY}ms\n`)
      await sleep(DEFAULT_WARMUP_RELAUNCH_RETRY_DELAY)
      options.signal?.throwIfAborted()
      try {
        page = await runWithTimeout(
          () => miniProgram.reLaunch(route),
          RELAUNCH_READY_TIMEOUT,
          `warmup reLaunch retry ${route}`,
        )
      }
      catch (retryError) {
        options.signal?.throwIfAborted()
        const retryCurrentPage = isLikelyRelaunchRetryableError(retryError)
          ? await resolveCurrentPageAfterWarmupFailure(miniProgram, route, retryError, project, options.rootSelectors, options.signal)
          : undefined
        if (!retryCurrentPage) {
          if (isWarmupRelaunchTimeoutError(retryError)) {
            await disconnectFailedLaunchSession(miniProgram, retryError)
          }
          throw retryError
        }
        page = retryCurrentPage
      }
    }
    else {
      if (isWarmupRelaunchTimeoutError(error)) {
        await disconnectFailedLaunchSession(miniProgram, error)
      }
      throw error
    }
  }
  options.signal?.throwIfAborted()
  if (!page) {
    throw new Error(`warmup reLaunch returned empty page: ${route}`)
  }

  if (RELAUNCH_SETTLE_DELAY > 0) {
    if (typeof page.waitFor === 'function') {
      await page.waitFor(RELAUNCH_SETTLE_DELAY)
    }
    else {
      await sleep(RELAUNCH_SETTLE_DELAY)
    }
  }

  const pageRoot = await waitForRelaunchPageRoot(page, RELAUNCH_READY_TIMEOUT, options.rootSelectors, options.signal)
  if (!pageRoot) {
    // reLaunch 可能返回已失效的同路由句柄；只接受重新查询后真实呈现目标节点的当前页。
    const currentPage = await waitForCurrentRouteReady(miniProgram, route, Math.min(RELAUNCH_READY_TIMEOUT, 8_000), {
      onStartupProtocolError: options.onStartupProtocolError,
      checkDevtoolsLog: options.checkDevtoolsLog,
      signal: options.signal,
      queryTimeoutMs: 1_500,
      rootSelectors: options.rootSelectors,
    })
    options.signal?.throwIfAborted()
    if (currentPage) {
      process.stdout.write(`[info] [runtime:launch-step] warmup-ready route=${route} source=current-page-after-root-timeout project=${project}\n`)
      return true
    }
    throw new Error(`Timed out waiting page root after warmup reLaunch: ${route}`)
  }

  process.stdout.write(`[info] [runtime:launch-step] warmup-ready route=${route} project=${project}\n`)
  return true
}

export async function warmupMiniProgramRoute(
  miniProgram: any,
  route: string,
  project: string,
  options: { signal?: AbortSignal, allowAnyPage?: boolean, allowRelaunch?: boolean, checkDevtoolsLog?: (label: string) => void, rootSelectors?: string[], startupDiagnostics?: ReturnType<typeof createStartupProtocolDiagnostics> } = {},
) {
  const diagnostics = options.startupDiagnostics ?? createStartupProtocolDiagnostics(project, route)
  let ready = false
  try {
    ready = await warmupMiniProgramRouteImpl(miniProgram, route, project, { ...options, onStartupProtocolError: diagnostics.record })
  }
  finally {
    // 外层启动器拥有跨会话重试预算；只有它耗尽预算后才能判定未恢复。
    if (ready || !options.startupDiagnostics) {
      diagnostics.finish(ready)
    }
  }
}

function isUnsupportedToolCompileError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  return DEVTOOLS_TOOL_COMPILE_UNSUPPORTED_PATTERNS.some(pattern => pattern.test(error.message))
}

function isToolCompileTimeoutError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  return DEVTOOLS_TOOL_COMPILE_TIMEOUT_PATTERNS.some(pattern => pattern.test(error.message))
}

async function compileMiniProgramProject(miniProgram: any, project: string) {
  if (typeof miniProgram?.compile !== 'function') {
    return
  }

  process.stdout.write(`[info] [runtime:launch-step] compile-start project=${project}\n`)
  try {
    await runWithTimeout(
      () => miniProgram.compile({ force: true }),
      TOOL_COMPILE_TIMEOUT,
      `compile project ${project}`,
    )
  }
  catch (error) {
    if (isUnsupportedToolCompileError(error)) {
      process.stdout.write(`[warn] [runtime:launch-step] compile-skip reason=tool-unimplemented project=${project}\n`)
      return
    }
    if (isToolCompileTimeoutError(error)) {
      process.stdout.write(`[warn] [runtime:launch-step] compile-skip reason=tool-timeout project=${project}\n`)
      return
    }
    throw error
  }
  await sleep(1_200)
  process.stdout.write(`[info] [runtime:launch-step] compile-ready project=${project}\n`)
}

function isMissingEngineBuildEndpointError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  return DEVTOOLS_ENGINE_BUILD_ENDPOINT_MISSING_PATTERNS.some(pattern => pattern.test(error.message))
}

async function rememberWechatDevtoolsServicePort(output: string, cliPath: string) {
  const servicePort = extractWechatDevtoolsServicePort(output)
  if (servicePort) {
    setRuntimeWechatDevtoolsServicePort(servicePort, await resolveSelectedWechatDevtools(cliPath))
  }
  return servicePort
}

async function runWechatIdeEngineBuildByRuntimeHttp(projectPath: string, project: string, lifecycle?: AutomatorLaunchLifecycle, cliPath?: string) {
  const build = (phase?: AutomatorLaunchLifecycle) => runWechatIdeEngineBuildByHttp(projectPath, {
    cliPath: resolveWechatCliPath(cliPath),
    overallTimeoutMs: phase?.remainingMs(60_000) ?? 60_000,
    timeoutMs: phase?.remainingMs(10_000) ?? 10_000,
    pollIntervalMs: 1_000,
    signal: phase?.signal,
    onProgress: () => phase?.throwIfAborted(),
  })
  if (lifecycle) {
    await lifecycle.phase(70_000, `engine build ${project}`, build)
  }
  else {
    await runWithTimeout(build, 70_000, `engine build ${project}`)
  }
}

async function confirmManagedEngineBuildProject(cliPath: string, projectPath: string, lifecycle?: AutomatorLaunchLifecycle) {
  if (!process.env[MANAGED_PROJECT_JOURNAL_ENV]?.trim()) {
    return undefined
  }
  let target: Awaited<ReturnType<typeof resolveSelectedWechatDevtools>>
  try {
    target = await resolveSelectedWechatDevtools(cliPath)
    await ensureManagedWechatProject(target, projectPath, { signal: lifecycle?.signal })
  }
  catch (error) {
    lifecycle?.throwIfAborted()
    // 原始监听错误可能含 ECONNREFUSED 等可重试文字，但所有权失败不能进入启动恢复。
    throw new ManagedEngineBuildGateError(error)
  }
  lifecycle?.throwIfAborted()
  return target
}

export async function refreshMiniProgramProjectIndex(
  projectPath: string | undefined,
  project: string,
  options: { allowCliEngineBuildFallback?: boolean, cliPath?: string, cwd?: string, engineBuildFallbackSettleMs?: number, refreshProject?: boolean, lifecycle?: AutomatorLaunchLifecycle } = {},
) {
  const lifecycle = options.lifecycle
  lifecycle?.throwIfAborted()
  if (!projectPath) {
    return
  }
  const engineBuildFallbackSettleMs = resolveNonNegativeInt(
    options.engineBuildFallbackSettleMs,
    DEFAULT_ENGINE_BUILD_FALLBACK_SETTLE_MS,
  )

  if (options.refreshProject) {
    process.stdout.write(`[info] [runtime:launch-step] project-refresh-start project=${project}\n`)
    const open = (phase?: AutomatorLaunchLifecycle) => openWechatIdeProjectByHttp(projectPath, {
      cliPath: resolveWechatCliPath(options.cliPath),
      timeoutMs: phase?.remainingMs(PROJECT_REFRESH_TIMEOUT) ?? PROJECT_REFRESH_TIMEOUT,
      signal: phase?.signal,
    })
    if (lifecycle) {
      await lifecycle.phase(PROJECT_REFRESH_TIMEOUT, `refresh project ${project}`, open)
    }
    else {
      await runWithTimeout(open, PROJECT_REFRESH_TIMEOUT, `refresh project ${project}`)
    }
    await sleep(1_000)
    process.stdout.write(`[info] [runtime:launch-step] project-refresh-ready project=${project}\n`)
  }

  lifecycle?.throwIfAborted()
  process.stdout.write(`[info] [runtime:launch-step] fileutils-reset-start project=${project}\n`)
  const resetFileUtils = (phase?: AutomatorLaunchLifecycle) => resetWechatIdeFileUtilsByHttp(projectPath, {
    cliPath: resolveWechatCliPath(options.cliPath),
    timeoutMs: phase?.remainingMs(10_000) ?? 10_000,
    signal: phase?.signal,
  })
  if (lifecycle) {
    await lifecycle.phase(10_000, `reset fileutils ${project}`, resetFileUtils)
  }
  else {
    await runWithTimeout(resetFileUtils, 10_000, `reset fileutils ${project}`)
  }
  process.stdout.write(`[info] [runtime:launch-step] fileutils-reset-ready project=${project}\n`)

  lifecycle?.throwIfAborted()
  process.stdout.write(`[info] [runtime:launch-step] engine-build-start project=${project}\n`)
  try {
    await runWechatIdeEngineBuildByRuntimeHttp(projectPath, project, lifecycle, options.cliPath)
  }
  catch (error) {
    lifecycle?.throwIfAborted()
    if (isMissingEngineBuildEndpointError(error)) {
      process.stdout.write(`[warn] [runtime:launch-step] engine-build-http-skip reason=endpoint-missing project=${project}\n`)
      if (options.allowCliEngineBuildFallback === false) {
        process.stdout.write(`[warn] [runtime:launch-step] engine-build-cli-skip reason=bridge-session project=${project}\n`)
        await sleep(engineBuildFallbackSettleMs)
        return
      }
      const cliPath = resolveWechatCliPath(options.cliPath)
      const target = await confirmManagedEngineBuildProject(cliPath, projectPath, lifecycle)
      const buildArgs = ['engine', 'build', path.resolve(projectPath)]
      const runtimePort = target && getRuntimeWechatDevtoolsServicePort(target)
      if (runtimePort) {
        buildArgs.push(`--port=${runtimePort}`)
      }
      const build = () => execa(cliPath, buildArgs, {
        cwd: options.cwd,
        reject: false,
        timeout: lifecycle?.remainingMs(70_000) ?? 70_000,
        cancelSignal: lifecycle?.signal,
        killDescendants: true,
      })
      const result = lifecycle ? await lifecycle.step(build, { waitForExit: true }) : await build()
      lifecycle?.throwIfAborted()
      const combinedOutput = `${typeof result.stderr === 'string' ? result.stderr : ''}\n${typeof result.stdout === 'string' ? result.stdout : ''}`
      await rememberWechatDevtoolsServicePort(combinedOutput, cliPath)
      if ((result.exitCode ?? 1) !== 0) {
        const stderr = typeof result.stderr === 'string' ? result.stderr.replace(COMPACT_WHITESPACE_PATTERN, ' ').trim() : ''
        const stdout = typeof result.stdout === 'string' ? result.stdout.replace(COMPACT_WHITESPACE_PATTERN, ' ').trim() : ''
        const details = (stderr || stdout || `exit=${result.exitCode ?? 1}`).slice(0, 240)
        if (DEVTOOLS_CLI_ENGINE_BUILD_OPENED_PATTERN.test(`${stderr}\n${stdout}`)) {
          try {
            await runWechatIdeEngineBuildByRuntimeHttp(projectPath, project, lifecycle, options.cliPath)
            process.stdout.write(`[info] [runtime:launch-step] engine-build-ready source=http-after-cli-open project=${project}\n`)
            return
          }
          catch (httpRetryError) {
            lifecycle?.throwIfAborted()
            if (!isMissingEngineBuildEndpointError(httpRetryError)) {
              throw httpRetryError
            }
          }
          process.stdout.write(`[warn] [runtime:launch-step] engine-build-cli-opened-with-nonzero project=${project} settle=${engineBuildFallbackSettleMs}ms reason=${details}\n`)
          await sleep(engineBuildFallbackSettleMs)
          return
        }
        throw new Error(`Wechat DevTools CLI engine build failed: ${details}`)
      }
      await sleep(engineBuildFallbackSettleMs)
      process.stdout.write(`[info] [runtime:launch-step] engine-build-ready source=cli project=${project}\n`)
      return
    }
    throw error
  }
  process.stdout.write(`[info] [runtime:launch-step] engine-build-ready project=${project}\n`)
}

export async function prebuildAutomatorProjectIndex(
  projectPath: string | undefined,
  project: string,
  options: { cliPath?: string, cwd?: string, lifecycle?: AutomatorLaunchLifecycle } = {},
) {
  const lifecycle = options.lifecycle
  lifecycle?.throwIfAborted()
  if (!projectPath) {
    return
  }

  const cliPath = resolveWechatCliPath(options.cliPath)
  process.stdout.write(`[info] [runtime:launch-step] prebuild-start project=${project}\n`)
  const target = await confirmManagedEngineBuildProject(cliPath, projectPath, lifecycle)
  const buildArgs = ['engine', 'build', path.resolve(projectPath)]
  const runtimePort = target && getRuntimeWechatDevtoolsServicePort(target)
  if (runtimePort) {
    buildArgs.push(`--port=${runtimePort}`)
  }
  const build = () => execa(cliPath, buildArgs, {
    cwd: options.cwd,
    reject: false,
    timeout: lifecycle?.remainingMs(70_000) ?? 70_000,
    cancelSignal: lifecycle?.signal,
    killDescendants: true,
  })
  const result = lifecycle ? await lifecycle.step(build, { waitForExit: true }) : await build()
  lifecycle?.throwIfAborted()
  if ((result.exitCode ?? 1) !== 0) {
    const stderr = typeof result.stderr === 'string' ? result.stderr.replace(COMPACT_WHITESPACE_PATTERN, ' ').trim() : ''
    const stdout = typeof result.stdout === 'string' ? result.stdout.replace(COMPACT_WHITESPACE_PATTERN, ' ').trim() : ''
    const details = (stderr || stdout || `exit=${result.exitCode ?? 1}`).slice(0, 240)
    if (DEVTOOLS_CLI_ENGINE_BUILD_OPENED_PATTERN.test(`${stderr}\n${stdout}`)) {
      process.stdout.write(`[warn] [runtime:launch-step] prebuild-opened-with-nonzero project=${project} reason=${details}\n`)
      await sleep(1_200)
      return
    }
    throw new Error(`Wechat DevTools CLI prebuild failed: ${details}`)
  }
  await sleep(1_200)
  process.stdout.write(`[info] [runtime:launch-step] prebuild-ready project=${project}\n`)
}

async function closeUnstableRelaunchSession(
  miniProgram: any,
  options: RelaunchRecoveryOptions,
  route: string,
  attempt: number,
  error: unknown,
  failure?: RelaunchFailureInput,
) {
  try {
    const reason = error instanceof Error ? error.message : String(error)
    const text = `route=${route} attempt=${attempt} reason=${reason.replace(COMPACT_WHITESPACE_PATTERN, ' ').trim().slice(0, 240)}`
    process.stdout.write(`[warn] [runtime:relaunch-session-close] ${text} project=${options.project}\n`)
    appendIdeReportEvent({
      source: 'runtime',
      kind: 'message',
      project: options.project,
      level: 'warn',
      channel: 'relaunch-session-close',
      text,
    })
  }
  catch {
    // 关闭前诊断失败不能替换原错误或阻断原会话关闭。
  }
  if (failure && options.onRelaunchFailureBeforeClose) {
    const observation = await observeRelaunchFailureBeforeClose(options.onRelaunchFailureBeforeClose, failure)
    try {
      appendIdeReportEvent({
        source: 'runtime',
        kind: 'message',
        project: options.project,
        level: observation.status === 'completed' ? 'info' : 'warn',
        channel: 'relaunch-failure-observer',
        text: `status=${observation.status}`,
      })
    }
    catch {
      // 诊断报告失败也不能阻止原会话关闭。
    }
  }
  try {
    await miniProgram.close?.()
  }
  catch {
  }
}

export function enhanceMiniProgramRelaunch(miniProgram: any, options: RelaunchRecoveryOptions) {
  const meta = (miniProgram as Record<string, any>)[RELAUNCH_PATCH_META_KEY] as RelaunchPatchMeta | undefined
  if (meta?.wrapped) {
    return miniProgram
  }

  ;(miniProgram as Record<string, any>)[RELAUNCH_PATCH_META_KEY] = { wrapped: true } as RelaunchPatchMeta
  const rawReLaunch = miniProgram.reLaunch.bind(miniProgram)
  const disableRelaunchCurrentReady = shouldDisableAutomatorRelaunchCurrentReady()
  miniProgram.reLaunch = async (...args: any[]) => {
    const route = typeof args[0] === 'string' ? args[0] : '<unknown-route>'
    const rootSelectors = options.rootSelectorsRoute === undefined
      || normalizeRouteForCompare(options.rootSelectorsRoute) === normalizeRouteForCompare(route)
      ? options.rootSelectors
      : undefined
    const maxAttempts = 2

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      let page: any = null
      let rawReturnedPage: unknown
      let failurePhase: RelaunchFailurePhase = 'current-route-ready'

      try {
        if (attempt === 1 && !options.skipPageRootCheck && !disableRelaunchCurrentReady && !routeHasQuery(route)) {
          const currentPage = await waitForCurrentRouteReady(miniProgram, route, Math.min(QUICK_CURRENT_ROUTE_READY_TIMEOUT, RELAUNCH_READY_TIMEOUT), {
            checkDevtoolsLog: options.checkDevtoolsLog,
            rootSelectors,
          })
          if (currentPage) {
            process.stdout.write(`[info] [runtime:relaunch-current-ready] route=${route} attempt=${attempt}\n`)
            return currentPage
          }
        }

        failurePhase = 'devtools-log'
        options.checkDevtoolsLog?.(`raw reLaunch ${route}`)
        failurePhase = 'raw-reLaunch'
        page = await runWithTimeout(
          () => rawReLaunch(...args),
          RELAUNCH_READY_TIMEOUT,
          `raw reLaunch ${route}`,
        )
        if (!page) {
          throw new Error(`reLaunch returned empty page: ${route}`)
        }
        if (options.onRelaunchFailureBeforeClose) {
          rawReturnedPage = snapshotRelaunchPageIdentity(page)
        }

        failurePhase = 'devtools-log'
        options.checkDevtoolsLog?.(`reLaunch ${route}`)
        failurePhase = 'settle'
        if (RELAUNCH_SETTLE_DELAY > 0) {
          if (typeof page.waitFor === 'function') {
            await page.waitFor(RELAUNCH_SETTLE_DELAY)
          }
          else {
            await sleep(RELAUNCH_SETTLE_DELAY)
          }
        }

        if (!options.skipPageRootCheck) {
          failurePhase = 'page-root'
          const pageRoot = await waitForRelaunchPageRoot(page, ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT, rootSelectors)
          if (!pageRoot) {
            const currentPage = await waitForCurrentRouteReady(miniProgram, route, ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT, {
              checkDevtoolsLog: options.checkDevtoolsLog,
              rootSelectors,
            })
            if (currentPage) {
              return currentPage
            }
            throw new Error(`Timed out waiting page root after reLaunch: ${route}`)
          }
        }

        return page
      }
      catch (error) {
        if (!isLikelyRelaunchRetryableError(error)) {
          throw error
        }
        if (options.disableSessionRecovery) {
          throw error
        }
        const failure: RelaunchFailureInput | undefined = options.onRelaunchFailureBeforeClose
          ? {
              originalError: error,
              firstErrorObservedAt: new Date().toISOString(),
              failurePhase,
              route,
              attempt,
              rootSelectors,
              rawReturnedPage,
              fallback: { attempted: false, rootResult: 'not-checked' },
            }
          : undefined
        if (!isTransientDevtoolsPageMetadataError(error) && isLikelySimulatorBootErrorMessage(error instanceof Error ? error.message : String(error))) {
          await closeUnstableRelaunchSession(miniProgram, options, route, attempt, error, failure)
          throw error
        }
        try {
          const currentPageOptions = {
            appFunctionFallback: false,
            pageStackFallback: false,
            retries: 1,
            timeout: ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT,
          } as const
          if (failure) {
            failure.fallback.attempted = true
          }
          const currentPage = await runWithTimeout<Page | null>(
            () => miniProgram.currentPage(currentPageOptions),
            ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT,
            `read current page after reLaunch ${route}`,
          )
          if (failure) {
            failure.observedCurrentPage = {
              page: snapshotRelaunchPageIdentity(currentPage),
              observedAt: new Date().toISOString(),
              options: currentPageOptions,
            }
            failure.fallback.routeMatched = normalizeRouteForCompare(currentPage?.path ?? '') === normalizeRouteForCompare(route)
          }
          if (normalizeRouteForCompare(currentPage?.path ?? '') === normalizeRouteForCompare(route)) {
            if (options.skipPageRootCheck) {
              process.stdout.write(`[info] [runtime:relaunch-current-fallback] route=${route} attempt=${attempt} reason=${error instanceof Error ? error.message : String(error)}\n`)
              return currentPage ?? page
            }

            const pageRoot = await waitForRelaunchPageRoot(currentPage, ROUTE_READY_PAGE_ROOT_PROBE_TIMEOUT, rootSelectors)
            if (pageRoot) {
              process.stdout.write(`[info] [runtime:relaunch-fallback] route=${route} attempt=${attempt} reason=${error instanceof Error ? error.message : String(error)}\n`)
              return currentPage ?? page
            }
            if (failure) {
              failure.fallback.rootResult = 'missing'
            }
            process.stdout.write(`[warn] [runtime:relaunch-current-root-missing] route=${route} attempt=${attempt} reason=${error instanceof Error ? error.message : String(error)}\n`)
          }
          else {
            process.stdout.write(`[info] [runtime:relaunch-current-page] route=${route} attempt=${attempt} current=${currentPage?.path ?? '<none>'}\n`)
          }
        }
        catch (fallbackError) {
          if (failure) {
            failure.fallback.error = fallbackError
          }
          // currentPage 在 DevTools 路由切换瞬态可能继续超时，这里进入同会话重试或最终关闭。
        }
        if (isTransientDevtoolsPageMetadataError(error) && attempt < maxAttempts) {
          const retryDelayMs = options.retryDelayMs ?? DEFAULT_WARMUP_RELAUNCH_RETRY_DELAY
          process.stdout.write(`[warn] [runtime:relaunch-retry] route=${route} attempt=${attempt + 1}/${maxAttempts} delay=${retryDelayMs}ms reason=${error instanceof Error ? error.message : String(error)}\n`)
          await sleep(retryDelayMs)
          continue
        }
        await closeUnstableRelaunchSession(miniProgram, options, route, attempt, error, failure)
        throw error
      }
    }

    throw new Error(`Failed to reLaunch route after retry: ${route}`)
  }

  return miniProgram
}

function isRecoverableBridgeConnectError(error: unknown) {
  // 通用分类会把所有协议超时都标记为可重试，但桥接握手只能重试 Tool.getInfo
  // 探测；后续方法（例如 App.getCurrentPage）的超时属于真实协议错误，需原样抛出。
  if (error instanceof Error && 'code' in error && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT' && 'method' in error) {
    return error.method === 'Tool.getInfo'
  }
  return isRecoverableOperationError(error)
}

class AutomatorBridgeBudgetError extends Error {
  constructor(remainingMs: number) {
    super(`Insufficient budget to start automator bridge: ${Math.max(0, Math.floor(remainingMs))}ms remaining; the existing bridge connection settle requires more than ${BRIDGE_CONNECT_SETTLE_DELAY}ms.`)
    this.name = 'AutomatorBridgeBudgetError'
  }
}

function assertBridgeLaunchBudget(lifecycle: AutomatorLaunchLifecycle) {
  lifecycle.throwIfAborted()
  const remainingMs = lifecycle.deadlineAt - performance.now()
  if (remainingMs <= BRIDGE_CONNECT_SETTLE_DELAY) {
    throw new AutomatorBridgeBudgetError(remainingMs)
  }
}

async function connectAutomatorViaCliBridge(
  options: AutomatorCliBridgePayload,
  project: string,
  lifecycle: AutomatorLaunchLifecycle,
  monitor?: ReturnType<typeof createDevtoolsSimulatorBootLogMonitor>,
  onSessionMetadata?: LaunchAutomatorOptions['onSessionMetadata'],
  cleanupAttempt?: () => Promise<void>,
  journalPath?: string,
) {
  // 创建 journal 的异步步骤也会消耗预算；启动子进程前再次核对必经等待阶段。
  assertBridgeLaunchBudget(lifecycle)
  process.stdout.write(`[info] [runtime:launch-bridge-step] bootstrap-start project=${project}\n`)
  // 直接等待真实子进程完成；lifecycle.step 的取消 race 不能作为窗口收尾的进程退出证据。
  const result = await measureE2EPhase('automator-startup', async () => {
    const result = await execa('node', ['--import', 'tsx', AUTOMATOR_CLI_BRIDGE_PATH, JSON.stringify({ ...options, timeout: lifecycle.remainingMs(options.timeout) })], {
      cwd: options.cwd,
      reject: false,
      cancelSignal: lifecycle.signal,
      gracefulCancel: true,
      killDescendants: false,
      env: {
        ...process.env,
        [AUTOMATOR_LAUNCH_MODE_ENV]: '',
        ...(journalPath ? { [MANAGED_PROJECT_JOURNAL_ENV]: journalPath } : {}),
      },
    })
    lifecycle.throwIfAborted()
    process.stdout.write(`[info] [runtime:launch-bridge-step] bootstrap-exit code=${result.exitCode ?? 1} project=${project}\n`)
    if ((result.exitCode ?? 1) !== 0) {
      const stderr = typeof result.stderr === 'string' ? result.stderr.trim() : ''
      const stdout = typeof result.stdout === 'string' ? result.stdout.trim() : ''
      const details = stderr || stdout || `bridge exit code ${(result.exitCode ?? 1)}`
      throw new Error(`Failed to bootstrap automator cli bridge: ${details}`)
    }
    return result
  })
  lifecycle.throwIfAborted()

  const rawStdout = typeof result.stdout === 'string' ? result.stdout.trim() : ''
  if (!rawStdout) {
    throw new Error('Failed to bootstrap automator cli bridge: empty stdout')
  }

  let bridgeResult: AutomatorCliBridgeResult
  try {
    bridgeResult = JSON.parse(rawStdout) as AutomatorCliBridgeResult
  }
  catch (error) {
    throw new Error(`Failed to parse automator cli bridge output: ${rawStdout}`, {
      cause: error as Error,
    })
  }

  if (!bridgeResult.wsEndpoint || typeof bridgeResult.wsEndpoint !== 'string') {
    throw new Error(`Invalid automator cli bridge output: ${rawStdout}`)
  }
  if (process.env[MANAGED_PROJECT_JOURNAL_ENV] && !bridgeResult.managedProject) {
    throw new Error('Managed automator bridge did not return project ownership evidence')
  }
  // 同次启动的会话、失败恢复和最终收尾共用一个 owner，正常关闭后不再遗留 journal 回调。
  const closeProject = cleanupAttempt ?? (bridgeResult.managedProject
    ? ownDevtoolsCleanup(() => closeManagedWechatProject(bridgeResult.managedProject!))
    : undefined)
  if (closeProject) {
    lifecycle.own(closeProject, 'project-window')
  }
  await onSessionMetadata?.({
    projectPath: options.projectPath!,
    wsEndpoint: bridgeResult.wsEndpoint,
    port: Number(new URL(bridgeResult.wsEndpoint).port),
    ...(bridgeResult.managedProject ? { managedProject: bridgeResult.managedProject } : {}),
  })
  lifecycle.throwIfAborted()
  if (typeof bridgeResult.servicePort === 'number') {
    setRuntimeWechatDevtoolsServicePort(bridgeResult.servicePort, await resolveSelectedWechatDevtools(resolveWechatCliPath(options.cliPath)))
  }
  process.stdout.write(`[info] [runtime:launch-bridge-step] bootstrap-ready endpoint=${bridgeResult.wsEndpoint} project=${project}\n`)

  const connectDeadlineAt = performance.now() + lifecycle.remainingMs(Math.max(12_000, options.timeout ?? 30_000))
  let lastConnectError: unknown
  let miniProgram: any = null
  while (performance.now() < connectDeadlineAt) {
    lifecycle.throwIfAborted()
    try {
      monitor?.assertClean(`connect automator bridge ${bridgeResult.wsEndpoint}`)
      process.stdout.write(`[info] [runtime:launch-bridge-step] connect-attempt endpoint=${bridgeResult.wsEndpoint} project=${project}\n`)
      miniProgram = await measureE2EPhase('automator-connect', () => lifecycle.step(
        () => (automator as typeof automator & {
          connect: (options: { wsEndpoint: string, timeout?: number, signal?: AbortSignal }) => Promise<any>
        }).connect({
          wsEndpoint: bridgeResult.wsEndpoint,
          signal: lifecycle.signal,
          timeout: lifecycle.remainingMs(4_000),
        }),
        { stage: 'bridge-connect', waitForExit: true, disposeLate: disconnectLaunchSession },
      ))
      process.stdout.write(`[info] [runtime:launch-bridge-step] connect-ok endpoint=${bridgeResult.wsEndpoint} project=${project}\n`)
      break
    }
    catch (error) {
      lifecycle.throwIfAborted()
      lastConnectError = error
      const message = error instanceof Error ? error.message : String(error)
      lifecycle.recordFailure(error)
      if (!isRecoverableBridgeConnectError(error)
        && !DEVTOOLS_CONNECTION_CLOSED_PATTERNS.some(pattern => pattern.test(message))
        && !BRIDGE_CONNECT_TIMEOUT_PATTERN.test(message)
        && !BRIDGE_CONNECT_FAILURE_PATTERN.test(message)) {
        throw error
      }
      process.stdout.write(`[warn] [runtime:launch-bridge-step] connect-retry project=${project} reason=${message}\n`)
      await lifecycle.pause(400)
    }
  }

  if (!miniProgram) {
    throw new Error(`Failed to connect automator cli bridge: ${bridgeResult.wsEndpoint}`, {
      cause: lastConnectError as Error,
    })
  }

  process.stdout.write(`[info] [runtime:launch-bridge] connected=${bridgeResult.wsEndpoint} project=${project}\n`)
  appendIdeReportEvent({
    source: 'runtime',
    kind: 'message',
    project,
    level: 'info',
    channel: 'launch-bridge',
    text: `connected=${bridgeResult.wsEndpoint}`,
  })
  const endpointPort = new URL(bridgeResult.wsEndpoint).port
  if (closeProject) {
    attachManagedProjectSession(miniProgram, closeProject)
  }
  Reflect.set(miniProgram as object, '__WEAPP_VITE_SESSION_METADATA', {
    port: Number.parseInt(endpointPort, 10),
    projectPath: options.projectPath,
    wsEndpoint: bridgeResult.wsEndpoint,
    ...(bridgeResult.managedProject ? { managedProject: bridgeResult.managedProject } : {}),
  })
  const releaseSession = lifecycle.own(() => disconnectLaunchSession(miniProgram))
  await lifecycle.pause(BRIDGE_CONNECT_SETTLE_DELAY)
  releaseSession()
  return miniProgram
}

export async function launchAutomatorViaCliBridge(
  options: AutomatorCliBridgePayload,
  project: string,
  lifecycle: AutomatorLaunchLifecycle,
  monitor?: ReturnType<typeof createDevtoolsSimulatorBootLogMonitor>,
  onSessionMetadata?: LaunchAutomatorOptions['onSessionMetadata'],
  onManagedProject?: (close: () => Promise<void>) => void,
) {
  // 无法完成既有 settle 的预算不能授予新的窗口启动意图。
  assertBridgeLaunchBudget(lifecycle)
  const parentJournal = process.env[MANAGED_PROJECT_JOURNAL_ENV]
  const journalPath = parentJournal ? await createDevtoolsProjectJournal(parentJournal) : undefined
  const cleanupAttempt = journalPath
    ? ownDevtoolsCleanup(() => cleanupManagedWechatProjects({ journalPath, scope: 'journal' }))
    : undefined
  if (cleanupAttempt) {
    onManagedProject?.(cleanupAttempt)
  }
  try {
    return await connectAutomatorViaCliBridge(options, project, lifecycle, monitor, onSessionMetadata, cleanupAttempt, journalPath)
  }
  catch (error) {
    try {
      await cleanupAttempt?.()
    }
    catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'IDE bridge failed and its project cleanup did not complete', { cause: error })
    }
    throw error
  }
}

function launchDevtoolsAutomator(options: LaunchAutomatorOptions, launchGuard: TerminalRuntimeLaunchGuard) {
  async function assertLaunchAllowed() {
    const blocked = await launchGuard.blockedError()
    if (blocked) {
      throw blocked
    }
  }

  patchNetListenToLoopback()
  const { configureHeadlessSession: _configureHeadlessSession, headlessCompiledTemplatePaths: _headlessCompiledTemplatePaths, onOwnedSnapshot, onSessionMetadata, onRelaunchFailureBeforeClose, bridgeProjectMode, disableRelaunchSessionRecovery, engineBuildFallbackSettleMs, launchMode: requestedLaunchMode, maxLaunchRetries, projectConfig, refreshProjectAfterConnect, retryWarmupTimeout, skipRelaunchPageRootCheck, skipWarmup, timeout, trustProject, warmupAllowRelaunch, warmupAnyPage, warmupRootSelectors, warmupRoute, ...rest } = options
  const selectedCliPath = resolveWechatCliPath(rest.cliPath)
  rest.cliPath = selectedCliPath
  const resolvedTrustProject = trustProject ?? isProjectPathTrustedByEnv(rest.projectPath)
  const project = resolveReportProjectPath(rest.projectPath)
  const launchTimeout = timeout ?? 90_000
  const launchAttemptTimeout = Math.max(LAUNCH_ATTEMPT_TIMEOUT, launchTimeout)
  const launchRetries = resolveLaunchRetryCount(maxLaunchRetries)
  const launchMode = requestedLaunchMode ?? resolveAutomatorLaunchMode()
  const startupDiagnostics = new Map<string, ReturnType<typeof createStartupProtocolDiagnostics>>()
  const launchEvidence = createAutomatorLaunchEvidence(import.meta.url, { requestedProjectPath: rest.projectPath })
  let forceProjectRefreshAfterRetry = false
  let lastLaunchFailure: { error: unknown } | undefined
  const operation = new AutomatorLaunchLifecycle(launchTimeout, 'launch automator')
  return (async () => {
    const selectedTarget = await resolveSelectedWechatDevtools(selectedCliPath)
    for (let attempt = 1; attempt <= launchRetries; attempt += 1) {
      await assertLaunchAllowed()
      let miniProgram: any = null
      let bridgeLaunch: Promise<any> | undefined
      let closeAttemptProject: (() => Promise<void>) | undefined
      let bridgeWrapperProject: BridgeWrapperProject | undefined
      let runtimeLogSubscription: ReturnType<typeof createRuntimeLogSubscription> | undefined
      const attemptBudget = operation.remainingMs(launchAttemptTimeout)
      const lifecycle = new AutomatorLaunchLifecycle(attemptBudget, `launch automator#${attempt}`, operation.signal)
      const attemptDeadlineAt = lifecycle.deadlineAt
      const devtoolsLogMonitor = createDevtoolsSimulatorBootLogMonitor(project)
      try {
        return await lifecycle.run(
          async () => {
            process.stdout.write(`[info] [runtime:launch-step] preflight project=${project}\n`)
            const projectMeta = await measureE2EPhase('automator-preflight', () => lifecycle.step(() => resolveLaunchProjectMeta(rest.projectPath)))
            const resolvedWarmupRoute = typeof warmupRoute === 'string' && warmupRoute.trim()
              ? `/${warmupRoute.trim().replace(LEADING_SLASH_PATTERN, '')}`
              : projectMeta?.warmupRoute
            process.stdout.write(`[info] [runtime:launch-step] preflight-ready project=${project} warmup=${resolvedWarmupRoute ?? '<none>'}\n`)
            const mergedProjectConfig = projectConfig
              ? {
                  libVersion: DEFAULT_LIB_VERSION,
                  ...projectConfig,
                }
              : undefined
            bridgeWrapperProject = launchMode === AUTOMATOR_LAUNCH_MODE_BRIDGE
              ? prepareAutomatorBridgeWrapperProject(rest.projectPath, projectMeta, bridgeProjectMode)
              : undefined
            if (bridgeWrapperProject) {
              const mode = bridgeWrapperProject.stopSync ? 'snapshot' : 'direct'
              const runtimeRoot = resolveReportProjectPath(bridgeWrapperProject.runtimeRoot)
              process.stdout.write(`[info] [runtime:launch-step] bridge-project-ready mode=${mode} runtimeRoot=${runtimeRoot} project=${project}\n`)
            }
            if (bridgeWrapperProject?.stopSync) {
              await onOwnedSnapshot?.({ projectPath: bridgeWrapperProject.path, cliPath: rest.cliPath! })
            }
            await lifecycle.step(() => waitForBridgeWrapperWarmupAsset(bridgeWrapperProject, resolvedWarmupRoute, project))
            const launchProjectPath = bridgeWrapperProject?.path ?? rest.projectPath
            const launchRest = {
              ...rest,
              ...(launchProjectPath ? { projectPath: launchProjectPath } : {}),
            }
            const launchOptions = {
              ...launchRest,
              timeout: lifecycle.remainingMs(launchTimeout),
              trustProject: resolvedTrustProject,
              ...(mergedProjectConfig ? { projectConfig: mergedProjectConfig } : {}),
            }
            const shouldPrebuild = launchMode === AUTOMATOR_LAUNCH_MODE_BRIDGE
              ? shouldPrebuildAutomatorBridgeProject()
              : shouldPrebuildAutomatorProject()
            launchEvidence.record('launch-options-ready', {
              attempt,
              actualProjectPath: launchProjectPath,
              selectedInstallation: selectedTarget,
              launchOptions: { ...launchOptions, launchMode, bridgeProjectMode, warmupRoute: resolvedWarmupRoute, skipWarmup, warmupAllowRelaunch, refreshProjectAfterConnect, prebuild: shouldPrebuild, maxLaunchRetries },
            })
            const managedProject = Boolean(process.env[MANAGED_PROJECT_JOURNAL_ENV])
            if (shouldPrebuild && !managedProject) {
              await lifecycle.step(() => prebuildAutomatorProjectIndex(launchProjectPath, project, {
                cliPath: rest.cliPath,
                cwd: rest.cwd,
                lifecycle,
              }))
            }
            lifecycle.throwIfAborted()
            await assertLaunchAllowed()
            process.stdout.write(`[info] [runtime:launch-step] connect-start mode=${launchMode || 'direct'} project=${project}\n`)
            const usesBridge = launchMode === AUTOMATOR_LAUNCH_MODE_BRIDGE || managedProject
            miniProgram = usesBridge
              ? await (bridgeLaunch = launchAutomatorViaCliBridge(launchEvidence.enabled ? { ...launchOptions, launchEvidenceId: launchEvidence.launchId } : launchOptions, project, lifecycle, devtoolsLogMonitor, onSessionMetadata, (close) => {
                  closeAttemptProject = close
                }))
              : await measureE2EPhase('automator-startup', () => lifecycle.step(() => runWithDevtoolsLogMonitor(
                  () => launchDirectAutomatorWithHostReceipt(
                    selectedTarget,
                    () => automator.launch({ ...launchOptions, signal: lifecycle.signal, timeout: lifecycle.remainingMs(launchTimeout) }),
                    lifecycle.signal,
                  ),
                  lifecycle.remainingMs(launchTimeout),
                  'connect direct',
                  devtoolsLogMonitor,
                  async (lateMiniProgram) => {
                    try {
                      await disconnectLaunchSession(lateMiniProgram)
                    }
                    catch {
                    }
                  },
                ), { disposeLate: disconnectLaunchSession }))
            if (!usesBridge) {
              await recordOwnedDirectDevtoolsHostReceipt(selectedTarget)
            }
            lifecycle.own(() => disconnectLaunchSession(miniProgram), 'automator-session')
            // engine build 可能先开项目；受管任务必须先取得 agent start 的窗口回执。
            if (shouldPrebuild && managedProject) {
              await lifecycle.step(() => prebuildAutomatorProjectIndex(launchProjectPath, project, {
                cliPath: rest.cliPath,
                cwd: rest.cwd,
                lifecycle,
              }))
            }
            await lifecycle.step(() => assertSelectedWechatDevtoolsRuntime(selectedTarget, miniProgram))
            lifecycle.throwIfAborted()
            devtoolsLogMonitor.assertClean(`connect ${launchMode || 'direct'}`)
            process.stdout.write(`[info] [runtime:launch-step] connect-ready mode=${launchMode || 'direct'} project=${project}\n`)
            const withRuntimeLogs = await lifecycle.step(() => enhanceMiniProgramWithRuntimeLogs(miniProgram, project))
            if (usesBridge && typeof miniProgram.waitForAppReady === 'function') {
              // bridge 的 Tool.getInfo 只确认控制接口；AppService 就绪后才能建立 CDP 通道。
              const readinessBudget = Math.min(lifecycle.remainingMs(), BRIDGE_APP_READY_TIMEOUT)
              const timeoutMargin = Math.min(500, Math.floor(readinessBudget / 4))
              const readyBudget = Math.max(1, readinessBudget - timeoutMargin)
              try {
                await lifecycle.step(() => runWithDevtoolsLogMonitor(
                  () => miniProgram.waitForAppReady(readyBudget),
                  readinessBudget,
                  'bridge AppService readiness',
                  devtoolsLogMonitor,
                ), { stage: 'app-ready' })
              }
              catch (error) {
                if (!isAppServiceReadinessTimeoutError(error)) {
                  throw error
                }
                devtoolsLogMonitor.assertClean('bridge AppService readiness timeout')
                process.stdout.write(`[warn] [runtime:launch-step] app-ready-timeout project=${project} budget=${readinessBudget}ms reason=${error instanceof Error ? error.message : String(error)}\n`)
                appendIdeReportEvent({
                  source: 'runtime',
                  kind: 'message',
                  project,
                  level: 'warn',
                  channel: 'app-ready',
                  text: `timeout=${readinessBudget}ms action=retry-owned-launch`,
                })
                throw error
              }
            }
            // 订阅从本阶段开始计时，同时遵守原有整个启动 attempt 的截止时间。
            const subscriptionDeadlineAt = Math.min(performance.now() + launchTimeout, attemptDeadlineAt)
            const subscriptionTimeout = Math.max(1, Math.floor(subscriptionDeadlineAt - performance.now()))
            runtimeLogSubscription = createRuntimeLogSubscription({
              deadlineAt: subscriptionDeadlineAt,
              timeoutMessages: [
                `Timeout in runtime log subscription after ${subscriptionTimeout}ms`,
                `Timeout in launch automator#${attempt} after ${attemptBudget}ms`,
              ],
              subscribe: (timeoutMs) => {
                ensureRuntimeLogMeta(miniProgram, project).startSubscription()
                return miniProgram.enableLog(timeoutMs, { structured: true })
              },
              assertClean: () => devtoolsLogMonitor.assertClean('runtime log subscription', true),
              onRetry: ({ attempt, elapsedMs, remainingMs }) => {
                process.stdout.write(`[info] [runtime:log-subscription-retry] attempt=${attempt} elapsed=${Math.round(elapsedMs)}ms remaining=${remainingMs}ms project=${project}\n`)
              },
            })
            await runWithDevtoolsLogMonitor(
              () => runtimeLogSubscription!.wait(),
              subscriptionTimeout,
              'runtime log subscription',
              devtoolsLogMonitor,
            ).finally(() => runtimeLogSubscription?.abort())
            lifecycle.throwIfAborted()
            await lifecycle.step(() => devtoolsLogMonitor.waitForPendingReady(lifecycle))
            const shouldRefreshProject = refreshProjectAfterConnect
              || shouldRefreshAutomatorBridgeProjectAfterConnect()
              || forceProjectRefreshAfterRetry
            if (!shouldRefreshProject) {
              process.stdout.write(`[info] [runtime:launch-step] post-connect-refresh-skip project=${project}\n`)
            }
            else {
              await lifecycle.step(() => refreshMiniProgramProjectIndex(launchProjectPath, project, {
                allowCliEngineBuildFallback: true,
                cliPath: rest.cliPath,
                cwd: rest.cwd,
                engineBuildFallbackSettleMs,
                refreshProject: true,
                lifecycle,
              }))
              await lifecycle.step(() => compileMiniProgramProject(withRuntimeLogs, project))
              // 刷新和编译仍属于同次启动，保留此前错误供会话诊断与关闭摘要使用。
              forceProjectRefreshAfterRetry = false
            }
            const shouldWarmup = !shouldSkipAutomatorWarmup(skipWarmup)
            if (resolvedWarmupRoute && shouldWarmup) {
              let diagnostics = startupDiagnostics.get(resolvedWarmupRoute)
              if (!diagnostics) {
                diagnostics = createStartupProtocolDiagnostics(project, resolvedWarmupRoute)
                startupDiagnostics.set(resolvedWarmupRoute, diagnostics)
              }
              process.stdout.write(`[info] [runtime:launch-step] warmup-start route=${resolvedWarmupRoute} project=${project}\n`)
              await measureE2EPhase('first-screen', () => lifecycle.step(() => warmupMiniProgramRoute(withRuntimeLogs, resolvedWarmupRoute, project, {
                startupDiagnostics: diagnostics,
                signal: lifecycle.signal,
                allowAnyPage: warmupAnyPage,
                allowRelaunch: warmupAllowRelaunch !== false,
                checkDevtoolsLog: (...args) => {
                  lifecycle.throwIfAborted()
                  devtoolsLogMonitor.assertClean(...args)
                },
                rootSelectors: warmupRootSelectors,
              })))
            }
            lifecycle.throwIfAborted()
            await lifecycle.step(() => devtoolsLogMonitor.finishStartup(lifecycle))
            const relaunchOptions: RelaunchRecoveryOptions = {
              checkDevtoolsLog: devtoolsLogMonitor.assertClean,
              cliPath: rest.cliPath,
              cwd: rest.cwd,
              disableSessionRecovery: disableRelaunchSessionRecovery,
              onRelaunchFailureBeforeClose,
              project,
              projectPath: launchProjectPath,
              rootSelectors: resolvedWarmupRoute ? warmupRootSelectors : undefined,
              rootSelectorsRoute: resolvedWarmupRoute,
              skipPageRootCheck: skipRelaunchPageRootCheck,
            }
            const withRelaunch = enhanceMiniProgramRelaunch(withRuntimeLogs, relaunchOptions)
            if (!bridgeWrapperProject?.stopSync) {
              registerAutomatorReconnect(withRelaunch, {
                target: selectedTarget,
                timeout: launchTimeout,
                connect: options => automator.connect(options) as Promise<MiniProgram>,
                configure: async (session, reconnectScope) => {
                  await reconnectScope.step(() => assertSelectedWechatDevtoolsRuntime(selectedTarget, session))
                  await enableReconnectedAutomatorRuntimeLogs(session, project, reconnectScope, () => {
                    devtoolsLogMonitor.assertClean('reconnect runtime log subscription', true)
                  })
                  enhanceMiniProgramRelaunch(session, relaunchOptions)
                },
              })
            }
            return attachBridgeWrapperSyncCleanup(withRelaunch, bridgeWrapperProject)
          },
        )
      }
      catch (caughtError) {
        launchEvidence.record('launch-rejected', { attempt, actualProjectPath: bridgeWrapperProject?.path ?? rest.projectPath, selectedInstallation: selectedTarget, rejection: caughtError })
        const normalizedError = caughtError instanceof AutomatorBridgeBudgetError && lastLaunchFailure
          ? lastLaunchFailure.error
          : runtimeLogSubscription?.normalizeError(caughtError) ?? caughtError
        let error = devtoolsLogMonitor.normalizeError(normalizedError)
        try {
          // 先冻结父 journal；清理等待不能授予另一 case 或 worker 新的启动资格。
          await launchGuard.record(error)
        }
        catch (stateError) {
          error = stateError
        }
        operation.recordFailure(error)
        lastLaunchFailure = { error }
        try {
          await cleanupFailedBridgeLaunch({
            error,
            bridgeLaunch,
            getCloseProject: () => closeAttemptProject,
            snapshot: bridgeWrapperProject,
            subscription: runtimeLogSubscription,
          })
        }
        catch (cleanupError) {
          // 已知启动首错沿 cause 保留；清理失败仍立即终止，不扫描任意聚合错误推断终态。
          handleLaunchError(new AggregateError([error, cleanupError], 'IDE launch failed and its owned resources could not be released', { cause: error }), project)
        }
        if (
          isWarmupRelaunchTimeoutError(error)
          || isWarmupPageRootTimeoutError(error)
          || isLikelyDevtoolsLaunchCacheStaleMessage(extractExecutionErrorText(error))
        ) {
          forceProjectRefreshAfterRetry = true
        }
        // 日志订阅已在同一连接内等待完整预算；失败时保留真实错误，不再重启 IDE 掩盖启动结果。
        if (runtimeLogSubscription?.pending) {
          handleLaunchError(error, project)
        }

        if (!retryWarmupTimeout && (isWarmupRelaunchTimeoutError(error) || isWarmupPageRootTimeoutError(error))) {
          handleLaunchError(error, project)
        }

        if (performance.now() >= operation.deadlineAt) {
          handleLaunchError(error, project)
        }
        if (attempt < launchRetries && isLikelyLaunchRetryableError(error)) {
          const usesBridge = launchMode === AUTOMATOR_LAUNCH_MODE_BRIDGE || Boolean(process.env[MANAGED_PROJECT_JOURNAL_ENV])
          // 重试必须先支付既有退避；已确定无法完成的下一轮保留本轮根因。
          if (usesBridge && operation.deadlineAt - performance.now() <= LAUNCH_RETRY_DELAY + BRIDGE_CONNECT_SETTLE_DELAY) {
            handleLaunchError(error, project)
          }
          const rawMessage = error instanceof Error ? error.message : String(error)
          const compactMessage = rawMessage.replace(COMPACT_WHITESPACE_PATTERN, ' ').trim()
          const retryLine = `[warn] [runtime:launch-retry] attempt=${attempt}/${launchRetries} delay=${LAUNCH_RETRY_DELAY}ms reason=${compactMessage.slice(0, 240)}`
          process.stdout.write(`${retryLine}\n`)
          appendIdeReportEvent({
            source: 'runtime',
            kind: 'message',
            project,
            level: 'warn',
            channel: 'launch-retry',
            text: `attempt=${attempt}/${launchRetries} delay=${LAUNCH_RETRY_DELAY}ms reason=${compactMessage.slice(0, 240)}`,
          })
          const recovery = new AutomatorLaunchLifecycle(operation.remainingMs(), 'launch recovery')
          await recovery.run(async (scope) => {
            await scope.step(() => cleanupDevtoolsProcessStateAfterLaunchFailure(error, project), { waitForExit: true })
            await scope.pause(LAUNCH_RETRY_DELAY)
          })
          continue
        }

        handleLaunchError(error, project)
      }
    }

    throw new Error('[runtime:launch] exhausted launch retries')
  })().finally(() => {
    for (const diagnostics of startupDiagnostics.values()) {
      diagnostics.finish(false)
    }
  })
}

export function launchAutomator(options: LaunchAutomatorOptions) {
  const provider = resolveRuntimeProviderName()
  if (provider === 'headless') {
    return launchHeadlessAutomator({
      configureSession: options.configureHeadlessSession,
      compiledTemplatePaths: options.headlessCompiledTemplatePaths,
      projectPath: options.projectPath!,
      onSessionCreated(session) {
        enhanceMiniProgramWithRuntimeLogs(session, resolveReportProjectPath(options.projectPath!))
      },
    }).catch((error: unknown) => {
      appendIdeReportEvent({
        source: 'runtime',
        kind: 'message',
        project: resolveReportProjectPath(options.projectPath!),
        level: 'error',
        channel: 'launch',
        text: error instanceof Error ? error.stack || error.message : normalizeRuntimeConsoleText(error),
      })
      throw error
    })
  }
  assertRuntimeProviderImplemented(provider)
  return (async () => {
    const guard = await createTerminalRuntimeLaunchGuard(process.env[MANAGED_PROJECT_JOURNAL_ENV])
    const blocked = await guard.blockedError()
    if (blocked) {
      throw blocked
    }
    return launchDevtoolsAutomator(options, guard)
  })()
}

async function assertDevtoolsLoggedInWithoutTiming(projectPath: string) {
  if (loginPreflightPassed) {
    return
  }

  let miniProgram: any = null
  let closeError: unknown = null
  try {
    const loginState = await resolveDevtoolsCliLoginState()
    if (loginState === false) {
      throw createDevtoolsLoginRequiredError('需要重新登录')
    }
    if (loginState === null && resolveAutomatorLaunchMode() !== AUTOMATOR_LAUNCH_MODE_BRIDGE) {
      miniProgram = await launchAutomator({
        projectPath,
        timeout: DEFAULT_LOGIN_PREFLIGHT_TIMEOUT,
      })
    }
    loginPreflightPassed = true
  }
  catch (error) {
    if (isDevtoolsLoginRequiredError(error)) {
      throw createDevtoolsLoginRequiredError(error)
    }
    throw error
  }
  finally {
    if (miniProgram) {
      try {
        await miniProgram.close()
      }
      catch (error) {
        if (!DEVTOOLS_CONNECTION_CLOSED_PATTERNS.some(pattern => pattern.test(error instanceof Error ? error.message : String(error)))) {
          closeError = error
        }
      }
    }
  }
  if (closeError) {
    throw closeError
  }
}

export async function assertDevtoolsLoggedIn(projectPath: string) {
  return await measureE2EPhase('login-preflight', () => assertDevtoolsLoggedInWithoutTiming(projectPath))
}

export function isDevtoolsHttpPortError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return isLikelyDevtoolsInfraErrorMessage(message)
    || DEVTOOLS_CONNECTION_CLOSED_PATTERNS.some(pattern => pattern.test(message))
    || LAUNCH_TIMEOUT_PATTERN.test(message)
}

export function isDevtoolsSimulatorBootError(error: unknown) {
  const message = extractExecutionErrorText(error) || String(error)
  return isLikelySimulatorBootErrorMessage(message)
}
