import type { ManagedWechatHostIdentity, ManagedWechatInstallationExitEvidence } from '../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/types'
import type { ResolvedWechatDevtoolsTarget } from '../../packages/weapp-ide-cli/src/devtoolsTarget'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { runWechatCliCommand } from '../../packages/weapp-ide-cli/src/cli/run-wechat-cli'
import { detectWechatDevtoolsServicePort } from '../../packages/weapp-ide-cli/src/cli/wechatDevtoolsSettings'
import { readManagedProcessIdentity, sameManagedProcess } from '../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/host'
import { resolveWechatDevtoolsTarget } from '../../packages/weapp-ide-cli/src/devtoolsTarget'
import { isWechatDevtoolsTargetExecutable, listWindowsWechatDevtoolsProcesses } from '../../packages/weapp-ide-cli/src/devtoolsTarget/host'
import { selectWechatE2EInstallation } from './devtoolsCli'
import { matchesDevtoolsHostReceipt, removeDevtoolsHostReceipt } from './devtoolsHostReceipt'

const HOST_WAIT_TIMEOUT_MS = 30_000
const HOST_POLL_INTERVAL_MS = 100
const DEVTOOLS_CLI_ENV = 'WEAPP_VITE_E2E_DEVTOOLS_CLI_PATH'
export const DEVTOOLS_HOST_CLAIMED_ENV = 'WEAPP_VITE_E2E_DEVTOOLS_HOST_CLAIMED'

export type DevtoolsHostState = 'cold' | 'selected' | 'foreign' | 'unknown'

export interface DevtoolsHostSnapshot {
  state: DevtoolsHostState
  identities: ManagedWechatHostIdentity[]
}

export interface DevtoolsHostLease {
  target: ResolvedWechatDevtoolsTarget
  claimedAt: string
  initial: DevtoolsHostSnapshot
  recoveredFrom?: DevtoolsHostSnapshot
}

export interface QuitClaimedDevtoolsHostOptions {
  pollIntervalMs?: number
  timeoutMs?: number
}

export interface DevtoolsHostExitEvidence {
  checkedAt: string
  before: DevtoolsHostSnapshot
  after: DevtoolsHostSnapshot
  quitDispatched: boolean
  exitedHostIdentities: ManagedWechatHostIdentity[]
  installationInspection?: ManagedWechatInstallationExitEvidence['processInspection']
}

function lockDirectories(target: ResolvedWechatDevtoolsTarget) {
  return new Set([target.profileDir, path.dirname(target.profileDir)])
}

function parseLockPid(link: string) {
  const match = /-(\d+)$/.exec(link)
  return match ? Number(match[1]) : undefined
}

async function inspectWindowsDevtoolsHost(target: ResolvedWechatDevtoolsTarget, platform: NodeJS.Platform): Promise<DevtoolsHostSnapshot> {
  let processes
  try {
    processes = await listWindowsWechatDevtoolsProcesses()
  }
  catch {
    return { state: 'unknown', identities: [] }
  }
  const identities: ManagedWechatHostIdentity[] = []
  for (const process of processes) {
    if (!process.started) {
      return { state: 'unknown', identities }
    }
    const identity = { pid: process.pid, executable: process.executable, started: process.started }
    identities.push(identity)
    if (!isWechatDevtoolsTargetExecutable(target, identity.executable, platform)) {
      return { state: 'foreign', identities }
    }
  }
  return { state: identities.length ? 'selected' : 'cold', identities }
}

/** 读取共享 SingletonLock；锁缺失才代表可以认领，异常或未知 PID 都必须保守阻断。 */
export async function inspectDevtoolsHost(target: ResolvedWechatDevtoolsTarget, platform: NodeJS.Platform = process.platform): Promise<DevtoolsHostSnapshot> {
  if (platform === 'win32') {
    return await inspectWindowsDevtoolsHost(target, platform)
  }
  const identities: ManagedWechatHostIdentity[] = []
  let unknown = false
  for (const directory of lockDirectories(target)) {
    let link: string
    try {
      link = await fs.readlink(`${directory}/SingletonLock`)
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        continue
      }
      unknown = true
      continue
    }
    const pid = parseLockPid(link)
    if (!pid) {
      unknown = true
      continue
    }
    try {
      const identity = await readManagedProcessIdentity(pid)
      if (!identity) {
        unknown = true
      }
      else {
        identities.push(identity)
        if (!isWechatDevtoolsTargetExecutable(target, identity.executable, platform)) {
          return { state: 'foreign', identities }
        }
      }
    }
    catch {
      unknown = true
    }
  }
  if (unknown) {
    return { state: 'unknown', identities }
  }
  return { state: identities.length ? 'selected' : 'cold', identities }
}

