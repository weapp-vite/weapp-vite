/**
 * `RuntimeSessionManager` 会话挂载、共享引用计数与关闭清理的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/mcp/src/server/runtime/shared.ts`
 *
 * 模型边界（有限状态空间）：
 * - 单 `sessionKey` 下 `withMiniProgram`、`close` 与 `dispose` 的状态流转
 * - 共享连接代际（`gen1` / `gen2`）、共享引用计数（`sharedRefCount`）、
 *   事件监听绑定（`listenersBound`）、`attachedSessions` 与 `ownedSessions` 归属
 * - 验证：引用计数永不为负、空闲且无挂载时引用计数归零、事件监听与挂载会话一致、
 *   `dispose()` 完整清理挂载与自有会话，以及每次操作最终都能回到空闲态。
 */

import { TLA } from 'tla'

type SessionGen = 'none' | 'gen1' | 'gen2'
type OpPhase = 'idle' | 'acquired' | 'running' | 'closing' | 'disposing'

let opPhase: OpPhase = 'idle'
let sharedSession: SessionGen = 'none'
let sharedRefCount = 0
let sharedCloseRequested = false

let attachedSession: SessionGen = 'none'
let attachedReleased = false
let ownedSession: SessionGen = 'none'
let listenersBound = false

let nextGen: 'gen1' | 'gen2' = 'gen1'

/**
 * 对应 `withMiniProgram` 进入 `withRuntimeLease` 并完成 `acquireSharedMiniProgram`。
 * 若已有条目处于 `closeRequested`（上次关闭失败待重试），`acquireSharedMiniProgram` 会先完成关闭再创建新代际会话。
 */
export function startWithMiniProgram() {
  if (opPhase !== 'idle') {
    return
  }
  if (sharedSession !== 'none' && sharedCloseRequested) {
    sharedSession = 'none'
    sharedRefCount = 0
    sharedCloseRequested = false
  }
  if (sharedSession === 'none') {
    sharedSession = nextGen
    nextGen = nextGen === 'gen1' ? 'gen2' : 'gen1'
    ownedSession = sharedSession
  }
  sharedRefCount += 1
  opPhase = 'acquired'
}

/**
 * 对应 `withMiniProgram` 内调用 `attach(sessionKey, miniProgram)`：
 * 若已挂载相同实例则复用；否则先 `detach` 旧实例，再 `retainSharedMiniProgram` 并绑定监听。
 */
export function attachAndRun() {
  if (opPhase !== 'acquired' || sharedSession === 'none') {
    return
  }
  if (attachedSession !== sharedSession) {
    if (attachedSession !== 'none') {
      listenersBound = false
      if (!attachedReleased && sharedRefCount > 0) {
        sharedRefCount -= 1
      }
      attachedSession = 'none'
      attachedReleased = false
    }
    sharedRefCount += 1
    listenersBound = true
    attachedSession = sharedSession
    attachedReleased = false
  }
  opPhase = 'running'
}

/**
 * 对应 `runner(miniProgram)` 结束（成功或抛错）后，`withMiniProgram` 无条件执行 `releaseSharedMiniProgram`。
 */
export function finishWithMiniProgram() {
  if (opPhase !== 'running') {
    return
  }
  if (sharedRefCount > 0) {
    sharedRefCount -= 1
  }
  if (sharedRefCount === 0) {
    sharedSession = 'none'
  }
  opPhase = 'idle'
}

/** 对应 `manager.close(input)`：进入 `withRuntimeLease` 准备 `detach` 并关闭共享连接。 */
export function startCloseSession() {
  if (opPhase !== 'idle') {
    return
  }
  opPhase = 'closing'
}

/**
 * 对应 `detach(sessionKey)` 在 `releaseSharedMiniProgramByKey` 阶段失败的异常路径：
 * 先解绑监听并置 `attached.released = true`，且底层共享条目进入 `closeRequested = true`（仅允许重试关闭，不再复用），
 * 不删除 `attachedSessions` 条目，以便后续重试走 `closeOwnedSharedMiniProgram` 而不重复扣减引用计数。
 */
export function failCloseDuringDetach() {
  if (opPhase !== 'closing' || attachedSession === 'none' || attachedReleased) {
    return
  }
  listenersBound = false
  attachedReleased = true
  if (sharedRefCount > 0) {
    sharedRefCount -= 1
  }
  if (sharedSession !== 'none' && sharedRefCount === 0) {
    sharedCloseRequested = true
  }
  opPhase = 'idle'
}

/**
 * 对应 `manager.close(input)` 完成 `detach(sessionKey)` 与 `closeSharedMiniProgram(...)`。
 */
export function finishCloseSession() {
  if (opPhase !== 'closing') {
    return
  }
  if (attachedSession !== 'none') {
    listenersBound = false
    if (!attachedReleased && sharedRefCount > 0) {
      sharedRefCount -= 1
    }
    attachedSession = 'none'
    attachedReleased = false
  }
  sharedRefCount = 0
  sharedSession = 'none'
  sharedCloseRequested = false
  ownedSession = 'none'
  opPhase = 'idle'
}

/** 对应 `manager.dispose()`：进入退出清理阶段。 */
export function startDispose() {
  if (opPhase !== 'idle') {
    return
  }
  opPhase = 'disposing'
}

/**
 * 对应 `manager.dispose()` 完成 `detach` 所有挂载会话并关闭所有 `ownedSessions`。
 */
export function finishDispose() {
  if (opPhase !== 'disposing') {
    return
  }
  if (attachedSession !== 'none') {
    listenersBound = false
    if (!attachedReleased && sharedRefCount > 0) {
      sharedRefCount -= 1
    }
    attachedSession = 'none'
    attachedReleased = false
  }
  if (ownedSession !== 'none') {
    if (sharedSession === ownedSession) {
      sharedSession = 'none'
      sharedRefCount = 0
      sharedCloseRequested = false
    }
    ownedSession = 'none'
  }
  opPhase = 'idle'
}

/** 不变量：共享引用计数永不为负。 */
export function refCountNonNegative() {
  return sharedRefCount >= 0
}

/** 不变量：事件监听仅在存在活跃挂载且尚未标记 `attachedReleased` 时保持绑定。 */
export function listenersMatchAttachedSession() {
  return listenersBound === (attachedSession !== 'none' && !attachedReleased)
}

/** 不变量：空闲状态下，若已无未释放的挂载会话，则共享引用计数必须归零。 */
export function noLeakedRefCountWhenIdleAndDetached() {
  if (opPhase === 'idle' && (attachedSession === 'none' || attachedReleased)) {
    return sharedRefCount === 0
  }
  return true
}

/** 不变量：处于 `running` 阶段时，当前共享会话必须已挂载、监听已绑定且持有至少 2 个引用（调用方 + 挂载保留）。 */
export function runningSessionIsAttachedAndRetained() {
  if (opPhase === 'running') {
    return sharedSession !== 'none'
      && attachedSession === sharedSession
      && !attachedReleased
      && listenersBound
      && sharedRefCount >= 2
  }
  return true
}

function _isManagerIdle() {
  return opPhase === 'idle'
}

/**
 * 活性属性：任何正在进行的会话调用、关闭或销毁最终必回到空闲态。
 */
function operationsEventuallyReturnIdle() {
  return opPhase !== 'idle'
}

TLA.fair(attachAndRun)
TLA.fair(finishWithMiniProgram)
TLA.fair(finishCloseSession)
TLA.fair(finishDispose)
TLA.leadsTo(operationsEventuallyReturnIdle, _isManagerIdle)
