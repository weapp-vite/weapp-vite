import type { ManagedWechatHostIdentity } from '../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/types'
import type { ResolvedWechatDevtoolsTarget } from '../../packages/weapp-ide-cli/src/devtoolsTarget'
import type { DevtoolsHostSnapshot } from './devtoolsHostLifecycle'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { machineStateDirectory } from '../../packages/devtools-runtime/src/lease/machineContext'
import { sameManagedProcess } from '../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/host'

const HOST_RECEIPT_PROTOCOL = 'weapp-vite-devtools-host-receipt-v1'

interface DevtoolsHostReceipt {
  protocol: typeof HOST_RECEIPT_PROTOCOL
  recordedAt: string
  target: Pick<ResolvedWechatDevtoolsTarget, 'cliPath' | 'appPath' | 'installationId' | 'profileDir' | 'version' | 'channel'>
  identities: ManagedWechatHostIdentity[]
}

function receiptPath(target: ResolvedWechatDevtoolsTarget) {
  const stateDirectory = machineStateDirectory({})
  const installationKey = createHash('sha256').update(target.installationId).digest('hex')
  return path.join(stateDirectory, 'devtools-host-receipts', `${installationKey}.json`)
}

function sameTarget(receipt: DevtoolsHostReceipt['target'], target: ResolvedWechatDevtoolsTarget) {
  return receipt.cliPath === target.cliPath
    && receipt.appPath === target.appPath
    && receipt.installationId === target.installationId
    && receipt.profileDir === target.profileDir
    && receipt.version === target.version
    && receipt.channel === target.channel
}

function sameIdentities(receipt: readonly ManagedWechatHostIdentity[], current: readonly ManagedWechatHostIdentity[]) {
  if (receipt.length !== current.length) {
    return false
  }
  const unmatched = [...current]
  for (const identity of receipt) {
    const index = unmatched.findIndex(candidate => sameManagedProcess(identity, candidate))
    if (index === -1) {
      return false
    }
    unmatched.splice(index, 1)
  }
  return true
}

async function readDevtoolsHostReceipt(target: ResolvedWechatDevtoolsTarget) {
  let parsed: unknown
  try {
    parsed = JSON.parse(await fs.readFile(receiptPath(target), 'utf8'))
  }
  catch {
    return undefined
  }
  if (!parsed || typeof parsed !== 'object') {
    return undefined
  }
  const value = parsed as Partial<DevtoolsHostReceipt>
  const receiptTarget = value.target as Partial<DevtoolsHostReceipt['target']> | undefined
  if (value.protocol !== HOST_RECEIPT_PROTOCOL || typeof value.recordedAt !== 'string'
    || !receiptTarget || typeof receiptTarget !== 'object'
    || !['cliPath', 'appPath', 'installationId', 'profileDir', 'version', 'channel'].every(key => typeof receiptTarget[key as keyof typeof receiptTarget] === 'string')
    || !Array.isArray(value.identities)
    || !value.identities.every(identity => identity && typeof identity === 'object'
      && typeof identity.pid === 'number' && Number.isSafeInteger(identity.pid) && identity.pid > 0
      && typeof identity.executable === 'string' && identity.executable.length > 0
      && typeof identity.started === 'string' && identity.started.length > 0)) {
    return undefined
  }
  return value as DevtoolsHostReceipt
}

export async function removeDevtoolsHostReceipt(target: ResolvedWechatDevtoolsTarget, identities?: readonly ManagedWechatHostIdentity[]) {
  const file = receiptPath(target)
  const receipt = await readDevtoolsHostReceipt(target)
  if (!receipt || !sameTarget(receipt.target, target) || (identities && !sameIdentities(receipt.identities, identities))) {
    return
  }
  await fs.rm(file, { force: true })
}

/** 在项目预检已确认宿主后持久化精确身份，供被中断的下一次受管 suite 恢复。 */
export async function recordDevtoolsHostReceipt(target: ResolvedWechatDevtoolsTarget, snapshot: DevtoolsHostSnapshot) {
  if (snapshot.state !== 'selected' || snapshot.identities.length === 0) {
    throw new Error('Cannot record a DevTools host receipt without a selected host identity.')
  }
  const file = receiptPath(target)
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  const receipt: DevtoolsHostReceipt = {
    protocol: HOST_RECEIPT_PROTOCOL,
    recordedAt: new Date().toISOString(),
    target: {
      cliPath: target.cliPath,
      appPath: target.appPath,
      installationId: target.installationId,
      profileDir: target.profileDir,
      version: target.version,
      channel: target.channel,
    },
    identities: snapshot.identities,
  }
  try {
    await fs.writeFile(temporary, `${JSON.stringify(receipt)}\n`, { mode: 0o600 })
    await fs.rename(temporary, file)
  }
  catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

export async function matchesDevtoolsHostReceipt(target: ResolvedWechatDevtoolsTarget, snapshot: DevtoolsHostSnapshot) {
  const receipt = await readDevtoolsHostReceipt(target)
  return Boolean(receipt && sameTarget(receipt.target, target) && sameIdentities(receipt.identities, snapshot.identities))
}
