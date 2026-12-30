/**
 * `acquireDirectoryLease` / `mutateLease` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/devtools-runtime/src/lease/directory.ts`
 *
 * 模型边界（有限状态空间）：
 * - 2 个竞争进程（`p1`、`p2`），各自可存活或崩溃退出（`p1Alive`、`p2Alive`）
 * - 1 个子进程借用者（`borrowerAlive`）与 1 个未完成 scope 标记（`incompleteScope`）
 * - 1 个目录锁（`leaseDirExists` + `ownerOnDisk`）与 1 个短临界区 `.recovery` 守卫（`guardHolder`）
 * - 验证跨进程互斥、存活持有者绝不被抢占、活跃借用者或未完成 scope 阻止回收与释放、
 *   以及进程绝不会误删他人令牌对应的租约目录。
 */

import { TLA } from 'tla'

type ProcId = 'p1' | 'p2'
type Holder = 'none' | 'p1' | 'p2'
type ProcState = 'idle' | 'acquiringGuard' | 'holding' | 'releasingGuard' | 'crashed'

let p1State: ProcState = 'idle'
let p2State: ProcState = 'idle'

let leaseDirExists = false
let ownerOnDisk: Holder = 'none'
let guardHolder: Holder = 'none'

let borrowerAlive = false
let incompleteScope = false

function getProcState(p: ProcId): ProcState {
  return p === 'p1' ? p1State : p2State
}

function setProcState(p: ProcId, next: ProcState) {
  if (p === 'p1') {
    p1State = next
  }
  else {
    p2State = next
  }
}

function isHolderAlive(holder: Holder) {
  if (holder === 'p1') {
    return p1State !== 'crashed'
  }
  if (holder === 'p2') {
    return p2State !== 'crashed'
  }
  return false
}

/** 快路径：`mkdir(directory)` 原子成功并写入 `owner.json`，无需进入 `.recovery` 临界区。 */
export function acquireDirect(p: ProcId) {
  if (getProcState(p) !== 'idle' || leaseDirExists) {
    return
  }
  leaseDirExists = true
  ownerOnDisk = p
  setProcState(p, 'holding')
}

/** 遇到 `EEXIST` 后尝试抢占 `.recovery` 短临界区以检查过期回收。 */
export function enterRecoveryGuardForAcquire(p: ProcId) {
  if (getProcState(p) !== 'idle' || !leaseDirExists || guardHolder !== 'none') {
    return
  }
  guardHolder = p
  setProcState(p, 'acquiringGuard')
}

/**
 * 在 `.recovery` 临界区内验证旧持有者已退出、无活跃借用者且无未完成 scope 后执行回收接管，
 * 并在 `finally` 释放 `.recovery` 守卫。
 */
export function finishAcquireInGuard(p: ProcId) {
  if (getProcState(p) !== 'acquiringGuard' || guardHolder !== p) {
    return
  }
  guardHolder = 'none'
  if (leaseDirExists) {
    const previousAlive = ownerOnDisk === 'none' || isHolderAlive(ownerOnDisk)
    if (previousAlive || borrowerAlive || incompleteScope) {
      setProcState(p, 'idle')
      return
    }
    leaseDirExists = false
    ownerOnDisk = 'none'
  }
  leaseDirExists = true
  ownerOnDisk = p
  setProcState(p, 'holding')
}

/** 持有租约期间挂载一个活跃的子进程借用者。 */
export function attachBorrower() {
  if (!leaseDirExists || borrowerAlive) {
    return
  }
  if (p1State !== 'holding' && p2State !== 'holding') {
    return
  }
  borrowerAlive = true
}

/** 活跃子进程借用者退出。 */
export function finishBorrower() {
  if (!borrowerAlive) {
    return
  }
  borrowerAlive = false
}

