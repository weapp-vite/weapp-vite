import type { ResolvedWechatDevtoolsTarget } from './index'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
// 保留现有 execa 依赖，统一处理 Windows 命令解析、超时和失败输出。
// eslint-disable-next-line e18e/ban-dependencies
import { execa } from 'execa'
import { withPowerShellUtf8Output } from '../utils/powershell'
import { resolveWechatInspectionTimeout, WINDOWS_PROCESS_STARTED_PROJECTION } from './inspection'

export interface WechatDevtoolsHostInspectionOptions {
  platform?: NodeJS.Platform
  signal?: AbortSignal
  timeout?: number
}

export interface WechatDevtoolsWindowsProcess {
  pid: number
  executable: string
  started?: string
}

// 安装包在中文系统上使用本地化进程名，英文旧名仍需兼容；两边共用同一清单。
// 跨安装宿主只能按名称预筛选，未列出的新渠道命名会漏检，新增渠道时需同步。
const WINDOWS_DEVTOOLS_PROCESS_NAMES = [
  'wechatdevtools.exe',
  'wechatwebdevtools.exe',
  '微信开发者工具.exe',
] as const

function windowsDevtoolsProcessFilter() {
  return WINDOWS_DEVTOOLS_PROCESS_NAMES.map(name => `Name='${name}'`).join(' OR ')
}

function ownershipError(message: string) {
  return Object.assign(new Error(message), { code: 'WECHAT_DEVTOOLS_HOST_IDENTITY_MISMATCH' })
}

function portNotListeningError() {
  return Object.assign(new Error('No verified WeChat DevTools listener owns the selected port.'), { code: 'WECHAT_DEVTOOLS_PORT_NOT_LISTENING' })
}

function normalize(value: string, platform: NodeJS.Platform) {
  const normalized = platform === 'win32' ? value.replaceAll('\\', '/').toLowerCase() : value
  return normalized.replace(/\/$/, '')
}

/** 复用宿主归属检查的安装根规则，不能把 app.asar 当作可执行文件目录。 */
export function resolveWechatDevtoolsInstallationRoot(target: ResolvedWechatDevtoolsTarget, platform: NodeJS.Platform) {
  const appPath = normalize(target.appPath, platform)
  return platform === 'darwin'
    ? appPath.split('/Contents/')[0]
    : appPath.replace(/\/(?:resources\/)?(?:app\.asar|app|package\.nw)$/, '')
}

/** 宿主归属的单一判断规则；e2e 快照与产品断言共用，不能在调用方各写一份。 */
export function isWechatDevtoolsTargetExecutable(target: ResolvedWechatDevtoolsTarget, executable: string, platform: NodeJS.Platform = process.platform) {
  const root = resolveWechatDevtoolsInstallationRoot(target, platform)
  const selected = normalize(executable.trim(), platform)
  return Boolean(root) && selected.startsWith(`${root}/`)
}

function assertExecutable(target: ResolvedWechatDevtoolsTarget, executable: string, platform: NodeJS.Platform) {
  if (!isWechatDevtoolsTargetExecutable(target, executable, platform)) {
    throw ownershipError('The running WeChat DevTools host belongs to a different installation. Keep the selected installation running and retry; no host was stopped.')
  }
}

async function runInspection(file: string, args: string[], options: WechatDevtoolsHostInspectionOptions) {
  options.signal?.throwIfAborted()
  try {
    const timeout = resolveWechatInspectionTimeout(options.platform ?? process.platform, options.timeout)
    const result = await execa(file, args, { timeout, cancelSignal: options.signal, reject: false, windowsHide: true })
    options.signal?.throwIfAborted()
    return result
  }
  catch (cause) {
    options.signal?.throwIfAborted()
    throw Object.assign(ownershipError('Unable to verify the running WeChat DevTools installation.'), { cause })
  }
}

async function readUnixExecutable(pid: number, options: WechatDevtoolsHostInspectionOptions) {
  if ((options.platform ?? process.platform) === 'linux') {
    options.signal?.throwIfAborted()
    try {
      const executable = await fs.readlink(`/proc/${pid}/exe`)
      options.signal?.throwIfAborted()
      return executable
    }
    catch (cause) {
      options.signal?.throwIfAborted()
      if ((cause as NodeJS.ErrnoException).code === 'ENOENT') {
        return undefined
      }
      throw Object.assign(ownershipError('The running WeChat DevTools executable could not be verified through procfs.'), { cause })
    }
  }
  const result = await runInspection('ps', ['-p', String(pid), '-o', 'comm='], options)
  if (result.exitCode === 1 && !result.stdout.trim()) {
    return undefined
  }
  if (result.exitCode !== 0 || !result.stdout.trim()) {
    throw ownershipError('The running WeChat DevTools process identity could not be verified.')
  }
  return result.stdout.trim()
}

