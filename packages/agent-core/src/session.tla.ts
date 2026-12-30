/**
 * `Session` 追加写会话与文件锁所有权的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/agent-core/src/session.ts`
 * - `packages/agent-core/src/session/lock.ts`
 *
 * 模型边界（有限状态空间）：
 * - 单会话实例的 `opening` / `ready` / `lock` / `closing` 状态机
 * - 串行 `writes` 链（最多 2 个排队写入）与失败毒化（`writesPoisoned`）
 * - 外部进程可能窃取/删除磁盘锁文件（`lockOwnedOnDisk = false`），触发 `lock.assertOwned()` 拒写
 * - 验证：`ready` 必持锁、无锁所有权绝不提交写入、毒化链绝不提交后续写入、
 *   以及 `open()` / `close()` 最终必收敛且不泄漏锁。
 */

import { TLA } from 'tla'

let opening = false
let ready = false
let hasLock = false
let closing = false
let closingLockHeld = false
let lockOwnedOnDisk = false

let writesPending = 0
let writesPoisoned = false
let sequence = 0

/** 对应 `session.open()` 入口守卫。 */
export function startOpen() {
  if (opening || hasLock || closing || closingLockHeld) {
    return
  }
  opening = true
}

/** 对应 `open()` 内 `acquireSessionLock()` 成功获取文件锁。 */
export function openAcquireLock() {
  if (!opening || hasLock) {
    return
  }
  hasLock = true
  lockOwnedOnDisk = true
}

/**
 * 对应 `open()` 完成初始化并置 `ready = true`。
 */
export function openSucceed() {
  if (!opening || !hasLock) {
    return
  }
  writesPending = 0
  writesPoisoned = false
  ready = true
  opening = false
}

/**
 * 对应 `open()` 失败（拿锁前或拿锁后失败）：若已持锁则在 `catch` 释放并在 `finally` 清除 `opening`。
 */
export function openFail() {
  if (!opening) {
    return
  }
  if (hasLock) {
    hasLock = false
    lockOwnedOnDisk = false
  }
  ready = false
  opening = false
}

/** 对应 `session.append()`：仅在 `ready && hasLock` 时排队写入（状态空间上界 2）。 */
export function appendEvent() {
  if (!ready || !hasLock || writesPending >= 2 || sequence >= 3) {
    return
  }
  writesPending += 1
}

/** 模拟外部进程抢占或删除锁文件，导致 `lock.assertOwned()` 失效。 */
export function loseExternalLockOwnership() {
  if (!lockOwnedOnDisk) {
    return
  }
  lockOwnedOnDisk = false
}

/**
 * 对应 `writes` 链队头写入成功：`!writesPoisoned && lockOwnedOnDisk` 时推进 `sequence`。
 */
export function completeWriteSuccess() {
  if (writesPending === 0 || writesPoisoned || !lockOwnedOnDisk) {
    return
  }
  writesPending -= 1
  sequence += 1
}

/**
 * 对应 `writes` 链队头写入失败（链已毒化、锁所有权丢失或磁盘写入失败）：毒化链并拒绝该次写入。
 */
export function completeWriteFail() {
  if (writesPending === 0) {
    return
  }
  writesPending -= 1
  writesPoisoned = true
}

/** 对应 `session.close()`：立即置 `ready = false`、转移锁引用并进入 `closing` 等待 `writes` 排空。 */
export function startClose() {
  if (closing || opening || !hasLock) {
    return
  }
  ready = false
  hasLock = false
  closingLockHeld = true
  closing = true
}

/**
 * 对应 `close()` 等待 `this.writes` 全部落定后在 `finally` 释放锁并清除 `closing`。
 */
export function finishClose() {
  if (!closing || writesPending > 0) {
    return
  }
  closingLockHeld = false
  lockOwnedOnDisk = false
  closing = false
}

/** 不变量：`ready` 状态必须同时持锁，且既不处于 `opening` 也不处于 `closing`。 */
export function readyRequiresLockAndStableLifecycle() {
  if (ready) {
    return hasLock && !opening && !closing && !closingLockHeld
  }
  return true
}

/** 不变量：`hasLock` 与 `closingLockHeld` 互斥，同一时刻锁所有权不会重复持有。 */
export function lockOwnershipSingleHolder() {
  return !(hasLock && closingLockHeld)
}

/** 不变量：只要不在打开、已打开或关闭排空阶段，就不应残留锁引用或磁盘锁。 */
export function noLeakedLockWhenIdle() {
  if (!opening && !ready && !hasLock && !closing) {
    return !closingLockHeld && !lockOwnedOnDisk
  }
  return true
}

/**
 * 步进属性：无磁盘锁所有权时，绝不会推进 `sequence` 提交任何写入。
 */
function noWriteCommittedWithoutLockOwnership(before: {
  lockOwnedOnDisk: boolean
  sequence: number
}) {
  if (!before.lockOwnedOnDisk) {
    return sequence === before.sequence
  }
  return true
}

/**
 * 步进属性：`writes` 链一旦毒化（且未重新打开），绝不会再提交后续写入。
 */
function poisonedChainNeverCommitsWrite(before: {
  writesPoisoned: boolean
  opening: boolean
  sequence: number
}) {
  if (before.writesPoisoned && !before.opening) {
    return sequence === before.sequence
  }
  return true
}

function _isNotOpening() {
  return !opening
}

/**
 * 活性属性：`open()` 最终必收敛（成功或失败释放锁）。
 */
function openingEventuallySettles() {
  return opening
}

function _isClosedAndLockReleased() {
  return !closing && !closingLockHeld && !lockOwnedOnDisk
}

/**
 * 活性属性：`close()` 最终必排空 `writes` 并释放锁。
 */
function closingEventuallyDrainsAndReleasesLock() {
  return closing
}

TLA.fair(openSucceed)
TLA.fair(openFail)
TLA.fair(completeWriteSuccess)
TLA.fair(completeWriteFail)
TLA.fair(finishClose)
TLA.always(before => noWriteCommittedWithoutLockOwnership(before))
TLA.always(before => poisonedChainNeverCommitsWrite(before))
TLA.leadsTo(openingEventuallySettles, _isNotOpening)
TLA.leadsTo(closingEventuallyDrainsAndReleasesLock, _isClosedAndLockReleased)
