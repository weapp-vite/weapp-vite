/**
 * `WatcherService` × `controllerClose` × `DevWatcherSession` 跨层联动的实验性 TLA-ts 模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/watcherPlugin.ts`
 * - `packages/weapp-vite/src/runtime/watcher/controllerClose.ts`
 * - `packages/weapp-vite/src/runtime/buildPlugin/devWatcherSession.ts`
 *
 * 聚焦单层模型无法覆盖的跨层并发交互：
 * 1. 配置重启先 `stopGeneration(gen1)` 并清空 `rollupWatcherMap` 后，服务仅凭
 *    `registerWatcherServiceController` 登记的会话控制器也能在 `closeAll()` 时完整排空；
 * 2. 关闭期间仍在途的重启 `restart` 登记新代 `gen2` 时，会因 `sessionClosed` 立即停止 `gen2`，
 *    且共享 `sidecar` 必须等待会话控制器（含在途重启及其 `gen2`）全部释放后才关闭；
 * 3. `AsyncLocalStorage` 上下文仅对由当前 `drain` 直接调起的控制器关闭生效，先于 `drain`
 *    启动的 `stopGeneration` / `restart` 通过 `releaseResources()` 释放租约资源，避免反向等待自身死锁；
 * 4. 共享资源同时挂在 `session` 与 `sidecarWatcherMap` 时，底层关闭回调只执行一次。
 */

import { TLA } from 'tla'

type GenState = 'none' | 'active' | 'stopping' | 'stopped'
type SidecarState = 'active' | 'waitingControllers' | 'closing' | 'closed'
type LeaseResourceState = 'held' | 'releasing' | 'released'
type DrainState = 'idle' | 'draining' | 'settled'
type RestartPhase = 'idle' | 'stoppingOld' | 'awaitingNew' | 'done'

let serviceMapHasGen1 = true
let sessionRegistered = true
let sessionClosed = false

let gen1State: GenState = 'active'
let gen1StopCalls = 0

let gen2State: GenState = 'none'
let gen2StopCalls = 0

let restartPhase: RestartPhase = 'idle'

let leaseHeld = true
let leaseResourceState: LeaseResourceState = 'held'
let leaseReleaseCalls = 0

let sidecarState: SidecarState = 'active'
let sidecarCloseCalls = 0

let serviceDrain: DrainState = 'idle'
let retainsBuildResourcesAtDrain = false
let drainWaitsForSession = false

function startLeaseResourceRelease() {
  if (!leaseHeld) {
    return
  }
  leaseHeld = false
  if (leaseResourceState === 'held') {
    leaseResourceState = 'releasing'
    leaseReleaseCalls += 1
  }
}

/** 模拟配置重启发起：先停止旧代 `gen1` 并从 `rollupWatcherMap` 移除，仅留跨代际注册的 session。 */
export function startConfigRestart() {
  if (restartPhase !== 'idle' || sessionClosed || gen1State !== 'active') {
    return
  }
  restartPhase = 'stoppingOld'
  gen1State = 'stopping'
  gen1StopCalls += 1
  serviceMapHasGen1 = false
}

/**
 * 重启流程等待旧代 `gen1` 停止完成后，进入构建并等待接管新代 `gen2` 的窗口期（此时 `rollupWatcherMap` 为空）。
 */
export function enterRestartAwaitingNew() {
  if (restartPhase !== 'stoppingOld' || gen1State !== 'stopped') {
    return
  }
  restartPhase = 'awaitingNew'
}

/**
 * 在途重启在窗口期结束时登记新代 `gen2`：
 * - 会话未关闭：`gen2` 成为活跃代；
 * - 会话已关闭：`own(gen2)` 立即触发 `gen2` 停止，且通过 `releaseResources()` 避免反向 join 死锁。
 */
export function completeRestartOwnGen2() {
  if (restartPhase !== 'awaitingNew' || gen2State !== 'none') {
    return
  }
  if (sessionClosed) {
    gen2State = 'stopping'
    gen2StopCalls += 1
    startLeaseResourceRelease()
  }
  else {
    gen2State = 'active'
  }
  restartPhase = 'done'
}

/**
 * 在途重启尚未拿到新代就被关闭中断并直接退出（例如启动取消）。
 */
export function abortRestartWithoutGen2() {
  if (restartPhase !== 'awaitingNew' || !sessionClosed) {
    return
  }
  startLeaseResourceRelease()
  restartPhase = 'done'
}

/** 通过 `service.closeAll()` 或公共 `facade.close()` 发起完整 drain。 */
export function startServiceDrain() {
  if (serviceDrain !== 'idle') {
    return
  }
  serviceDrain = 'draining'
  retainsBuildResourcesAtDrain = leaseHeld || sessionRegistered
  serviceMapHasGen1 = false

  if (sessionRegistered) {
    sessionClosed = true
    drainWaitsForSession = true
  }

  if (gen1State === 'active') {
    gen1State = 'stopping'
    gen1StopCalls += 1
  }
  if (gen2State === 'active') {
    gen2State = 'stopping'
    gen2StopCalls += 1
  }

  if (sidecarState === 'active') {
    if (retainsBuildResourcesAtDrain && (drainWaitsForSession || gen1State === 'stopping' || gen2State === 'stopping')) {
      sidecarState = 'waitingControllers'
    }
    else {
      sidecarState = 'closing'
      sidecarCloseCalls += 1
    }
  }
}

