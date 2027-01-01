/**
 * `StatefulHmrSnapshotScheduler` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/statefulHmr/snapshotScheduler.ts`
 *
 * 模型边界（有限状态空间）：
 * - 最多 3 次请求（`revision` 0..3），每次请求模式为 `'refresh' | 'full'`
 * - 覆盖去抖定时器、执行中批次被新请求 supersede、执行失败回滚保留批次但不忙循环、
 *   `'full'` 模式不被 `'refresh'` 降级、以及 `close({ cause })` 排除同源原因并保留异源错误。
 */

import { TLA } from 'tla'

type SnapshotMode = 'none' | 'refresh' | 'full'
type CloseState = 'idle' | 'closing' | 'settled'
type ExecutionOutcome = 'ok' | 'sameCauseError' | 'otherError'

let closed = false
let closeState: CloseState = 'idle'
let hasCloseCause = false

let timerActive = false
let pendingMode: SnapshotMode = 'none'
let runningMode: SnapshotMode = 'none'
let runningRevision = 0
let revision = 0

let unfulfilledFullRequested = false
let failed = false
let nonCauseErrorDuringClose = false
let closeReportedFailure = false

function mergeMode(current: SnapshotMode, next: SnapshotMode): SnapshotMode {
  if (current === 'full' || next === 'full') {
    return 'full'
  }
  if (current === 'refresh' || next === 'refresh') {
    return 'refresh'
  }
  return 'none'
}

/** 提交一次 HMR 快照请求（`'refresh'` 或 `'full'`）；在有限界内合并模式并推进版本号。 */
export function requestSnapshot(mode: 'refresh' | 'full') {
  if (closed || revision >= 3) {
    return
  }
  pendingMode = mergeMode(pendingMode, mode)
  if (mode === 'full') {
    unfulfilledFullRequested = true
  }
  failed = false
  revision += 1
  if (runningMode === 'none') {
    timerActive = true
  }
}

/** 交付接管精确匹配的待执行刷新。匹配包含单文件、输入身份与请求代次。 */
export function handoffRefresh(matches: boolean) {
  if (matches && timerActive && !closed && pendingMode === 'refresh') {
    timerActive = false
    pendingMode = 'none'
  }
}

/**
 * 去抖定时器到期，启动挂起批次执行。
 */
export function fireDebounceTimer() {
  if (!timerActive || closed || runningMode !== 'none' || pendingMode === 'none') {
    return
  }
  timerActive = false
  runningMode = pendingMode
  runningRevision = revision
  pendingMode = 'none'
}

/**
 * 正在执行的快照批次结束（成功、抛出与 `closeCause` 相同的错误，或抛出其他错误）。
 */
export function finishRunningBatch(outcome: ExecutionOutcome) {
  if (runningMode === 'none') {
    return
  }
  if (outcome === 'sameCauseError' && !hasCloseCause) {
    return
  }
  const batchMode = runningMode
  const isFailed = outcome !== 'ok'
  const superseded = closed || revision !== runningRevision

  if (isFailed) {
    failed = true
    if (closed && outcome === 'otherError') {
      nonCauseErrorDuringClose = true
    }
  }
  else if (!superseded && batchMode === 'full') {
    unfulfilledFullRequested = false
  }

  if (!closed && (isFailed || superseded)) {
    pendingMode = mergeMode(pendingMode, batchMode)
  }

  runningMode = 'none'

  // 普通未过期失败保持暂停等待新请求，避免永久错误忙循环；过期或有后续待执行批次则重新调度。
  if (!closed && pendingMode !== 'none' && (!isFailed || superseded)) {
    failed = false
    timerActive = true
  }
}

/** 调用 `close()` 或 `close({ cause })` 取消定时器、清空待执行批次并等待在途批次结束。 */
export function callClose(withCause: boolean) {
  if (closeState !== 'idle') {
    return
  }
  if (withCause) {
    hasCloseCause = true
  }
  closed = true
  timerActive = false
  pendingMode = 'none'
  unfulfilledFullRequested = false
  closeState = 'closing'
}

/**
 * 在途批次结束后，完成 `close()` 并按需抛出非同源关闭期错误。
 */
export function finishClose() {
  if (closeState !== 'closing' || runningMode !== 'none') {
    return
  }
  closeReportedFailure = nonCauseErrorDuringClose
  closeState = 'settled'
}

/** 不变量：未关闭前只要请求过 `'full'` 且尚未干净完成，`'full'` 模式绝不会被 `'refresh'` 或回滚降级。 */
export function fullModeNeverDowngraded() {
  if (!closed && unfulfilledFullRequested) {
    return pendingMode === 'full' || runningMode === 'full'
  }
  return true
}

/** 不变量：未过期失败后调度器处于暂停态（无定时器、无运行批次），不会陷入忙循环。 */
export function failedBatchDoesNotBusyLoop() {
  if (!closed && failed && runningMode === 'none') {
    return !timerActive
  }
  return true
}

/** 不变量：关闭收敛后无定时器、无运行/待执行批次，且非同源关闭期错误必被上报。 */
export function settledCloseIsCleanAndReportsNonCauseErrors() {
  if (closeState !== 'settled') {
    return true
  }
  return (
    !timerActive
    && runningMode === 'none'
    && pendingMode === 'none'
    && (!nonCauseErrorDuringClose || closeReportedFailure)
  )
}

/**
 * 步进属性：进入 `closed` 后不再启动新定时器或新批次。
 */
function closedNeverStartsNewWork(before: { closed: boolean, runningMode: SnapshotMode }) {
  if (before.closed) {
    return !timerActive && (runningMode === 'none' || runningMode === before.runningMode)
  }
  return true
}

function _isSchedulerIdle() {
  return !timerActive && runningMode === 'none'
}

/**
 * 活性属性：已调度的定时器或运行中批次最终必收敛到空闲态（干净完成、暂停于失败或关闭）。
 */
function pendingWorkEventuallySettles() {
  return timerActive || runningMode !== 'none'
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

TLA.fair(fireDebounceTimer)
TLA.fair(finishRunningBatch)
TLA.fair(finishClose)
TLA.always(before => closedNeverStartsNewWork(before))
TLA.leadsTo(pendingWorkEventuallySettles, _isSchedulerIdle)
TLA.leadsTo(closeEventuallySettles, _isCloseSettled)
