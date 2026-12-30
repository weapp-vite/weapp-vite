/**
 * `wevu` 微任务批量调度器（`queueJob` / `flushJobs` / `nextTick`）的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages-runtime/wevu/src/scheduler.ts`
 *
 * 模型边界（有限状态空间）：
 * - 2 个任务槽位（`j1`、`j2`）分别对应 `jobQueue`、`deferredJobQueue`、`flushedJobs`
 * - `flushPhase` 建模同步遍历（`sync`）、等待异步任务（`awaitPending`）与空闲（`idle`）
 * - 验证：空闲时 `isFlushPending` 与 `currentFlushOwner` 一致、重入已执行任务必须进入延迟队列、
 *   以及任何入队任务（包括在异步任务失败同时触发的重入延迟任务）最终都能排空且不会锁死调度器。
 */

import { TLA } from 'tla'

type JobId = 'j1' | 'j2'
type FlushPhase = 'idle' | 'sync' | 'awaitPending'
type FlushPromiseOwner = 'none' | 'active' | 'queued'

let j1InQueue = false
let j2InQueue = false
let j1Deferred = false
let j2Deferred = false
let j1Flushed = false
let j2Flushed = false

let isFlushing = false
let isFlushPending = false
let currentFlushOwner: FlushPromiseOwner = 'none'

let flushPhase: FlushPhase = 'idle'
let pendingAsyncCount = 0
let shouldFlushDeferred = false
let hasSyncError = false
let totalEnqueued = 0

function isQueued(job: JobId) {
  return job === 'j1' ? j1InQueue : j2InQueue
}

function setQueued(job: JobId, value: boolean) {
  if (job === 'j1') {
    j1InQueue = value
  }
  else {
    j2InQueue = value
  }
}

function isDeferred(job: JobId) {
  return job === 'j1' ? j1Deferred : j2Deferred
}

function setDeferred(job: JobId, value: boolean) {
  if (job === 'j1') {
    j1Deferred = value
  }
  else {
    j2Deferred = value
  }
}

function isFlushed(job: JobId) {
  return job === 'j1' ? j1Flushed : j2Flushed
}

function setFlushed(job: JobId, value: boolean) {
  if (job === 'j1') {
    j1Flushed = value
  }
  else {
    j2Flushed = value
  }
}

function hasAnyQueued() {
  return j1InQueue || j2InQueue
}

function hasAnyDeferred() {
  return j1Deferred || j2Deferred
}

/** 对应 `queueJob(job)`：外部或重入调用将任务加入当前队列或延迟队列（有限工作负载上界 4）。 */
export function queueJob(job: JobId) {
  if (totalEnqueued >= 4) {
    return
  }
  if (isFlushing && isFlushed(job)) {
    if (isDeferred(job)) {
      return
    }
    setDeferred(job, true)
    totalEnqueued += 1
    return
  }
  if (isQueued(job)) {
    return
  }
  setQueued(job, true)
  totalEnqueued += 1
  if (!isFlushing && !isFlushPending) {
    isFlushPending = true
    currentFlushOwner = 'queued'
  }
}

/**
 * 对应 `resolvedPromise.then(flushJobs)` 触发进入同步刷新阶段。
 */
export function startFlush() {
  if (flushPhase !== 'idle' || !isFlushPending || currentFlushOwner !== 'queued') {
    return
  }
  isFlushPending = false
  isFlushing = true
  currentFlushOwner = 'active'
  j1Flushed = false
  j2Flushed = false
  shouldFlushDeferred = false
  hasSyncError = false
  pendingAsyncCount = 0
  flushPhase = 'sync'
}

/**
 * 在 `flushJobs()` 的 `jobQueue.forEach` 中同步执行一个尚未刷新的任务（正常结束或抛错）。
 */
export function runSyncJob(job: JobId, throwsError: boolean) {
  if (flushPhase !== 'sync' || !isQueued(job) || isFlushed(job)) {
    return
  }
  setFlushed(job, true)
  if (throwsError && !hasSyncError) {
    hasSyncError = true
  }
}

/**
 * 在 `flushJobs()` 的 `jobQueue.forEach` 中执行一个返回 PromiseLike 的异步任务。
 */
export function runAsyncJob(job: JobId) {
  if (flushPhase !== 'sync' || !isQueued(job) || isFlushed(job) || pendingAsyncCount >= 2) {
    return
  }
  setFlushed(job, true)
  pendingAsyncCount += 1
}

