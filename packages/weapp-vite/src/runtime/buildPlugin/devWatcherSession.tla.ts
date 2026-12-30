/**
 * `createDevWatcherSession` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/buildPlugin/devWatcherSession.ts`
 *
 * 模型边界（有限状态空间）：
 * - 最多 2 代 watcher（初始代 `gen1` + 重启接管代 `gen2`）
 * - 1 个通过 `ownResource` 登记的短期资源 `res`（如启动就绪取消句柄或配置监听器）
 * - 1 个串行化的 `restart` 槽位（允许先失败再重试成功或空转成功）
 * - 聚焦单代停止与永久关闭分离、迟到注册立即释放、重启失败仅在接管新代后恢复、
 *   以及资源关闭失败（`generationFailures`）不被后续重启抹除的不变量与活性收敛。
 */

import { TLA } from 'tla'

type GenState = 'none' | 'active' | 'stopping' | 'stopped'
type ResState = 'none' | 'active' | 'released' | 'stopping' | 'stopped'
type RestartState = 'idle' | 'queued' | 'running'
type CloseState = 'idle' | 'closing' | 'settled'

let gen1State: GenState = 'active'
let gen1StopCalls = 0
let gen1StopFailed = false

let gen2State: GenState = 'none'
let gen2StopCalls = 0

let resState: ResState = 'none'
let resStopCalls = 0

let generationRevision = 1
let restartState: RestartState = 'idle'
let restartPreviousRevision = 1
let restartFailurePending = false
let generationFailureRecorded = false

let sessionClosed = false
let closeState: CloseState = 'idle'
let cleanupCalls = 0
let unregisterCalls = 0
let closeReportedGenFailure = false
let closeReportedRestartFailure = false

/** 通过 `ownResource` 登记一个短期资源；若会话已关闭则立即进入停止流程。 */
export function ownShortLivedResource() {
  if (resState !== 'none') {
    return
  }
  if (sessionClosed) {
    resState = 'stopping'
    resStopCalls += 1
    return
  }
  resState = 'active'
}

/** 正常交接后释放短期资源取消句柄（未关闭前释放不得触发其 close 回调）。 */
export function releaseShortLivedResource() {
  if (resState !== 'active' || sessionClosed) {
    return
  }
  resState = 'released'
}

/** 通过 `stopGeneration(gen1)` 单独停止旧代，不永久关闭整个会话。 */
export function stopFirstGeneration() {
  if (gen1State !== 'active') {
    return
  }
  gen1State = 'stopping'
  gen1StopCalls += 1
}

/** 发起一次 `restart(run)` 任务（先登记进 `restarts`，尚未进入回调体）。 */
export function enqueueRestart() {
  if (sessionClosed || restartState !== 'idle') {
    return
  }
  restartState = 'queued'
}

/**
 * 排队的 `restart` 进入微任务执行体；若在进入前已调用 `close()` 则直接跳过回调并出队。
 */
export function startQueuedRestart() {
  if (restartState !== 'queued') {
    return
  }
  if (sessionClosed) {
    restartState = 'idle'
    return
  }
  restartPreviousRevision = generationRevision
  restartState = 'running'
}

/**
 * 在途重启成功接管新代 `gen2`：
 * - 若会话仍开启：`gen2` 变为 `active`，版本号递增，并清除此前的普通重启失败；
 * - 若会话已进入关闭：`gen2` 仍登记但立即触发 `stop()`，且不清除重启失败。
 */
export function finishRestartWithReplacement() {
  if (restartState !== 'running' || gen2State !== 'none') {
    return
  }
  generationRevision += 1
  if (sessionClosed) {
    gen2State = 'stopping'
    gen2StopCalls += 1
  }
  else {
    gen2State = 'active'
    if (generationRevision > restartPreviousRevision) {
      restartFailurePending = false
    }
  }
  restartState = 'idle'
}

/**
 * 在途重启结束但未接管新代（例如空转或吞掉异常）：版本号未递增，不能清除已有重启失败。
 */
export function finishRestartWithoutReplacement() {
  if (restartState !== 'running') {
    return
  }
  restartState = 'idle'
}

/**
 * 在途重启抛出启动/配置重载异常：记录 `restartFailures` 并出队。
 */
export function failRunningRestart() {
  if (restartState !== 'running') {
    return
  }
  restartFailurePending = true
  restartState = 'idle'
}

/** 通过 `owner.close()` 或任意代次 `watcher.close()` 触发永久关闭。 */
export function callSessionClose() {
  if (closeState !== 'idle') {
    return
  }
  sessionClosed = true
  closeState = 'closing'
  if (gen1State === 'active') {
    gen1State = 'stopping'
    gen1StopCalls += 1
  }
  if (gen2State === 'active') {
    gen2State = 'stopping'
    gen2StopCalls += 1
  }
  if (resState === 'active') {
    resState = 'stopping'
    resStopCalls += 1
  }
}

