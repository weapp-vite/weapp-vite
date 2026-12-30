/**
 * `devtoolsProjectOwnership`（受管微信开发者工具项目日志、窗口预算与安全关窗）的实验性 TLA-ts 模型。
 *
 * 对应源码：
 * - `packages/weapp-ide-cli/src/devtoolsProjectOwnership/index.ts`
 * - `packages/weapp-ide-cli/src/devtoolsProjectOwnership/windowBudget.ts`
 * - `packages/weapp-ide-cli/src/devtoolsProjectOwnership/journal.ts`
 *
 * 模型边界（有限状态空间）：
 * - 默认单窗口预算（`maxOwnedWindows = 1`），最多 2 条受管项目记录（`r1`、`r2`）
 * - `r1` 带快照目录（`snapshot`），覆盖未派发即取消（`not-started`）、启动回执未知（`unconfirmed`）、
 *   借用既有窗口（`borrowed`）、自有窗口（`owned`）、关窗确认与快照删除重试、
 *   以及只有宿主安装完整退出后才允许的 `installation-exited` 领域恢复。
 */

import { TLA } from 'tla'

type RecordState = 'none' | 'starting' | 'unconfirmed' | 'owned' | 'borrowed' | 'closing' | 'failed' | 'released'
type SnapshotState = 'none' | 'reserved' | 'removed'
type ReleaseReason = 'none' | 'borrowed' | 'project-closed' | 'installation-exited' | 'not-started'

let r1State: RecordState = 'none'
let r1OpenedWindow: 'unset' | 'owned' | 'borrowed' = 'unset'
let r1DispatchedLaunch = false
let r1Snapshot: SnapshotState = 'none'
let r1CloseDispatched = false
let r1CloseCliCalls = 0
let r1ReleaseReason: ReleaseReason = 'none'
let r1HostIdentityVerified = true
let r1PortStillOpen = true

let r2State: RecordState = 'none'
let r2CloseDispatched = false
let r2CloseCliCalls = 0

let installationExited = false

function isR1Unresolved() {
  if (r1State === 'none') {
    return false
  }
  if (r1State === 'released') {
    return r1Snapshot !== 'none' && r1Snapshot !== 'removed'
  }
  if (r1State === 'borrowed') {
    return r1Snapshot !== 'none' && r1Snapshot !== 'removed'
  }
  return true
}

function ownedWindowCount() {
  return (r1State === 'owned' ? 1 : 0) + (r2State === 'owned' ? 1 : 0)
}

/** 登记第一条受管项目意图（带快照目录，对应 `beginManagedWechatProject`）。 */
export function beginFirstProject(withSnapshot: boolean) {
  if (r1State !== 'none' || installationExited || ownedWindowCount() >= 1) {
    return
  }
  r1State = 'starting'
  r1Snapshot = withSnapshot ? 'reserved' : 'none'
}

/** 标记第一条项目的 CLI 启动命令已派发（`markLaunchDispatched`）。 */
export function dispatchFirstLaunch() {
  if (r1State !== 'starting' || r1DispatchedLaunch) {
    return
  }
  r1DispatchedLaunch = true
}

/** 第一条项目收到官方启动回执：确认为自有窗口（`owned`）、借用窗口（`borrowed`）或回执未知（`unconfirmed`）。 */
export function settleFirstLaunch(outcome: 'owned' | 'borrowed' | 'unconfirmed') {
  if (r1State !== 'starting' || !r1DispatchedLaunch) {
    return
  }
  if (outcome === 'owned') {
    r1State = 'owned'
    r1OpenedWindow = 'owned'
  }
  else if (outcome === 'borrowed') {
    r1State = 'borrowed'
    r1OpenedWindow = 'borrowed'
  }
  else {
    r1State = 'unconfirmed'
  }
}

/** 模拟宿主进程身份漂移或端口异常消失（会导致普通关窗拒绝发送 `cli close`）。 */
export function simulateHostIdentityDrift() {
  if (r1State !== 'owned' || r1CloseDispatched || !r1HostIdentityVerified) {
    return
  }
  r1HostIdentityVerified = false
}

