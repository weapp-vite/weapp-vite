/**
 * `WatcherService` 与 `controllerClose` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/watcherPlugin.ts`
 * - `packages/weapp-vite/src/runtime/watcher/controllerClose.ts`
 *
 * 模型边界（有限状态空间）：
 * - 1 个主控制器（`controller`）+ 至多 1 个关闭期间迟到注册的控制器（`lateController`）
 * - 1 个共享 sidecar watcher、1 个 `webService`、1 个 `drainCleanup` 回调
 * - 最多 2 个资源租约持有者（主控制器 `controllerLease` 与外部调用方 `externalLease`）
 * - 抽象掉了具体错误对象聚合与多项目隔离，聚焦关闭幂等性、租约释放顺序、
 *   sidecar 等待控制器释放、迟到 watcher 排空以及 drain 最终收敛（liveness）。
 */

import { TLA } from 'tla'

type ResourceLifecycle = 'none' | 'active' | 'closing' | 'closed'
type SidecarLifecycle = 'none' | 'active' | 'waitingControllers' | 'closing' | 'closed'
type DrainLifecycle = 'idle' | 'draining' | 'settled'

let controllerState: ResourceLifecycle = 'active'
let controllerCloseCalls = 0
let controllerCleanupCalls = 0

let lateControllerState: ResourceLifecycle = 'none'
let lateControllerCloseCalls = 0

let sidecarState: SidecarLifecycle = 'active'
let sidecarCloseCalls = 0

let webState: 'active' | 'closing' | 'closed' = 'active'
let webCloseCalls = 0

let controllerLeaseHeld = true
let externalLeaseHeld = false
let deferredCleanupPending = true
let deferredCleanupCalls = 0

let drainState: DrainLifecycle = 'idle'
let retainsBuildResourcesAtDrain = false
let drainCleanupPending = true
let drainCleanupCalls = 0

let publicWaiterPending = false

function activeLeaseCount() {
  return (controllerLeaseHeld ? 1 : 0) + (externalLeaseHeld ? 1 : 0)
}

function startDrainIfNeeded() {
  if (drainState === 'draining') {
    return
  }
  if (
    drainState === 'settled'
    && controllerState !== 'active'
    && lateControllerState !== 'active'
    && sidecarState !== 'active'
    && !drainCleanupPending
  ) {
    return
  }

  drainState = 'draining'
  retainsBuildResourcesAtDrain = activeLeaseCount() > 0 || controllerState === 'active' || controllerState === 'closing'

  const hasControllerTask = controllerState === 'active' || controllerState === 'closing'
  if (controllerState === 'active') {
    controllerState = 'closing'
    controllerCloseCalls += 1
  }

  if (lateControllerState === 'active') {
    lateControllerState = 'closing'
    lateControllerCloseCalls += 1
  }

  if (sidecarState === 'active') {
    if (retainsBuildResourcesAtDrain && hasControllerTask) {
      sidecarState = 'waitingControllers'
    }
    else {
      sidecarState = 'closing'
      sidecarCloseCalls += 1
    }
  }

  if (webState === 'active') {
    webState = 'closing'
    webCloseCalls += 1
  }
}

function releaseLeaseResources(owner: 'controller' | 'external') {
  if (owner === 'controller') {
    if (!controllerLeaseHeld) {
      return
    }
    controllerLeaseHeld = false
  }
  else {
    if (!externalLeaseHeld) {
      return
    }
    externalLeaseHeld = false
  }

  if (activeLeaseCount() === 0 && deferredCleanupPending) {
    deferredCleanupPending = false
    deferredCleanupCalls += 1
  }
}

/** 外部调用方通过 `retainWatcherService` 额外持有一份共享资源租约。 */
export function retainExternalLease() {
  if (drainState !== 'idle' || externalLeaseHeld || !controllerLeaseHeld) {
    return
  }
  externalLeaseHeld = true
}

/**
 * 通过 `closeWatcherControllerResources` 先发起本代控制器资源关闭
 * （例如配置重启先停止旧代，随后整体 drain 再加入同一控制器）。
 */
export function startControllerResourceClose() {
  if (controllerState !== 'active') {
    return
  }
  controllerState = 'closing'
  controllerCloseCalls += 1
}

/** 通过 `service.closeAll()` 发起或重入完整 drain。 */
export function callCloseAll() {
  if (drainState === 'draining') {
    return
  }
  startDrainIfNeeded()
}

/** 通过绑定后的公共 `watcher.close()` 入口触发关闭并等待完整 drain。 */
export function callPublicControllerClose() {
  if (publicWaiterPending && drainState === 'draining') {
    return
  }
  startDrainIfNeeded()
  if (drainState === 'draining') {
    publicWaiterPending = true
  }
}

/** 外部租约持有者释放租约：仅当为最后持有者或已有活跃 drain 时等待完整 drain。 */
export function releaseExternalLease() {
  if (!externalLeaseHeld) {
    return
  }
  const wasFinalOwner = activeLeaseCount() === 1
  releaseLeaseResources('external')
  if (wasFinalOwner || drainState === 'draining') {
    startDrainIfNeeded()
    if (drainState === 'draining') {
      publicWaiterPending = true
    }
  }
}