/**
 * 完成旧代 `gen1` 停止（可选模拟资源关闭失败，失败写入 `generationFailures`）。
 */
export function finishGen1Stop(failed: boolean) {
  if (gen1State !== 'stopping') {
    return
  }
  if (failed) {
    gen1StopFailed = true
    generationFailureRecorded = true
  }
  gen1State = 'stopped'
}

/**
 * 完成新代 `gen2` 停止。
 */
export function finishGen2Stop() {
  if (gen2State !== 'stopping') {
    return
  }
  gen2State = 'stopped'
}

/**
 * 完成短期资源 `res` 停止。
 */
export function finishResourceStop() {
  if (resState !== 'stopping') {
    return
  }
  resState = 'stopped'
}

/**
 * 全部已登记代次、资源与在途重启收敛后，执行一次 cleanup 与 controller 注销并上报未恢复失败。
 */
export function finishSessionClose() {
  if (closeState !== 'closing') {
    return
  }
  if (
    gen1State === 'active'
    || gen1State === 'stopping'
    || gen2State === 'active'
    || gen2State === 'stopping'
    || resState === 'active'
    || resState === 'stopping'
    || restartState !== 'idle'
  ) {
    return
  }
  cleanupCalls += 1
  unregisterCalls += 1
  closeReportedGenFailure = generationFailureRecorded
  closeReportedRestartFailure = restartFailurePending
  closeState = 'settled'
}

/** 不变量：每个代次与短期资源的底层 stop 回调至多执行一次（幂等）。 */
export function singleStopPerResource() {
  return gen1StopCalls <= 1 && gen2StopCalls <= 1 && resStopCalls <= 1
}

/** 不变量：正常交接释放的短期资源不得再被关闭。 */
export function releasedResourceNeverStopped() {
  return !(resState === 'released' && resStopCalls > 0)
}

/** 不变量：会话 cleanup 与服务控制器注销均至多执行一次。 */
export function cleanupAndUnregisterAtMostOnce() {
  return cleanupCalls <= 1 && unregisterCalls <= 1
}

/** 不变量：旧代资源关闭失败一旦发生，绝不会被后续成功重启抹除。 */
export function generationFailureNeverErased() {
  return !gen1StopFailed || generationFailureRecorded
}

/** 不变量：关闭收敛后不存在任何活跃资源、未完成重启，且关闭前已登记的代次均已停止。 */
export function settledCloseDrainsEverything() {
  if (closeState !== 'settled') {
    return true
  }
  return (
    gen1State !== 'active'
    && gen1State !== 'stopping'
    && gen2State !== 'active'
    && gen2State !== 'stopping'
    && resState !== 'active'
    && restartState === 'idle'
    && cleanupCalls === 1
    && unregisterCalls === 1
  )
}

/** 不变量：关闭收敛时必须完整上报未恢复的代次关闭失败与重启失败。 */
export function settledCloseReportsUnrecoveredFailures() {
  if (closeState !== 'settled') {
    return true
  }
  return (
    (!generationFailureRecorded || closeReportedGenFailure)
    && (!restartFailurePending || closeReportedRestartFailure)
  )
}

/**
 * 步进属性：普通重启失败仅允许在会话未关闭且成功接管更高版本号新代时被清除。
 */
function restartFailureOnlyClearedOnNewGenerationWhenOpen(before: {
  restartFailurePending: boolean
  generationRevision: number
}) {
  if (before.restartFailurePending && !restartFailurePending) {
    return !sessionClosed && generationRevision > before.generationRevision
  }
  return true
}

function _isResNotStopping() {
  return resState !== 'stopping'
}

/**
 * 活性属性：包括关闭收敛后迟到登记的 `ownResource` 在内，任何进入 `stopping` 的短期资源最终必停止。
 */
function stoppingResourceEventuallyStops() {
  return resState === 'stopping'
}

function _isCloseSettled() {
  return closeState === 'settled'
}

/**
 * 活性属性：一旦进入 `closing`，在公平调度下最终必收敛到 `settled`。
 */
function closeEventuallySettles() {
  return closeState === 'closing'
}

TLA.fair(startQueuedRestart)
TLA.fair(finishRestartWithReplacement)
TLA.fair(finishRestartWithoutReplacement)
TLA.fair(failRunningRestart)
TLA.fair(finishGen1Stop)
TLA.fair(finishGen2Stop)
TLA.fair(finishResourceStop)
TLA.fair(finishSessionClose)
TLA.always(before => restartFailureOnlyClearedOnNewGenerationWhenOpen(before))
TLA.leadsTo(stoppingResourceEventuallyStops, _isResNotStopping)
TLA.leadsTo(closeEventuallySettles, _isCloseSettled)