/**
 * 对应 `flushJobs()` 的 `finally` 块：所有当前队列中的任务均已遍历完毕。
 */
export function finishSyncSweep() {
  if (flushPhase !== 'sync') {
    return
  }
  if ((j1InQueue && !j1Flushed) || (j2InQueue && !j2Flushed)) {
    return
  }
  j1InQueue = false
  j2InQueue = false
  j1Flushed = false
  j2Flushed = false
  isFlushing = false
  if (hasAnyDeferred()) {
    if (j1Deferred) {
      j1InQueue = true
    }
    if (j2Deferred) {
      j2InQueue = true
    }
    j1Deferred = false
    j2Deferred = false
    isFlushPending = true
    shouldFlushDeferred = true
  }
  if (pendingAsyncCount > 0 || shouldFlushDeferred) {
    flushPhase = 'awaitPending'
  }
  else {
    flushPhase = 'idle'
    if (currentFlushOwner === 'active') {
      currentFlushOwner = 'none'
    }
    hasSyncError = false
  }
}

/**
 * 对应 `Promise.all(pendingJobs)` 全部成功：若有延迟任务则继续递归 `flushJobs()`，否则清理 `currentFlushPromise`。
 */
export function resolvePendingJobs() {
  if (flushPhase !== 'awaitPending') {
    return
  }
  pendingAsyncCount = 0
  if (shouldFlushDeferred) {
    isFlushPending = false
    isFlushing = true
    j1Flushed = false
    j2Flushed = false
    shouldFlushDeferred = false
    hasSyncError = false
    flushPhase = 'sync'
    return
  }
  flushPhase = 'idle'
  if (currentFlushOwner === 'active') {
    currentFlushOwner = 'none'
  }
  hasSyncError = false
}

/**
 * 对应 `Promise.all(pendingJobs)` 失败：若存在延迟任务（`shouldFlushDeferred`），
 * 仍需进入 `flushJobs()` 排空延迟队列并复位 `isFlushPending`，随后再抛出首个错误并清理 `currentFlushPromise`。
 */
export function rejectPendingJobs() {
  if (flushPhase !== 'awaitPending' || pendingAsyncCount === 0) {
    return
  }
  pendingAsyncCount = 0
  if (shouldFlushDeferred) {
    isFlushPending = false
    isFlushing = true
    j1Flushed = false
    j2Flushed = false
    shouldFlushDeferred = false
    hasSyncError = false
    flushPhase = 'sync'
    return
  }
  flushPhase = 'idle'
  if (currentFlushOwner === 'active') {
    currentFlushOwner = 'none'
  }
  hasSyncError = false
}

/** 不变量：调度器空闲时（无 `currentFlushPromise`），`isFlushPending` 绝不能残留为 `true`（否则后续 `queueJob` 永久死锁）。 */
export function noStuckFlushPendingWhenIdle() {
  if (flushPhase === 'idle' && currentFlushOwner === 'none') {
    return !isFlushPending
  }
  return true
}

/** 不变量：非 `isFlushing` 状态下不应残留 `flushedJobs` 标记或 `deferredJobQueue`。 */
export function noStrayFlushBuffersWhenNotFlushing() {
  if (!isFlushing) {
    return !j1Flushed && !j2Flushed && !hasAnyDeferred()
  }
  return true
}

/** 不变量：只要队列里有待执行任务，调度器就必须处于活跃刷新或待刷新状态。 */
export function queuedJobsAlwaysHaveActiveOrPendingFlush() {
  if (hasAnyQueued()) {
    return isFlushing || isFlushPending || currentFlushOwner !== 'none'
  }
  return true
}

function _isSchedulerDrained() {
  return !hasAnyQueued() && !hasAnyDeferred() && flushPhase === 'idle' && currentFlushOwner === 'none' && !isFlushPending
}

/**
 * 活性属性：一旦有任务入队或正在刷新，在公平调度下最终必全部排空回到空闲态。
 */
function queuedJobsEventuallyDrain() {
  return hasAnyQueued() || currentFlushOwner !== 'none' || isFlushPending
}

TLA.fair(startFlush)
TLA.fair(runSyncJob)
TLA.fair(runAsyncJob)
TLA.fair(finishSyncSweep)
TLA.fair(resolvePendingJobs)
TLA.fair(rejectPendingJobs)
TLA.leadsTo(queuedJobsEventuallyDrain, _isSchedulerDrained)
