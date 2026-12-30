/**
 * `HmrDeliveryCoordinator` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/hmr/src/deliveryCoordinator.ts`
 *
 * 模型边界（有限状态空间）：
 * - 队列上限 `maxPending = 2`（队首任务 + 最多 1 个排队任务），代次 `generation`（0..2）
 * - 覆盖 `enqueue()`、`reset()`、`retry()`、`drain()`（`prepare` -> `commit` -> `publish` -> `dispose`）、
 *   `dispose` 失败写入 `disposalFailures` 并阻断后续入队与排空、以及 `close()` 等待全部在途任务与清理收敛。
 */

import { TLA } from 'tla'

type DrainPhase = 'idle' | 'preparing' | 'committing' | 'publishing'
type CloseState = 'idle' | 'closing' | 'settled'

let generation = 0
let closed = false
let closeState: CloseState = 'idle'

let pendingCount = 0
let totalEnqueued = 0
let headGeneration = 0
let headCommitted = false
let headCommitCalls = 0
let totalCommits = 0
let totalPublishes = 0
let drainPhase: DrainPhase = 'idle'

let failed = false
let disposalsPending = 0
let disposalFailed = false
let closeReportedDisposalFailure = false

/** 入队一条 HMR 交付任务：关闭、存在释放失败或失败态触发重同步时不再入队（有限界最多 3 条）。 */
export function enqueueTask() {
  if (closed || disposalFailed || failed || pendingCount >= 2 || totalEnqueued >= 3) {
    return
  }
  totalEnqueued += 1
  if (pendingCount === 0) {
    headGeneration = generation
    headCommitted = false
    headCommitCalls = 0
  }
  pendingCount += 1
  if (drainPhase === 'idle') {
    drainPhase = 'preparing'
  }
}

/** `reset()` 递增代次、清空队列并异步释放挂起任务的准备产物。 */
export function callReset() {
  if (closed || generation >= 2) {
    return
  }
  generation += 1
  if (pendingCount > 0) {
    disposalsPending += 1
    pendingCount = 0
    headCommitted = false
    headCommitCalls = 0
  }
  failed = false
}

/** `retry()` 清除普通交付失败并在队列非空时重新进入 `drain()`。 */
export function callRetry() {
  if (closed || disposalFailed || !failed) {
    return
  }
  failed = false
  if (pendingCount > 0 && drainPhase === 'idle') {
    drainPhase = 'preparing'
  }
}

/**
 * `drain()` 完成 `prepare(item)`：若代次已过期或已关闭/释放失败则退出；否则进入 `commit()`（或已提交则直达 `publish()`）。
 */
export function finishPrepare(ok: boolean) {
  if (drainPhase !== 'preparing') {
    return
  }
  if (closed || disposalFailed || pendingCount === 0 || headGeneration !== generation) {
    drainPhase = 'idle'
    return
  }
  if (!ok) {
    failed = true
    drainPhase = 'idle'
    return
  }
  drainPhase = headCommitted ? 'publishing' : 'committing'
}

/**
 * `drain()` 完成 `prepared.commit()`：单条任务至多提交一次。
 */
export function finishCommit(ok: boolean) {
  if (drainPhase !== 'committing') {
    return
  }
  if (closed || disposalFailed || pendingCount === 0 || headGeneration !== generation) {
    drainPhase = 'idle'
    return
  }
  if (!ok) {
    failed = true
    drainPhase = 'idle'
    return
  }
  headCommitted = true
  headCommitCalls += 1
  totalCommits += 1
  drainPhase = 'publishing'
}

/**
 * `drain()` 完成 `prepared.publish()`：成功后出队并进入 `dispose`，若队列仍有下一条则继续排空。
 */
export function finishPublish(ok: boolean) {
  if (drainPhase !== 'publishing') {
    return
  }
  if (closed || disposalFailed || pendingCount === 0 || headGeneration !== generation) {
    drainPhase = 'idle'
    return
  }
  if (!ok) {
    failed = true
    drainPhase = 'idle'
    return
  }
  pendingCount -= 1
  totalPublishes += 1
  headCommitted = false
  headCommitCalls = 0
  headGeneration = generation
  disposalsPending += 1
  if (pendingCount > 0 && !closed && !disposalFailed) {
    drainPhase = 'preparing'
  }
  else {
    drainPhase = 'idle'
  }
}

/**
 * 完成一项异步 `dispose` 清理（可能抛出释放异常并记录到 `disposalFailures`）。
 */
export function finishOneDisposal(ok: boolean) {
  if (disposalsPending === 0) {
    return
  }
  disposalsPending -= 1
  if (!ok) {
    disposalFailed = true
  }
}

/** 调用 `close()`：标记关闭、执行 `reset()` 并等待在途 `drain` 与全部 `disposals` 收敛。 */
export function callClose() {
  if (closeState !== 'idle') {
    return
  }
  closed = true
  if (pendingCount > 0) {
    disposalsPending += 1
    pendingCount = 0
    headCommitted = false
    headCommitCalls = 0
  }
  failed = false
  closeState = 'closing'
}

/**
 * 在途 `drain` 与全部 `disposals` 完成后收敛 `close()`，并按需抛出释放错误。
 */
export function finishClose() {
  if (closeState !== 'closing' || drainPhase !== 'idle' || disposalsPending > 0) {
    return
  }
  closeReportedDisposalFailure = disposalFailed
  closeState = 'settled'
}

/** 不变量：单条任务即使 `publish()` 失败后重试，`commit()` 也至多执行一次。 */
export function commitAtMostOncePerItem() {
  return headCommitCalls <= 1
}

/**
 * 步进属性：队首任务代次已过期（`headGeneration !== generation`）时，绝不推进 `commit` 或 `publish`。
 */
function staleGenerationNeverCommitsOrPublishes(before: {
  headGeneration: number
  generation: number
  totalCommits: number
  totalPublishes: number
}) {
  if (before.headGeneration !== before.generation) {
    return totalCommits === before.totalCommits && totalPublishes === before.totalPublishes
  }
  return true
}

/** 不变量：关闭收敛后不存在在途 `drain`、残留队列项或未完成清理，且释放失败必被上报。 */
export function settledCloseDrainsEverythingAndReportsDisposalFailures() {
  if (closeState !== 'settled') {
    return true
  }
  return (
    drainPhase === 'idle'
    && pendingCount === 0
    && disposalsPending === 0
    && (!disposalFailed || closeReportedDisposalFailure)
  )
}

/**
 * 步进属性：进入 `closed` 或记录 `disposalFailed` 后，队列长度绝不再增加。
 */
function closedOrDisposalFailedNeverEnqueues(before: {
  closed: boolean
  disposalFailed: boolean
  pendingCount: number
}) {
  if (before.closed || before.disposalFailed) {
    return pendingCount <= before.pendingCount
  }
  return true
}

function _isCloseSettled() {
  return closeState === 'settled'
}

/**
 * 活性属性：一旦调用 `close()`，在公平调度下最终必收敛到 `settled`。
 */
function closeEventuallySettles() {
  return closeState === 'closing'
}

TLA.fair(finishPrepare)
TLA.fair(finishCommit)
TLA.fair(finishPublish)
TLA.fair(finishOneDisposal)
TLA.fair(finishClose)
TLA.always(before => staleGenerationNeverCommitsOrPublishes(before))
TLA.always(before => closedOrDisposalFailedNeverEnqueues(before))
TLA.leadsTo(closeEventuallySettles, _isCloseSettled)
