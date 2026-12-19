/**
 * `recoverMachineE2ELease` 机器级 E2E 租约接管与恢复协议的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/devtools-runtime/src/lease/machineRecovery.ts`
 *
 * 模型边界（有限状态空间）：
 * - 1 份已登记的机器级租约快照，包含 2 个有父子祖先关系的未完成 scope：`child`（深层后代）与 `parent`（祖先）
 * - 建模接管（`adopt`）、按后代优先依次执行受信清理回调、在途领域操作（`withMachineE2ELeaseRecoveryOperation`）、
 *   外部快照篡改（`snapshotTampered`）以及最终租约目录释放（`lease.release()`）
 * - 验证：后代优先顺序、未完成 scope 阻止释放、遗留未等待在途操作阻止完成 scope 且必先排空、
 *   外部篡改阻止落盘与释放，以及恢复流程最终必终结且不残留活跃上下文。
 */

type Phase
  = | 'idle'
    | 'recoveringChild'
    | 'drainingChild'
    | 'recoveringParent'
    | 'drainingParent'
    | 'releasing'
    | 'released'
    | 'failed'

type DiskOwner = 'old' | 'new' | 'none'

let phase: Phase = 'idle'
let diskOwner: DiskOwner = 'old'
let oldOwnerStopped = false
let leaseDirExists = true
let snapshotTampered = false

let childCompleted = false
let parentCompleted = false

let contextActive = false
let inFlightOps = 0
let callbackFailed = false

/** 外部事件：原持有进程及其所有封存 scope 彻底退出。 */
export function stopOldOwner() {
  if (phase !== 'idle' || oldOwnerStopped) {
    return
  }
  oldOwnerStopped = true
}

/** 外部事件：磁盘上的租约快照被意外修改或破坏。 */
export function tamperSnapshot() {
  if (snapshotTampered || !leaseDirExists) {
    return
  }
  snapshotTampered = true
}

/** 对应 `recoverMachineE2ELease` 接管阶段：校验快照匹配且旧持有者已停止，写审计日志并切换为新持有者。 */
export function adoptStoppedLease() {
  if (phase !== 'idle' || !oldOwnerStopped || !leaseDirExists || snapshotTampered) {
    return
  }
  diskOwner = 'new'
  phase = 'recoveringChild'
  contextActive = true
  callbackFailed = false
}

/** 在活跃恢复回调内同步登记一个领域操作（`withMachineE2ELeaseRecoveryOperation`）。 */
export function startRecoveryOperation() {
  if (!contextActive || inFlightOps >= 2) {
    return
  }
  inFlightOps += 1
}

/**
 * 已登记的在途领域操作完成。
 * @fair
 */
export function finishRecoveryOperation() {
  if (inFlightOps === 0) {
    return
  }
  inFlightOps -= 1
}

/**
 * `recoverScope(child)` 回调结束（正常返回或抛错）：在 `finally` 中关闭 `contextActive` 并进入排空检查。
 * @fair
 */
export function finishChildCallback(failed: boolean) {
  if (phase !== 'recoveringChild' || !contextActive) {
    return
  }
  contextActive = false
  callbackFailed = failed
  phase = 'drainingChild'
}

/**
 * 排空 `child` 回调遗留的在途操作并决定是否落盘标记 `childCompleted`。
 * @fair
 */
export function settleChildScope() {
  if (phase !== 'drainingChild' || inFlightOps > 0) {
    return
  }
  if (callbackFailed || snapshotTampered) {
    phase = 'failed'
    return
  }
  childCompleted = true
  phase = 'recoveringParent'
  contextActive = true
  callbackFailed = false
}

/**
 * 若回调结束时仍有未等待的在途操作（`unfinished.length > 0`），必须先等全部在途操作结束再标记恢复失败且不完成 scope。
 * 这里通过额外分支建模“回调虽未抛错但漏等了在途操作”的情形。
 * @fair
 */