/** 在 drain 进行期间迟到注册一个新的 watcher（例如独立重启在关闭窗口期登记新代）。 */
export function registerLateControllerDuringDrain() {
  if (drainState !== 'draining' || lateControllerState !== 'none') {
    return
  }
  lateControllerState = 'active'
}

/**
 * 完成主控制器资源关闭，释放控制器租约并执行本代 cleanup。
 */
export function finishControllerClose() {
  if (controllerState !== 'closing') {
    return
  }
  releaseLeaseResources('controller')
  controllerCleanupCalls += 1
  controllerState = 'closed'
}

/**
 * 控制器释放完成后，解除共享 sidecar 的等待门禁并开始关闭 sidecar。
 */
export function startWaitingSidecarClose() {
  if (sidecarState !== 'waitingControllers') {
    return
  }
  if (controllerState === 'closing') {
    return
  }
  sidecarState = 'closing'
  sidecarCloseCalls += 1
}

/**
 * 完成 sidecar watcher 关闭。
 */
export function finishSidecarClose() {
  if (sidecarState !== 'closing') {
    return
  }
  sidecarState = 'closed'
}

/**
 * 完成 `webService.close()`。
 */
export function finishWebClose() {
  if (webState !== 'closing') {
    return
  }
  webState = 'closed'
}

/**
 * drain 循环在当前批次结束后重新扫描迟到注册的 watcher。
 */
export function drainLateController() {
  if (drainState !== 'draining' || lateControllerState !== 'active') {
    return
  }
  lateControllerState = 'closing'
  lateControllerCloseCalls += 1
}

/**
 * 完成迟到注册的 watcher 关闭。
 */
export function finishLateControllerClose() {
  if (lateControllerState !== 'closing') {
    return
  }
  lateControllerState = 'closed'
}

/**
 * 全部控制器、迟到控制器、sidecar 与 webService 均关闭后，执行 drain 清理并收敛。
 */
export function finishDrain() {
  if (drainState !== 'draining') {
    return
  }
  if (
    controllerState === 'active'
    || controllerState === 'closing'
    || lateControllerState === 'active'
    || lateControllerState === 'closing'
    || sidecarState === 'active'
    || sidecarState === 'waitingControllers'
    || sidecarState === 'closing'
    || webState !== 'closed'
  ) {
    return
  }

  if (drainCleanupPending) {
    drainCleanupPending = false
    drainCleanupCalls += 1
  }

  drainState = 'settled'
  if (publicWaiterPending) {
    publicWaiterPending = false
  }
}

/** 不变量：主控制器底层关闭逻辑至多执行一次（幂等）。 */
export function controllerClosedAtMostOnce() {
  return controllerCloseCalls <= 1 && controllerCleanupCalls <= 1
}

/** 不变量：迟到控制器关闭至多执行一次。 */
export function lateControllerClosedAtMostOnce() {
  return lateControllerCloseCalls <= 1
}

/** 不变量：共享构建资源延迟清理至多执行一次，且仅在最后一个租约释放后执行。 */
export function deferredCleanupSafe() {
  return deferredCleanupCalls <= 1 && (deferredCleanupCalls === 0 || activeLeaseCount() === 0)
}

/** 不变量：存在受保留构建资源的控制器仍在关闭时，共享 sidecar 不得提前进入关闭或已关闭状态。 */
export function sidecarWaitsForRetainedController() {
  if (retainsBuildResourcesAtDrain && controllerState === 'closing') {
    return sidecarState !== 'closing' && sidecarState !== 'closed'
  }
  return true
}

/** 不变量：drain 清理回调至多执行一次，且 sidecar / web 至多关闭一次。 */
export function singleCloseForSidecarWebAndDrainCleanup() {
  return sidecarCloseCalls <= 1 && webCloseCalls <= 1 && drainCleanupCalls <= 1
}

/** 不变量：drain 一旦收敛为 settled，不存在仍处于 active/closing/waiting 状态的资源。 */
export function settledDrainHasNoRemainingResources() {
  if (drainState !== 'settled') {
    return true
  }
  return (
    controllerState !== 'active'
    && controllerState !== 'closing'
    && lateControllerState !== 'active'
    && lateControllerState !== 'closing'
    && sidecarState !== 'active'
    && sidecarState !== 'waitingControllers'
    && sidecarState !== 'closing'
    && webState === 'closed'
    && !drainCleanupPending
    && !publicWaiterPending
  )
}

/**
 * 步进属性：公共关闭/外部等待者只允许在 drain 收敛为 `settled` 时解除等待，不得提前返回。
 */
function publicWaiterOnlyCompletesWhenSettled(before: { publicWaiterPending: boolean }) {
  if (before.publicWaiterPending && !publicWaiterPending) {
    return drainState === 'settled'
  }
  return true
}

function _isDrainSettled() {
  return drainState === 'settled'
}

/**
 * 活性属性：任意已进入 `draining` 的关闭流程在公平调度下最终都必须收敛到 `settled`。
 */
function drainEventuallySettles() {
  return drainState === 'draining'
}

TLA.fair(finishControllerClose)
TLA.fair(startWaitingSidecarClose)
TLA.fair(finishSidecarClose)
TLA.fair(finishWebClose)
TLA.fair(drainLateController)
TLA.fair(finishLateControllerClose)
TLA.fair(finishDrain)
TLA.always(before => publicWaiterOnlyCompletesWhenSettled(before))
TLA.leadsTo(drainEventuallySettles, _isDrainSettled)