async function readWindowsProcesses(script: string, options: WechatDevtoolsHostInspectionOptions): Promise<WechatDevtoolsWindowsProcess[]> {
  const result = await runInspection('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', withPowerShellUtf8Output(script)], options)
  if (result.exitCode !== 0) {
    throw ownershipError('Windows could not verify the WeChat DevTools process identity.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(result.stdout.trim() || '[]')
  }
  catch (cause) {
    throw Object.assign(ownershipError('Windows returned unreadable DevTools process identities.'), { cause })
  }
  const values = Array.isArray(parsed) ? parsed : [parsed]
  return values.map((value: unknown) => {
    if (!value || typeof value !== 'object') {
      throw ownershipError('Windows returned an invalid DevTools process identity.')
    }
    const entry = value as { ProcessId?: unknown, ExecutablePath?: unknown, Started?: unknown }
    if (typeof entry.ProcessId !== 'number' || !Number.isInteger(entry.ProcessId) || entry.ProcessId <= 0
      || typeof entry.ExecutablePath !== 'string' || !entry.ExecutablePath
      || ('Started' in entry && typeof entry.Started !== 'string')) {
      throw ownershipError('Windows could not read a complete DevTools process identity.')
    }
    return {
      pid: entry.ProcessId,
      executable: entry.ExecutablePath,
      ...(typeof entry.Started === 'string' ? { started: entry.Started } : {}),
    }
  })
}

/** 枚举全部已安装渠道的宿主进程；本地化进程名与英文旧名共用同一清单。 */
export async function listWindowsWechatDevtoolsProcesses(options: WechatDevtoolsHostInspectionOptions = {}): Promise<WechatDevtoolsWindowsProcess[]> {
  return readWindowsProcesses(`$ErrorActionPreference='Stop'; @(Get-CimInstance Win32_Process -Filter "${windowsDevtoolsProcessFilter()}" | Select-Object ProcessId,ExecutablePath,${WINDOWS_PROCESS_STARTED_PROJECTION}) | ConvertTo-Json -Compress`, options)
}

/** 启动前验证共享宿主身份；无活跃宿主可以继续，其他安装不得被隐式接管。 */
export async function assertWechatDevtoolsHost(target: ResolvedWechatDevtoolsTarget, options: WechatDevtoolsHostInspectionOptions = {}) {
  options.signal?.throwIfAborted()
  const platform = options.platform ?? process.platform
  if (platform === 'win32') {
    const entries = await listWindowsWechatDevtoolsProcesses(options)
    for (const entry of entries) {
      assertExecutable(target, entry.executable, platform)
    }
    return
  }
  for (const directory of new Set([path.dirname(target.profileDir), target.profileDir])) {
    let link: string
    try {
      link = await fs.readlink(path.join(directory, 'SingletonLock'))
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        continue
      }
      throw ownershipError('The shared DevTools host lock could not be verified.')
    }
    const match = /-(\d+)$/.exec(link)
    if (!match) {
      throw ownershipError('The shared DevTools host lock has an unknown owner.')
    }
    const executable = await readUnixExecutable(Number(match[1]), options)
    if (executable) {
      assertExecutable(target, executable, platform)
    }
  }
}

/** HTTP 与 WebSocket 的显式端口均需由所选安装持有，端口号本身不是宿主身份。 */
export async function assertWechatDevtoolsPort(target: ResolvedWechatDevtoolsTarget, port: number, options: WechatDevtoolsHostInspectionOptions = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid WeChat DevTools port.')
  }
  options.signal?.throwIfAborted()
  const platform = options.platform ?? process.platform
  if (platform === 'win32') {
    const entries = await readWindowsProcesses(`$ErrorActionPreference='Stop'; @(Get-NetTCPConnection -LocalPort ${port} -State Listen | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Get-CimInstance Win32_Process -Filter "ProcessId=$_" } | Select-Object ProcessId,ExecutablePath) | ConvertTo-Json -Compress`, options)
    if (!entries.length) {
      throw portNotListeningError()
    }
    for (const entry of entries) {
      assertExecutable(target, entry.executable, platform)
    }
    return
  }
  const result = await runInspection('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp'], options)
  const pids = [...new Set(result.stdout.split(/\r?\n/).filter(line => /^p\d+$/.test(line)).map(line => Number(line.slice(1))))]
  if (result.exitCode === 1 && !result.stdout.trim() && !(result.stderr ?? '').trim()) {
    throw portNotListeningError()
  }
  if (result.exitCode !== 0 || !pids.length) {
    throw ownershipError('Unable to verify the running WeChat DevTools listener.')
  }
  for (const pid of pids) {
    const executable = await readUnixExecutable(pid, options)
    if (!executable) {
      throw ownershipError('The selected DevTools listener exited before its identity could be verified.')
    }
    assertExecutable(target, executable, platform)
  }
}