export function finishChildCallbackWithLeakedOps() {
  if (phase !== 'recoveringChild' || !contextActive || inFlightOps === 0) {
    return
  }
  contextActive = false
  callbackFailed = true
  phase = 'drainingChild'
}

/**
 * `recoverScope(parent)` 回调结束（正常返回或抛错）。
 * @fair
 */
export function finishParentCallback(failed: boolean) {
  if (phase !== 'recoveringParent' || !contextActive) {
    return
  }
  contextActive = false
  callbackFailed = failed
  phase = 'drainingParent'
}

/**
 * `recoverScope(parent)` 回调漏等在途操作，触发排空后报错保留未完成 scope。
 * @fair
 */
export function finishParentCallbackWithLeakedOps() {
  if (phase !== 'recoveringParent' || !contextActive || inFlightOps === 0) {
    return
  }
  contextActive = false
  callbackFailed = true
  phase = 'drainingParent'
}

/**
 * 排空 `parent` 在途操作并决定是否落盘标记 `parentCompleted`。
 * @fair
 */
export function settleParentScope() {
  if (phase !== 'drainingParent' || inFlightOps > 0) {
    return
  }
  if (callbackFailed || snapshotTampered) {
    phase = 'failed'
    return
  }
  parentCompleted = true
  phase = 'releasing'
}

/**
 * 对应 `lease.release()`：校验快照未篡改且所有 scope 均已完成，然后删除租约目录。
 * @fair
 */
export function releaseRecoveredLease() {
  if (phase !== 'releasing') {
    return
  }
  if (snapshotTampered || !childCompleted || !parentCompleted) {
    phase = 'failed'
    return
  }
  leaseDirExists = false
  diskOwner = 'none'
  phase = 'released'
}

/** 不变量：必须按后代优先顺序恢复，`child` 未完成前 `parent` 绝不会完成。 */
export function descendantOrderEnforced() {
  if (parentCompleted) {
    return childCompleted
  }
  return true
}

/** 不变量：只要存在未完成 scope，租约目录绝不会被删除。 */
export function neverReleaseWithIncompleteScope() {
  if (!childCompleted || !parentCompleted) {
    return leaseDirExists
  }
  return true
}

/** 不变量：磁盘持有者（`diskOwner`）与恢复阶段严格一致。 */
export function diskOwnerMatchesPhase() {
  if (phase === 'idle') {
    return diskOwner === 'old' && leaseDirExists
  }
  if (phase === 'released') {
    return diskOwner === 'none' && !leaseDirExists
  }
  return diskOwner === 'new' && leaseDirExists
}

/** 不变量：只有在回调执行阶段（`recoveringChild` / `recoveringParent`）才允许 `contextActive` 为真。 */
export function contextActiveOnlyDuringCallback() {
  if (contextActive) {
    return phase === 'recoveringChild' || phase === 'recoveringParent'
  }
  return true
}

/** 不变量：恢复终结（`released` 或 `failed`）时，绝不能残留活跃上下文或在途操作。 */
export function terminalStateHasNoActiveContextOrOps() {
  if (phase === 'released' || phase === 'failed') {
    return !contextActive && inFlightOps === 0
  }
  return true
}

/**
 * 步进属性：若快照已被篡改，绝不会新完成任何 scope 或删除租约目录。
 * @always
 */
export function tamperedSnapshotBlocksCompletionAndRelease(before: {
  snapshotTampered: boolean
  childCompleted: boolean
  parentCompleted: boolean
  leaseDirExists: boolean
}) {
  if (before.snapshotTampered) {
    return childCompleted === before.childCompleted
      && parentCompleted === before.parentCompleted
      && leaseDirExists === before.leaseDirExists
  }
  return true
}

function _isRecoveryTerminated() {
  return phase === 'released' || phase === 'failed'
}

/**
 * 活性属性：一旦接管启动恢复，在公平调度下最终必收敛到 `released` 或 `failed`。
 * @leadsTo _isRecoveryTerminated
 */
export function recoveryEventuallyTerminates() {
  return phase !== 'idle' && phase !== 'released' && phase !== 'failed'
}
