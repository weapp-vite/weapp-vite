/**
 * `attachSidecarWatcherToWatcherClose` 的 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/buildPlugin/snapshotSidecarHelpers.ts`
 *
 * 模型边界（有限状态空间）：
 * - 最多 2 次并发 `watcher.close()` 调用（验证单飞 `closePromise` 幂等复用）
 * - 允许在关闭交错期间由新代替换 `sidecarWatcherMap` 或 `rollupWatcherMap` 的归属
 * - 每个释放阶段（`markClosed`、`waitForPendingSnapshotBuilds`、`ownedSidecarWatcher.close`、
 *   `originalClose`、`releaseResources`）均可独立成功或抛错，验证错误不被吞没且不阻断后续释放
 */

import { TLA } from 'tla'

type ClosePhase = 'open' | 'marking' | 'draining' | 'closingSidecar' | 'closingOriginal' | 'releasingResources' | 'settled'
type MapOwner = 'owned' | 'replaced' | 'empty'
type ReportedResult = 'none' | 'ok' | 'singleError' | 'aggregateError'

let closePhase: ClosePhase = 'open'
let closeCalls = 0
let markClosedCalls = 0
let waitPendingCalls = 0
let sidecarCloseCalls = 0
let originalCloseCalls = 0
let releaseResourcesCalls = 0
let sidecarMapOwner: MapOwner = 'owned'
let rollupMapOwner: MapOwner = 'owned'
let sidecarMapWasReplaced = false
let rollupMapWasReplaced = false
let errorCount = 0
let reportedResult: ReportedResult = 'none'

/** 另一代开发会话在当前 sidecar 清理前接管了 sidecarWatcherMap 槽位。 */
export function replaceSidecarMapOwner() {
  if (sidecarMapOwner !== 'owned' || closePhase === 'settled') {
    return
  }
  sidecarMapOwner = 'replaced'
  sidecarMapWasReplaced = true
}

/** 另一代开发会话在当前主 watcher 清理前接管了 rollupWatcherMap 槽位。 */
export function replaceRollupMapOwner() {
  if (rollupMapOwner !== 'owned' || closePhase === 'settled') {
    return
  }
  rollupMapOwner = 'replaced'
  rollupMapWasReplaced = true
}

/** 调用 `watcher.close()`；首次调用启动关闭流程，后续并发调用复用同一 `closePromise`。 */
export function callClose() {
  if (closeCalls >= 2) {
    return
  }
  closeCalls += 1
  if (closePhase === 'open') {
    closePhase = 'marking'
    markClosedCalls += 1
  }
}

/**
 * `markClosed()` 完成（允许抛错），推进到等待在途快照排空阶段。
 */
export function finishMarkClosed(failed: boolean) {
  if (closePhase !== 'marking') {
    return
  }
  if (failed) {
    errorCount += 1
  }
  closePhase = 'draining'
  waitPendingCalls += 1
}

/**
 * `waitForPendingSnapshotBuilds()` 完成，仅在仍归属当前实例时清理 `sidecarWatcherMap`，再关闭 sidecar watcher。
 */
export function finishDrainPending(failed: boolean) {
  if (closePhase !== 'draining') {
    return
  }
  if (failed) {
    errorCount += 1
  }
  if (sidecarMapOwner === 'owned') {
    sidecarMapOwner = 'empty'
  }
  closePhase = 'closingSidecar'
  sidecarCloseCalls += 1
}

/**
 * `ownedSidecarWatcher.close()` 完成，仅在仍归属当前实例时清理 `rollupWatcherMap`，再调用 `originalClose()`。
 */
export function finishSidecarClose(failed: boolean) {
  if (closePhase !== 'closingSidecar') {
    return
  }
  if (failed) {
    errorCount += 1
  }
  if (rollupMapOwner === 'owned') {
    rollupMapOwner = 'empty'
  }
  closePhase = 'closingOriginal'
  originalCloseCalls += 1
}

/**
 * `originalClose()` 完成，推进到 `releaseResources()`。
 */
export function finishOriginalClose(failed: boolean) {
  if (closePhase !== 'closingOriginal') {
    return
  }
  if (failed) {
    errorCount += 1
  }
  closePhase = 'releasingResources'
  releaseResourcesCalls += 1
}

/**
 * `releaseResources()` 完成，按累计失败数决定最终返回（0=成功，1=单错，>=2=AggregateError）。
 */
export function finishReleaseResources(failed: boolean) {
  if (closePhase !== 'releasingResources') {
    return
  }
  if (failed) {
    errorCount += 1
  }
  closePhase = 'settled'
  reportedResult = errorCount === 0
    ? 'ok'
    : errorCount === 1
      ? 'singleError'
      : 'aggregateError'
}

/** 并发重复 close 不得重复执行任何清理回调。 */
export function checkIdempotentCleanup() {
  return markClosedCalls <= 1
    && waitPendingCalls <= 1
    && sidecarCloseCalls <= 1
    && originalCloseCalls <= 1
    && releaseResourcesCalls <= 1
}

/** 释放阶段必须严格按 markClosed -> drain -> sidecar -> original -> releaseResources 串行推进。 */
export function checkStrictCleanupOrder() {
  if (waitPendingCalls > 0 && markClosedCalls !== 1) {
    return false
  }
  if (sidecarCloseCalls > 0 && waitPendingCalls !== 1) {
    return false
  }
  if (originalCloseCalls > 0 && sidecarCloseCalls !== 1) {
    return false
  }
  if (releaseResourcesCalls > 0 && originalCloseCalls !== 1) {
    return false
  }
  return true
}

/** 绝不误删已被新代接管的 watcher 注册表条目，且归属本代的条目在 settled 前必被清理。 */
export function checkMapOwnershipPreserved() {
  if (sidecarMapWasReplaced && sidecarMapOwner !== 'replaced') {
    return false
  }
  if (rollupMapWasReplaced && rollupMapOwner !== 'replaced') {
    return false
  }
  if (closePhase === 'settled') {
    return sidecarMapOwner !== 'owned' && rollupMapOwner !== 'owned'
  }
  return true
}

/** 任意阶段失败不得阻断后续释放，且最终错误聚合语义与失败数严格一致。 */
export function checkErrorAggregationFidelity() {
  if (closePhase !== 'settled') {
    return reportedResult === 'none'
  }
  if (markClosedCalls !== 1 || waitPendingCalls !== 1 || sidecarCloseCalls !== 1 || originalCloseCalls !== 1 || releaseResourcesCalls !== 1) {
    return false
  }
  if (errorCount === 0) {
    return reportedResult === 'ok'
  }
  if (errorCount === 1) {
    return reportedResult === 'singleError'
  }
  return reportedResult === 'aggregateError'
}

function _isCloseSettled() {
  return closePhase === 'settled'
}

/**
 * 活性属性：一旦调用过 close 进入关闭阶段，在公平调度下最终必然收敛到 settled。
 */
function closeEventuallySettles() {
  return closeCalls > 0
}

TLA.fair(finishMarkClosed)
TLA.fair(finishDrainPending)
TLA.fair(finishSidecarClose)
TLA.fair(finishOriginalClose)
TLA.fair(finishReleaseResources)
TLA.leadsTo(closeEventuallySettles, _isCloseSettled)