/** 只有冷宿主或精确匹配本任务回执的遗留宿主可取得本轮关闭权；手动或未知宿主直接停止当前 lane。 */
export async function claimDevtoolsHost(cliPath = process.env[DEVTOOLS_CLI_ENV]?.trim()) {
  const target = cliPath
    ? await resolveWechatDevtoolsTarget({ cliPath })
    : await selectWechatE2EInstallation()
  const initial = await inspectDevtoolsHost(target)
  if (initial.state === 'cold') {
    await removeDevtoolsHostReceipt(target)
    return { target, initial, claimedAt: new Date().toISOString() } satisfies DevtoolsHostLease
  }
  if (initial.state === 'selected' && await matchesDevtoolsHostReceipt(target, initial)) {
    const recoveredLease = { target, initial, claimedAt: new Date().toISOString(), recoveredFrom: initial } satisfies DevtoolsHostLease
    // 回收逻辑与公开退出 API 共用同一条身份核验路径，保持官方 quit 的单一实现。
    // eslint-disable-next-line ts/no-use-before-define
    await quitClaimedDevtoolsHost(recoveredLease)
    const recovered = await inspectDevtoolsHost(target)
    if (recovered.state !== 'cold') {
      throw new Error(`Recovered WeChat DevTools host did not become cold: ${recovered.state}. Preserve it and stop the IDE lane.`)
    }
    return { target, initial: recovered, claimedAt: new Date().toISOString(), recoveredFrom: initial } satisfies DevtoolsHostLease
  }
  throw Object.assign(new Error(`Cannot claim WeChat DevTools host before task start: ${initial.state}. Preserve the existing host and stop the IDE lane.`), { code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
}

async function assertClaimedHostGone(lease: DevtoolsHostLease, identities: ManagedWechatHostIdentity[], remaining: () => number) {
  remaining()
  const current = await inspectDevtoolsHost(lease.target)
  remaining()
  if (current.state !== 'cold') {
    throw new Error(`WeChat DevTools quit returned but the host is still ${current.state}; preserve it and stop the IDE lane.`)
  }
  for (const identity of identities) {
    remaining()
    const live = await readManagedProcessIdentity(identity.pid)
    remaining()
    if (live && sameManagedProcess(live, identity)) {
      throw new Error('WeChat DevTools quit returned but a claimed host process is still alive.')
    }
  }
  return current
}

function createHostWaitBudget(timeoutMs: number) {
  const deadline = performance.now() + timeoutMs
  const remaining = () => {
    const timeout = Math.floor(deadline - performance.now())
    if (timeout <= 0) {
      throw new Error('WeChat DevTools host exit verification deadline expired.')
    }
    return timeout
  }
  return { deadline, remaining }
}

async function inspectClaimedInstallationExit(lease: DevtoolsHostLease, remaining: () => number): Promise<DevtoolsHostExitEvidence['installationInspection']> {
  if (process.platform === 'darwin' && lease.target.appPath.includes('/Contents/')) {
    const { inspectExitedWechatInstallation } = await import('../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/installationExit/processes')
    const inspection = await inspectExitedWechatInstallation(lease.target, process.platform, { timeoutMs: remaining() })
    remaining()
    return inspection
  }
}

/** 调用官方 quit，并等待锁、宿主 PID 与 macOS 安装进程清单全部消失。 */
export async function quitClaimedDevtoolsHost(lease: DevtoolsHostLease, options: QuitClaimedDevtoolsHostOptions = {}): Promise<DevtoolsHostExitEvidence> {
  const timeoutMs = options.timeoutMs ?? HOST_WAIT_TIMEOUT_MS
  const pollIntervalMs = options.pollIntervalMs ?? HOST_POLL_INTERVAL_MS
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || !Number.isSafeInteger(pollIntervalMs) || pollIntervalMs <= 0) {
    throw new Error('WeChat DevTools host exit verification requires positive timeout and polling interval values.')
  }
  const before = await inspectDevtoolsHost(lease.target)
  if (before.state === 'cold') {
    const { remaining } = createHostWaitBudget(timeoutMs)
    // 共享锁已经消失不证明安装 helper 退出；只读核验，不再拉起 CLI 或增加退出权限。
    const installationInspection = await inspectClaimedInstallationExit(lease, remaining)
    remaining()
    const after = await assertClaimedHostGone(lease, [], remaining)
    remaining()
    await removeDevtoolsHostReceipt(lease.target)
    return { checkedAt: new Date().toISOString(), before, after, quitDispatched: false, exitedHostIdentities: [], installationInspection }
  }
  if (before.state !== 'selected') {
    throw new Error(`Cannot quit a WeChat DevTools host that is ${before.state}; ownership is not proven.`)
  }
  if (lease.recoveredFrom && !await matchesDevtoolsHostReceipt(lease.target, before)) {
    throw new Error('Recovered WeChat DevTools host identity changed before official quit; preserve it and stop the IDE lane.')
  }
  const detected = await detectWechatDevtoolsServicePort({ target: lease.target })
  const quitArgs = detected.servicePort && detected.servicePortEnabled !== false
    ? ['quit', `--port=${detected.servicePort}`]
    : ['quit']
  await runWechatCliCommand(quitArgs, { target: lease.target, timeout: HOST_WAIT_TIMEOUT_MS })
  const { deadline, remaining } = createHostWaitBudget(timeoutMs)
  let lastError: unknown
  while (performance.now() < deadline) {
    try {
      remaining()
      const after = await assertClaimedHostGone(lease, before.identities, remaining)
      const installationInspection = await inspectClaimedInstallationExit(lease, remaining)
      remaining()
      await removeDevtoolsHostReceipt(lease.target, before.identities)
      return { checkedAt: new Date().toISOString(), before, after, quitDispatched: true, exitedHostIdentities: before.identities, installationInspection }
    }
    catch (error) {
      lastError = error
      const delay = Math.min(pollIntervalMs, Math.floor(deadline - performance.now()))
      if (delay > 0) {
        await sleep(delay)
      }
    }
  }
  throw new Error(`WeChat DevTools host did not fully exit after quit: ${lastError instanceof Error ? lastError.message : String(lastError)}`)
}