/**
 * 旧代 `gen1` 完成底层关闭；若当时没有在途重启且已进入永久关闭，在 `AsyncLocalStorage` 归属下只释放租约资源，不反向等待 drain。
 */
export function finishGen1Stop() {
  if (gen1State !== 'stopping') {
    return
  }
  gen1State = 'stopped'
  if (sessionClosed && restartPhase !== 'stoppingOld' && restartPhase !== 'awaitingNew' && gen2State === 'none') {
    startLeaseResourceRelease()
  }
}

/**
 * 新代 `gen2` 完成底层关闭并释放剩余租约资源。
 */
export function finishGen2Stop() {
  if (gen2State !== 'stopping') {
    return
  }
  gen2State = 'stopped'
  startLeaseResourceRelease()
}

/**
 * 租约持有的共享构建资源完成异步释放。
 */
export function finishLeaseResourceRelease() {
  if (leaseResourceState !== 'releasing') {
    return
  }
  leaseResourceState = 'released'
}

/**
 * 会话控制器在所有代次、在途重启与租约资源释放后完成关闭，并从 `registeredControllers` 注销。
 */
export function finishSessionControllerClose() {
  if (!drainWaitsForSession) {
    return
  }
  if (
    gen1State === 'active'
    || gen1State === 'stopping'
    || gen2State === 'active'
    || gen2State === 'stopping'
    || restartPhase === 'stoppingOld'
    || restartPhase === 'awaitingNew'
    || leaseResourceState !== 'released'
  ) {
    return
  }
  sessionRegistered = false
  drainWaitsForSession = false
}

/**
 * 会话控制器与所有代次释放完毕后，解除共享 sidecar 的等待门禁并开始关闭。
 */
export function startWaitingSidecarClose() {
  if (sidecarState !== 'waitingControllers') {
    return
  }
  if (
    drainWaitsForSession
    || gen1State === 'stopping'
    || gen2State === 'stopping'
    || restartPhase === 'stoppingOld'
    || restartPhase === 'awaitingNew'
  ) {
    return
  }
  sidecarState = 'closing'
  sidecarCloseCalls += 1
}

/**
 * 共享 sidecar 完成关闭。
 */
export function finishSidecarClose() {
  if (sidecarState !== 'closing') {
    return
  }
  sidecarState = 'closed'
}

/**
 * 全部控制器、在途重启、租约资源与 sidecar 关闭后，服务 drain 收敛为 `settled`。
 */
export function finishServiceDrain() {
  if (serviceDrain !== 'draining') {
    return
  }
  if (
    drainWaitsForSession
    || sessionRegistered
    || gen1State === 'active'
    || gen1State === 'stopping'
    || gen2State === 'active'
    || gen2State === 'stopping'
    || restartPhase === 'stoppingOld'
    || restartPhase === 'awaitingNew'
    || leaseResourceState !== 'released'
    || sidecarState !== 'closed'
  ) {
    return
  }
  serviceDrain = 'settled'
}

/** 不变量：跨层联动下每个代次、共享租约资源与 sidecar 至多关闭一次。 */
export function noDuplicateCloseAcrossLayers() {
  return (
    gen1StopCalls <= 1
    && gen2StopCalls <= 1
    && leaseReleaseCalls <= 1
    && sidecarCloseCalls <= 1
  )
}

/** 不变量：受保留构建资源的控制器或重启仍在收尾时，共享 sidecar 不得提前关闭。 */
export function sidecarWaitsForSessionAndInflightRestart() {
  if (
    retainsBuildResourcesAtDrain
    && (
      drainWaitsForSession
      || gen1State === 'stopping'
      || gen2State === 'stopping'
      || restartPhase === 'stoppingOld'
      || restartPhase === 'awaitingNew'
    )
  ) {
    return sidecarState !== 'closing' && sidecarState !== 'closed'
  }
  return true
}

/** 不变量：即使关闭触发时 `rollupWatcherMap` 为空，drain 收敛后也必须排空已注册会话、两代 watcher、租约与 sidecar。 */
export function settledDrainDrainsSessionEvenWhenMapWasEmpty() {
  if (serviceDrain !== 'settled') {
    return true
  }
  return (
    !serviceMapHasGen1
    && !sessionRegistered
    && sessionClosed
    && gen1State === 'stopped'
    && (gen2State === 'none' || gen2State === 'stopped')
    && restartPhase !== 'stoppingOld'
    && restartPhase !== 'awaitingNew'
    && !leaseHeld
    && leaseResourceState === 'released'
    && sidecarState === 'closed'
  )
}

function _isServiceDrainSettled() {
  return serviceDrain === 'settled'
}

/**
 * 活性属性：一旦进入 `draining`，即便与在途配置重启并发交错，最终也必收敛到 `settled`。
 */
function coupledDrainEventuallySettles() {
  return serviceDrain === 'draining'
}

TLA.fair(enterRestartAwaitingNew)
TLA.fair(completeRestartOwnGen2)
TLA.fair(abortRestartWithoutGen2)
TLA.fair(finishGen1Stop)
TLA.fair(finishGen2Stop)
TLA.fair(finishLeaseResourceRelease)
TLA.fair(finishSessionControllerClose)
TLA.fair(startWaitingSidecarClose)
TLA.fair(finishSidecarClose)
TLA.fair(finishServiceDrain)
TLA.leadsTo(coupledDrainEventuallySettles, _isServiceDrainSettled)