/** 对应 `closeManagedWechatProject(r1)`：按所有权与窗口证据执行安全关窗或拒绝关窗。 */
export function closeFirstProject(windowCloseConfirmed: boolean) {
  if (r1State === 'none') {
    return
  }
  if (r1State === 'released') {
    // 窗口已释放时只重试快照目录删除，绝不再次发送关窗命令。
    if (r1Snapshot === 'reserved') {
      r1Snapshot = 'removed'
    }
    return
  }
  if (r1Snapshot === 'reserved' && !r1DispatchedLaunch && r1OpenedWindow === 'unset') {
    r1State = 'released'
    r1ReleaseReason = 'not-started'
    r1Snapshot = 'removed'
    return
  }
  if (r1State === 'borrowed' && r1OpenedWindow === 'borrowed') {
    // 带快照目录却收到借用回执时保留现场，必须等安装退出恢复；无快照时直接释放。
    if (r1Snapshot === 'reserved') {
      return
    }
    r1State = 'released'
    r1ReleaseReason = 'borrowed'
    return
  }
  if (r1State === 'starting' || r1State === 'unconfirmed' || r1OpenedWindow !== 'owned') {
    return
  }
  if (r1CloseDispatched) {
    // 命令已发出后重试只续读销毁证据，绝不重复发送 `cli close`。
    if (windowCloseConfirmed) {
      r1PortStillOpen = false
      r1State = 'released'
      r1ReleaseReason = 'project-closed'
    }
    else {
      r1State = 'failed'
    }
    return
  }
  if (!r1HostIdentityVerified || !r1PortStillOpen) {
    r1State = 'failed'
    return
  }
  r1State = 'closing'
  r1CloseDispatched = true
  r1CloseCliCalls += 1
  if (windowCloseConfirmed) {
    r1PortStillOpen = false
    r1State = 'released'
    r1ReleaseReason = 'project-closed'
  }
  else {
    r1State = 'failed'
  }
}

/** 领域层核验整套 DevTools 安装已完全退出后，允许对残留记录执行 `installation-exited` 终结。 */
export function recoverAfterInstallationExit() {
  if (r1State === 'none' || r1State === 'released') {
    return
  }
  installationExited = true
  r1PortStillOpen = false
  r1State = 'released'
  r1ReleaseReason = 'installation-exited'
  if (r1Snapshot === 'reserved') {
    r1Snapshot = 'removed'
  }
}

/**
 * 尝试登记第二条受管项目（默认 `maxOwnedWindows = 1`）：
 * 仅当前一条记录完全释放且窗口预算未满时才允许启动。
 */
export function beginSecondProject() {
  if (r2State !== 'none' || installationExited) {
    return
  }
  if (isR1Unresolved() || ownedWindowCount() >= 1) {
    return
  }
  r2State = 'owned'
}

/** 关闭第二条受管项目。 */
export function closeSecondProject() {
  if (r2State !== 'owned' || r2CloseDispatched) {
    return
  }
  r2CloseDispatched = true
  r2CloseCliCalls += 1
  r2State = 'released'
}

/** 不变量：每条受管记录的官方 `cli close` 命令至多派发一次，重试只续读证据不重复关窗。 */
export function closeCliDispatchedAtMostOnce() {
  return r1CloseCliCalls <= 1 && r2CloseCliCalls <= 1
}

/** 不变量：默认单窗口预算下，任何时刻同时处于 `owned` 的受管窗口数不超过 1。 */
export function singleWindowBudgetNeverExceeded() {
  return ownedWindowCount() <= 1
}

/** 不变量：未确认、借用或身份漂移的记录绝不触发官方 `cli close`。 */
export function unownedOrDriftedRecordNeverDispatchesClose() {
  if (r1OpenedWindow !== 'owned' && r1CloseCliCalls > 0) {
    return false
  }
  if (!r1HostIdentityVerified && r1CloseCliCalls > 0) {
    return false
  }
  return true
}

/** 不变量：前一条记录尚未完全释放（含快照目录未删除）前，绝不能同时存在活跃的第二条受管项目。 */
export function secondProjectNeverStartsWhileFirstUnresolved() {
  if (r2State === 'owned') {
    return !isR1Unresolved()
  }
  return true
}

/** 不变量：快照目录在记录尚未进入 `released` 前绝不能被提前删除。 */
export function snapshotNeverRemovedBeforeRelease() {
  if (r1Snapshot === 'removed') {
    return r1State === 'released'
  }
  return true
}

/** 不变量：`installation-exited` 释放原因只能伴随真实的安装退出核验发生。 */
export function installationExitReasonRequiresVerifiedExit() {
  if (r1ReleaseReason === 'installation-exited') {
    return r1State === 'released' && installationExited
  }
  return true
}

/**
 * 步进属性：已确认关闭的记录（`project-closed`）绝不会倒退回未关闭状态，也不会再次触发 `cli close`。
 */
function releasedProjectNeverRecloses(before: { r1State: RecordState, r1CloseCliCalls: number }) {
  if (before.r1State === 'released') {
    return r1State === 'released' && r1CloseCliCalls === before.r1CloseCliCalls
  }
  return true
}

TLA.always(before => releasedProjectNeverRecloses(before))
