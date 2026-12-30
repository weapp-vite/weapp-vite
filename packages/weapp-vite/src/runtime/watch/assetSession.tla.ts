/**
 * `createAssetSourceSession` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/watch/assetSession.ts`
 * - `packages/weapp-vite/src/runtime/watch/assets.ts`
 *
 * 模型边界（有限状态空间）：
 * - 单一受追踪资产路径 `diskPresent`（存在 / 不存在）及上次快照 `watchedPresent`
 * - 建模 `start()`、`cancel()`、`push()`（串行化 `pending` 队列）、`reconcile()`、`fail()` 与 `close()` 交错
 * - 验证 `ready` 前/关闭后不误派发 `onChange`、初始化前错误仅 reject `ready` 不误报 `onError`、
 *   以及关闭与 `ready` 的最终活性收敛。
 */

import { TLA } from 'tla'

type ReadyState = 'pending' | 'ready' | 'closed' | 'rejected'
type QueueState = 'idle' | 'initialScan' | 'reconciling'
type CloseState = 'idle' | 'closing' | 'settled'

let initialized = false
let cancelled = false
let closed = false
let closeState: CloseState = 'idle'

let readyState: ReadyState = 'pending'
let queueState: QueueState = 'idle'
let queuedReconcile = false

let diskPresent = false
let watchedPresent = false

let onChangeCount = 0
let onErrorDispatched = false
let lateErrorForwarded = false
let closingFailureRecorded = false
let closeReportedFailure = false

/** 磁盘上资产文件被创建或删除。 */
export function toggleDiskAsset() {
  diskPresent = !diskPresent
}

/** `start()` 同步标记 `initialized = true` 并将初始快照扫描排入 `pending` 队列。 */
export function callStart() {
  if (initialized || closed) {
    return
  }
  initialized = true
  queueState = 'initialScan'
}

/** `cancel()` 在尚未 `start()` 时提前以 `'closed'` 结束 `ready`。 */
export function callCancel() {
  if (initialized || cancelled) {
    return
  }
  cancelled = true
  if (readyState === 'pending') {
    readyState = 'closed'
  }
}

/** `push()` 仅在已初始化且未关闭时入队一次完整重扫（若当前空闲则直接开始，否则挂在串行队列后）。 */
export function callPush() {
  if (closed || !initialized) {
    return
  }
  if (queueState === 'idle') {
    queueState = 'reconciling'
  }
  else {
    queuedReconcile = true
  }
}

/**
 * 完成初始快照扫描：只建立 `watched` 基线，不派发 `onChange`；若期间已关闭则以 `'closed'` 结束 `ready`。
 */
export function finishInitialScan() {
  if (queueState !== 'initialScan') {
    return
  }
  if (closed) {
    if (readyState === 'pending') {
      readyState = 'closed'
    }
    queueState = 'idle'
    queuedReconcile = false
    return
  }
  watchedPresent = diskPresent
  if (readyState === 'pending') {
    readyState = 'ready'
  }
  if (queuedReconcile) {
    queuedReconcile = false
    queueState = 'reconciling'
  }
  else {
    queueState = 'idle'
  }
}

/**
 * 完成一轮 `reconcile` 重扫并计算与上次快照的差值，发布 `onChange`。
 */
export function finishReconcile() {
  if (queueState !== 'reconciling') {
    return
  }
  if (closed) {
    queueState = 'idle'
    queuedReconcile = false
    return
  }
  const hasDiff = watchedPresent !== diskPresent
  watchedPresent = diskPresent
  if (hasDiff && onChangeCount < 3) {
    onChangeCount += 1
  }
  if (queuedReconcile) {
    queuedReconcile = false
    queueState = 'reconciling'
  }
  else {
    queueState = 'idle'
  }
}

/**
 * 模拟 `fail(error)`：
 * - 关闭排空期（`closeState === 'closing'`）写入 `closingFailures` 由 `close()` 上报；
 * - `close()` 已收敛后（`closeState === 'settled'`）直接转发 `onError`，避免静默吞错；
 * - 未初始化前 reject `ready`（不触发 `onError`）；
 * - 初始化后且未关闭时转发 `onError`。
 */
export function callFail() {
  if (closed) {
    if (closeState === 'settled') {
      if (lateErrorForwarded) {
        return
      }
      lateErrorForwarded = true
      return
    }
    if (closingFailureRecorded) {
      return
    }
    closingFailureRecorded = true
    return
  }
  if (!initialized) {
    if (readyState === 'pending') {
      readyState = 'rejected'
    }
    return
  }
  onErrorDispatched = true
}

/** 调用 `close()`：立即标记关闭并以 `'closed'` 结束未决 `ready`，然后等待 `pending` 队列收敛。 */
export function callClose() {
  if (closeState !== 'idle') {
    return
  }
  closed = true
  if (readyState === 'pending') {
    readyState = 'closed'
  }
  closeState = 'closing'
}

/**
 * 在途扫描全部结束后清空 `watched` 快照并收敛关闭（若存在关闭期错误则一并上报）。
 */
export function finishClose() {
  if (closeState !== 'closing' || queueState !== 'idle' || queuedReconcile) {
    return
  }
  watchedPresent = false
  closeReportedFailure = closingFailureRecorded
  closeState = 'settled'
}

/**
 * 步进属性：`ready` 尚未就绪或已进入 `closed` 时，绝不派发 `onChange`。
 */
function noOnChangeBeforeReadyOrAfterClose(before: {
  closed: boolean
  readyState: ReadyState
  onChangeCount: number
}) {
  if (before.closed || before.readyState === 'pending') {
    return onChangeCount === before.onChangeCount
  }
  return true
}

/** 不变量：尚未初始化前不得绕过 `ready.reject` 直接调用 `onError`。 */
export function noOnErrorBeforeInit() {
  return !onErrorDispatched || initialized
}

/** 不变量：关闭收敛后队列为空、快照已清空、`ready` 不再悬空，且关闭期错误被完整上报。 */
export function settledCloseIsCleanAndReportsFailures() {
  if (closeState !== 'settled') {
    return true
  }
  return (
    queueState === 'idle'
    && !queuedReconcile
    && !watchedPresent
    && readyState !== 'pending'
    && (!closingFailureRecorded || closeReportedFailure)
  )
}

function _isReadySettled() {
  return readyState !== 'pending'
}

/**
 * 活性属性：一旦调用 `start()`、`cancel()` 或 `close()`，`ready` 最终必不再处于 `pending`。
 */
function readyEventuallySettles() {
  return initialized || cancelled || closed
}

function _isCloseSettled() {
  return closeState === 'settled'
}

/**
 * 活性属性：一旦调用 `close()`，最终必收敛到 `settled`。
 */
function closeEventuallySettles() {
  return closeState === 'closing'
}

TLA.fair(finishInitialScan)
TLA.fair(finishReconcile)
TLA.fair(finishClose)
TLA.always(before => noOnChangeBeforeReadyOrAfterClose(before))
TLA.leadsTo(readyEventuallySettles, _isReadySettled)
TLA.leadsTo(closeEventuallySettles, _isCloseSettled)
