/**
 * `CompilerSession` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/compilerSession/index.ts`
 *
 * 模型边界（有限状态空间）：
 * - 完整覆盖 7 态生命周期：`created` / `preparing` / `ready` / `building` / `watching` / `closing` / `closed`
 * - 最多 1 个在途 `initialize()`、1 个在途 `run()` 任务与 1 个通过 `onClose()` 登记的清理回调
 * - 验证单调关闭（`closing`/`closed` 绝不回退为 `ready`）、关闭阶段拒绝接管新资源、
 *   清理顺序（先 `pending` -> 再 `cleanup` -> 再 `watcherService.closeAll()` -> 再 `releaseResources()`）、
 *   各阶段幂等执行以及关闭最终必收敛到 `closed`。
 */

import { TLA } from 'tla'

type SessionState = 'created' | 'preparing' | 'ready' | 'building' | 'watching' | 'closing' | 'closed'
type CloseStep = 'idle' | 'awaitPending' | 'runCleanup' | 'drainWatcher' | 'releaseLease' | 'done'

let state: SessionState = 'created'
let closeStep: CloseStep = 'idle'

let initPending = false
let runPending = false
let cleanupRegistered = false
let rejectedCleanupAfterClose = false

let cleanupRunCalls = 0
let watcherCloseAllCalls = 0
let leaseReleaseCalls = 0
let closeErrorRecorded = false
let closeReportedError = false

/** 调用 `initialize()`：仅允许从 `created` 进入 `preparing` 并登记在途初始化任务。 */
export function startInitialize() {
  if (state !== 'created' || initPending) {
    return
  }
  state = 'preparing'
  initPending = true
}

/**
 * 在途 `initialize()` 完成：若期间已进入关闭则抛出并保持关闭态，绝不回退为 `ready`。
 */
export function finishInitialize() {
  if (!initPending) {
    return
  }
  initPending = false
  if (state === 'preparing') {
    state = 'ready'
  }
}

/** 在 `ready` / `building` / `watching` 状态下发起一次受追踪的 `run()` 任务。 */
export function startRun() {
  if ((state !== 'ready' && state !== 'building' && state !== 'watching') || runPending) {
    return
  }
  if (state === 'ready') {
    state = 'building'
  }
  runPending = true
}

/**
 * 完成在途 `run()` 任务。
 */
export function finishRun() {
  if (!runPending) {
    return
  }
  runPending = false
}

/** 会话进入常驻 `watching` 状态（例如 dev watch 启动后）。 */
export function enterWatching() {
  if (state !== 'building') {
    return
  }
  state = 'watching'
}

/** 通过 `onClose(cleanup)` 登记清理回调：关闭中或已关闭的会话拒绝接管新资源。 */
export function registerCleanup() {
  if (cleanupRegistered) {
    return
  }
  if (state === 'closing' || state === 'closed') {
    rejectedCleanupAfterClose = true
    return
  }
  cleanupRegistered = true
}

/** 调用 `close()`：幂等进入 `closing` 并开始等待全部在途任务。 */
export function callClose() {
  if (closeStep !== 'idle') {
    return
  }
  state = 'closing'
  closeStep = 'awaitPending'
}

/**
 * `await Promise.allSettled([...pending])` 完成后进入注册清理阶段。
 */
export function finishAwaitPending() {
  if (closeStep !== 'awaitPending' || initPending || runPending) {
    return
  }
  closeStep = 'runCleanup'
}

/**
 * 执行并清空已登记的 `cleanup` 回调（即使抛出异常也继续后续排空）。
 */
export function executeRegisteredCleanup(failed: boolean) {
  if (closeStep !== 'runCleanup') {
    return
  }
  if (cleanupRegistered) {
    cleanupRegistered = false
    cleanupRunCalls += 1
    if (failed) {
      closeErrorRecorded = true
    }
  }
  closeStep = 'drainWatcher'
}

/**
 * 执行 `watcherService.closeAll()`（即使抛出异常也继续释放租约）。
 */
export function executeWatcherDrain(failed: boolean) {
  if (closeStep !== 'drainWatcher') {
    return
  }
  watcherCloseAllCalls += 1
  if (failed) {
    closeErrorRecorded = true
  }
  closeStep = 'releaseLease'
}

/**
 * 执行 `release.releaseResources()` 并通过 `finally` 保证状态进入 `closed`。
 */
export function executeLeaseRelease(failed: boolean) {
  if (closeStep !== 'releaseLease') {
    return
  }
  leaseReleaseCalls += 1
  if (failed) {
    closeErrorRecorded = true
  }
  closeReportedError = closeErrorRecorded
  state = 'closed'
  closeStep = 'done'
}

/** 不变量：清理回调、`watcherService.closeAll()` 与租约释放均至多执行一次。 */
export function shutdownStepsIdempotent() {
  return cleanupRunCalls <= 1 && watcherCloseAllCalls <= 1 && leaseReleaseCalls <= 1
}

/** 不变量：严格遵循关闭顺序——在途任务未完不跑清理、清理未清不跑 watcher drain、watcher 未排空不释放租约。 */
export function shutdownOrderPreserved() {
  if (cleanupRunCalls > 0 && (initPending || runPending)) {
    return false
  }
  if (watcherCloseAllCalls > 0 && (initPending || runPending || cleanupRegistered)) {
    return false
  }
  if (leaseReleaseCalls > 0 && watcherCloseAllCalls === 0) {
    return false
  }
  return true
}

/** 不变量：进入 `closed` 后无在途任务、无残留清理、全部释放步骤均已完成且错误被完整上报。 */
export function closedStateIsTerminalAndClean() {
  if (state !== 'closed') {
    return true
  }
  return (
    !initPending
    && !runPending
    && !cleanupRegistered
    && watcherCloseAllCalls === 1
    && leaseReleaseCalls === 1
    && closeStep === 'done'
    && (!closeErrorRecorded || closeReportedError)
  )
}

/** 不变量：关闭期间拒绝 `onClose` 注册不会把资源写入 `cleanupRegistered`。 */
export function rejectedCleanupDoesNotRegister() {
  return !(rejectedCleanupAfterClose && cleanupRegistered)
}

/**
 * 步进属性：关闭态单调不可逆——进入 `closing` 后只能保持 `closing` 或进入 `closed`，绝不回退为 `ready` 等活跃态。
 */
function closingStateIsMonotonic(before: { state: SessionState }) {
  if (before.state === 'closing') {
    return state === 'closing' || state === 'closed'
  }
  if (before.state === 'closed') {
    return state === 'closed'
  }
  return true
}

function _isSessionClosed() {
  return state === 'closed'
}

/**
 * 活性属性：一旦进入 `closing`，在公平调度下最终必收敛到 `closed`。
 */
function closingEventuallyReachesClosed() {
  return state === 'closing'
}

TLA.fair(finishInitialize)
TLA.fair(finishRun)
TLA.fair(finishAwaitPending)
TLA.fair(executeRegisteredCleanup)
TLA.fair(executeWatcherDrain)
TLA.fair(executeLeaseRelease)
TLA.always(before => closingStateIsMonotonic(before))
TLA.leadsTo(closingEventuallyReachesClosed, _isSessionClosed)
