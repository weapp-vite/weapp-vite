/**
 * `Connection`（自动化协议 WebSocket RPC 连接、在途请求与释放重试）的实验性 TLA-ts 模型。
 *
 * 对应源码：
 * - `packages/miniprogram-automator/src/Connection.ts`
 *
 * 模型边界（有限状态空间）：
 * - 最多 2 个并发 RPC 请求（`r1`、`r2`），每个请求可经响应、超时、同步发送异常或连接关闭终结
 * - 建模 `send()`、`onMessage()`、请求超时、对端 `onClose()` 与两阶段 `dispose()`
 *   （`cleanupComponentCallers` -> `closeTransport` -> `transport.close()`，失败清空 `disposing` 允许重试）
 * - 验证单请求至多终结一次、`'close'` 事件至多触发一次、关闭后拒绝新请求且无残留待决回调/定时器、
 *   以及 `dispose()` 过程最终必收敛。
 */

import { TLA } from 'tla'

type ReqId = 'r1' | 'r2'
type ReqState = 'none' | 'pending' | 'settled'
type DisposePhase = 'idle' | 'cleaningCallers' | 'closingTransport' | 'settled'

let disposed = false
let listenersAttached = true
let transportClosed = false
let closeEventEmits = 0

let r1State: ReqState = 'none'
let r1Settles = 0

let r2State: ReqState = 'none'
let r2Settles = 0

let hasComponentCallers = true
let disposePhase: DisposePhase = 'idle'

function getReqState(id: ReqId): ReqState {
  return id === 'r1' ? r1State : r2State
}

function settleReq(id: ReqId) {
  if (id === 'r1') {
    r1State = 'settled'
    r1Settles += 1
  }
  else {
    r2State = 'settled'
    r2Settles += 1
  }
}

function runOnClose() {
  if (disposed) {
    return
  }
  disposed = true
  if (r1State === 'pending') {
    settleReq('r1')
  }
  if (r2State === 'pending') {
    settleReq('r2')
  }
  closeEventEmits += 1
}

/** 发送一条 RPC 请求（`send`）：连接已释放时立即拒绝；底层同步抛错时清理回调并拒绝。 */
export function sendRequest(id: ReqId, transportThrows: boolean) {
  if (getReqState(id) !== 'none') {
    return
  }
  if (disposed || transportThrows) {
    settleReq(id)
    return
  }
  if (id === 'r1') {
    r1State = 'pending'
  }
  else {
    r2State = 'pending'
  }
}

/** 收到对端响应（`onMessage`）：仅在监听器仍挂载且请求仍在途时清理定时器并终结请求。 */
export function receiveResponse(id: ReqId) {
  if (!listenersAttached || getReqState(id) !== 'pending') {
    return
  }
  settleReq(id)
}

/** 单个在途请求超时触发：从 `callbacks` 删除并拒绝。 */
export function triggerRequestTimeout(id: ReqId) {
  if (getReqState(id) !== 'pending') {
    return
  }
  settleReq(id)
}

/** 底层 WebSocket 对端断开（`transport` 触发 `close` 事件）。 */
export function peerDisconnect() {
  if (!listenersAttached || disposed) {
    return
  }
  runOnClose()
}

/** 调用 `dispose()`：幂等复用在途 `disposing`；有组件 caller 时先清理 caller 再关闭传输层。 */
export function callDispose() {
  if (disposePhase !== 'idle') {
    return
  }
  if (hasComponentCallers) {
    disposePhase = 'cleaningCallers'
  }
  else {
    runOnClose()
    listenersAttached = false
    disposePhase = 'closingTransport'
  }
}

/**
 * `cleanupComponentCallers()` 结束：成功则进入 `closeTransport`，失败则清空 `disposing` 允许重试。
 */
export function finishCleanupCallers(ok: boolean) {
  if (disposePhase !== 'cleaningCallers') {
    return
  }
  if (!ok) {
    disposePhase = 'idle'
    return
  }
  hasComponentCallers = false
  runOnClose()
  listenersAttached = false
  disposePhase = 'closingTransport'
}

/**
 * `transport.close()` 结束：成功则收敛为 `settled`，失败则清空 `disposing` 允许重试（已关闭态不回退）。
 */
export function finishTransportClose(ok: boolean) {
  if (disposePhase !== 'closingTransport') {
    return
  }
  if (!ok) {
    disposePhase = 'idle'
    return
  }
  transportClosed = true
  disposePhase = 'settled'
}

/** 不变量：每条 RPC 请求（无论响应、超时、抛错或断线交错）至多终结一次。 */
export function eachRequestSettledAtMostOnce() {
  return r1Settles <= 1 && r2Settles <= 1
}

/** 不变量：`'close'` 事件至多触发一次（即使对端断线与 `dispose()` 重试交错）。 */
export function closeEventEmittedAtMostOnce() {
  return closeEventEmits <= 1
}

/** 不变量：一旦 `disposed` 为真，不存在任何残留的在途回调或超时器。 */
export function disposedHasNoPendingRequests() {
  if (!disposed) {
    return true
  }
  return r1State !== 'pending' && r2State !== 'pending'
}

/** 不变量：`dispose()` 收敛为 `settled` 时，连接已关闭、监听器已解绑、传输层已关闭且无残留请求。 */
export function settledDisposeIsClean() {
  if (disposePhase !== 'settled') {
    return true
  }
  return (
    disposed
    && !listenersAttached
    && transportClosed
    && !hasComponentCallers
    && r1State !== 'pending'
    && r2State !== 'pending'
  )
}

/**
 * 步进属性：进入 `disposed` 后状态不可逆，且不再接受新请求进入 `pending`。
 */
function disposedIsMonotonicAndBlocksNewPending(before: { disposed: boolean }) {
  if (before.disposed) {
    return disposed && r1State !== 'pending' && r2State !== 'pending'
  }
  return true
}

function _isDisposeStepDone() {
  return disposePhase === 'idle' || disposePhase === 'settled'
}

/**
 * 活性属性：每次启动 `dispose()` 后，在公平调度下最终必结束当次调用（收敛或返回失败以便重试）。
 */
function disposeStepEventuallyCompletes() {
  return disposePhase === 'cleaningCallers' || disposePhase === 'closingTransport'
}

TLA.fair(finishCleanupCallers)
TLA.fair(finishTransportClose)
TLA.always(before => disposedIsMonotonicAndBlocksNewPending(before))
TLA.leadsTo(disposeStepEventuallyCompletes, _isDisposeStepDone)