/** 持有租约期间开启一个未完成的 machine scope。 */
export function openIncompleteScope() {
  if (!leaseDirExists || incompleteScope) {
    return
  }
  if (p1State !== 'holding' && p2State !== 'holding') {
    return
  }
  incompleteScope = true
}

/** 未完成的 machine scope 正常终结。 */
export function completeIncompleteScope() {
  if (!incompleteScope) {
    return
  }
  incompleteScope = false
}

/** 持有进程发起 `lease.release()`，先获取 `.recovery` 短临界区。 */
export function enterGuardForRelease(p: ProcId) {
  if (getProcState(p) !== 'holding' || guardHolder !== 'none') {
    return
  }
  guardHolder = p
  setProcState(p, 'releasingGuard')
}

/**
 * 在 `.recovery` 临界区内校验令牌匹配、无活跃借用者且无未完成 scope 后删除租约目录，
 * 并在 `finally` 释放 `.recovery` 守卫。
 */
export function finishReleaseInGuard(p: ProcId) {
  if (getProcState(p) !== 'releasingGuard' || guardHolder !== p) {
    return
  }
  guardHolder = 'none'
  if (!leaseDirExists || ownerOnDisk !== p) {
    setProcState(p, 'holding')
    return
  }
  if (borrowerAlive || incompleteScope) {
    setProcState(p, 'holding')
    return
  }
  leaseDirExists = false
  ownerOnDisk = 'none'
  setProcState(p, 'idle')
}

/** 模拟持有进程崩溃退出（租约目录与 `owner.json` 残留在磁盘上，等待合法回收）。 */
export function crashHolder(p: ProcId) {
  if (getProcState(p) !== 'holding') {
    return
  }
  setProcState(p, 'crashed')
}

/** 不变量：任何时刻至多只有一个进程处于持有（或释放中）状态（严格互斥）。 */
export function mutualExclusion() {
  const p1Owns = p1State === 'holding' || p1State === 'releasingGuard'
  const p2Owns = p2State === 'holding' || p2State === 'releasingGuard'
  return !(p1Owns && p2Owns)
}

/** 不变量：只要有进程持有租约，磁盘目录必存在且 `owner.json` 必须指向该进程。 */
export function holderMatchesDiskOwner() {
  if (p1State === 'holding' || p1State === 'releasingGuard') {
    return leaseDirExists && ownerOnDisk === 'p1'
  }
  if (p2State === 'holding' || p2State === 'releasingGuard') {
    return leaseDirExists && ownerOnDisk === 'p2'
  }
  return true
}

/**
 * 步进属性：存活持有者在处于 `holding` 状态期间（尚未自行进入 `releasingGuard` 释放）绝不会被抢占或删除目录。
 */
function liveHolderNeverEvictedOrOverwritten(before: {
  p1State: ProcState
  p2State: ProcState
  ownerOnDisk: Holder
}) {
  if (before.ownerOnDisk === 'p1' && before.p1State === 'holding') {
    return leaseDirExists && ownerOnDisk === 'p1'
  }
  if (before.ownerOnDisk === 'p2' && before.p2State === 'holding') {
    return leaseDirExists && ownerOnDisk === 'p2'
  }
  return true
}

/** 不变量：存在活跃借用者或未完成 scope 时，租约目录绝不会被删除。 */
export function borrowerOrScopeKeepsLeaseDirectoryAlive() {
  if (borrowerAlive || incompleteScope) {
    return leaseDirExists
  }
  return true
}

function _isGuardFree() {
  return guardHolder === 'none'
}

/**
 * 活性属性：一旦进入 `.recovery` 短临界区，在公平调度下最终必释放守卫。
 */
function recoveryGuardEventuallyReleases() {
  return guardHolder !== 'none'
}

TLA.fair(finishAcquireInGuard)
TLA.fair(finishReleaseInGuard)
TLA.always(before => liveHolderNeverEvictedOrOverwritten(before))
TLA.leadsTo(recoveryGuardEventuallyReleases, _isGuardFree)
