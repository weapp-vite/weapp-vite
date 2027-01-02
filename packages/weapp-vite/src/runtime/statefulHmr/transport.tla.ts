/**
 * `StatefulHmrTransport` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/statefulHmr/transport.ts`
 *
 * 模型边界（有限状态空间）：
 * - 最多 2 代构建（`buildId`: 1 | 2），2 个客户端会话（`c1`、`c2`）
 * - 每代构建最多 2 个增量补丁（`hostVersion`: 0..2），1 个并发 `pull` 通道
 * - 覆盖客户端注册替换、旧会话/旧构建拒绝确认、`publishUpdate` 写盘期间的 `inFlight` 保护、
 *   `pull` 的 `release` 先于 `payload-executed` 到达、全量提交清空在途交付、
 *   以及 `retire()` 后 classic 重载交接仅允许新鲜且已加载首屏的会话确认。
 * - 通知和载荷通过预登记的 `__weapp_vite_hmr/update.js` 交付；模型不描述文件字节或宿主模块缓存。
 */

import { TLA } from 'tla'

type SessionId = 'none' | 'c1' | 'c2'
type ClientId = 'c1' | 'c2'
type BuildId = 1 | 2
type PullState = 'none' | 'publishing' | 'awaitingExec'

let buildId: BuildId = 1
let activeSession: SessionId = 'none'
let pageSession: SessionId = 'none'
let c1Retired = false
let c2Retired = false

let closed = false
let retired = false
let suspended = false

let hostVersion = 0
let inFlightTargetVersion = 0
let publishedVersion = 0
let clientExecutedVersion = 0
let pendingExecutions = 0
let initialReady = false

let pullState: PullState = 'none'
let pullSession: SessionId = 'none'
let pullExecuted = false
let pullReleased = false

let classicReloadConfirmed = false
let classicReloadConfirmedByFreshPage = false

function isSessionRetired(session: ClientId) {
  return session === 'c1' ? c1Retired : c2Retired
}

function isCurrentClient(session: ClientId, build: BuildId) {
  return !closed && !retired && !suspended && build === buildId && session === activeSession
}

function clearPull() {
  pullState = 'none'
  pullSession = 'none'
  pullExecuted = false
  pullReleased = false
}

function cancelDeliveries() {
  suspended = true
  pendingExecutions = 0
  clearPull()
  inFlightTargetVersion = 0
  publishedVersion = 0
  clientExecutedVersion = 0
}

/** 宿主产生一个新的增量补丁（`addDelta`），在当前构建内最多推进到版本 2。 */
export function addDelta() {
  if (closed || retired || suspended || hostVersion >= 2) {
    return
  }
  hostVersion += 1
  pendingExecutions += 1
}

/** 客户端提交 `register`：处理正常注册、会话替换，以及退役态下的 classic 重载交接确认。 */
export function clientRegister(session: ClientId, build: BuildId, pageLoaded: boolean) {
  if (closed) {
    return
  }
  if (retired) {
    const hasLoadedPage = pageSession !== 'none' && pageSession === activeSession
    if (hasLoadedPage && build === buildId && session !== activeSession && !isSessionRetired(session) && pageLoaded) {
      classicReloadConfirmed = true
      classicReloadConfirmedByFreshPage = true
    }
    return
  }
  if (suspended || build !== buildId || isSessionRetired(session)) {
    return
  }
  if (activeSession !== session) {
    if (activeSession === 'c1') {
      c1Retired = true
    }
    else if (activeSession === 'c2') {
      c2Retired = true
    }
    activeSession = session
    clientExecutedVersion = 0
    initialReady = false
    clearPull()
  }
  if (pageLoaded) {
    initialReady = true
    pageSession = session
  }
}

/** 活跃客户端发起 `poll` 并触发尚未发布增量的批次写盘（与 `pull` 共用串行 `publicationChain`）。 */
export function startPublishBatch() {
  if (closed || retired || suspended || activeSession === 'none') {
    return
  }
  if (inFlightTargetVersion > 0 || pullState === 'publishing' || publishedVersion >= hostVersion) {
    return
  }
  inFlightTargetVersion = hostVersion
}

/**
 * 批次写盘完成：仅在客户端与构建仍有效时推进 `publishedVersion`；写盘失败时回退 `inFlight`。
 */
export function finishPublishBatch(ok: boolean) {
  if (inFlightTargetVersion === 0) {
    return
  }
  const target = inFlightTargetVersion
  inFlightTargetVersion = 0
  if (!ok || closed || retired || suspended || activeSession === 'none') {
    return
  }
  if (target > publishedVersion) {
    publishedVersion = target
  }
}

/** 客户端发送 `ack` 确认已执行到指定版本：旧构建、已退役会话、超前于 `publishedVersion` 的确认均被拒绝。 */
export function clientAck(session: ClientId, build: BuildId, version: 1 | 2) {
  if (closed || retired) {
    return
  }
  if (!isCurrentClient(session, build)) {
    return
  }
  // 写盘尚未完成（version > publishedVersion）时返回 202 publishing，不推进已执行版本。
  if (version > publishedVersion) {
    return
  }
  if (version > clientExecutedVersion) {
    const delta = version - clientExecutedVersion
    pendingExecutions = pendingExecutions >= delta ? pendingExecutions - delta : 0
    clientExecutedVersion = version
  }
}

/** 活跃客户端发起按需拉取（`pull`，与批次写盘共用串行 `publicationChain`）。 */
export function startPull(session: ClientId, build: BuildId) {
  if (!isCurrentClient(session, build) || pullState !== 'none' || inFlightTargetVersion > 0) {
    return
  }
  pullState = 'publishing'
  pullSession = session
  pullExecuted = false
  pullReleased = false
}

/**
 * 拉取载荷写盘完成，进入等待客户端执行确认与释放阶段。
 */
export function finishPullPublish() {
  if (pullState !== 'publishing') {
    return
  }
  if (closed || retired || suspended || pullSession !== activeSession) {
    clearPull()
    return
  }
  pullState = 'awaitingExec'
}

/** 客户端回报拉取结果（`payload-executed` / `payload-failed` / `release`），支持 `release` 先于 `executed` 到达。 */
export function reportPullEvent(action: 'executed' | 'failed' | 'release') {
  if (pullState !== 'awaitingExec' || pullSession !== activeSession) {
    return
  }
  if (action === 'failed' && !pullExecuted) {
    clearPull()
    return
  }
  if (action === 'executed') {
    pullExecuted = true
  }
  else if (action === 'release') {
    pullReleased = true
  }
  if (pullExecuted && pullReleased) {
    clearPull()
  }
}

/** 宿主提交全量构建（`commitFullBuild`）：清空在途交付并切到下一代 `buildId`。 */
export function commitNextFullBuild() {
  if (closed || retired || buildId >= 2) {
    return
  }
  cancelDeliveries()
  buildId = 2
  activeSession = 'none'
  pageSession = 'none'
  c1Retired = false
  c2Retired = false
  hostVersion = 0
  initialReady = false
  suspended = false
}

/** 触发回退 classic 时的退役（`retire`）：取消在途交付并进入等待新客户端首屏确认阶段。 */
export function retireTransport() {
  if (closed || retired) {
    return
  }
  retired = true
  cancelDeliveries()
}

/** 关闭传输层（`close`）：取消全部在途交付并终止后续注册。 */
export function closeTransport() {
  if (closed) {
    return
  }
  closed = true
  cancelDeliveries()
}

/** 不变量：已执行版本永不超过已发布版本，已发布版本永不超过宿主版本。 */
export function versionOrderingInvariant() {
  return clientExecutedVersion <= publishedVersion && publishedVersion <= hostVersion
}

/**
 * 步进属性：无活跃会话、已暂停、已退役或已关闭状态下，已执行版本绝不推进。
 */
function inactiveOrTerminalNeverAdvancesExecution(before: {
  closed: boolean
  retired: boolean
  suspended: boolean
  activeSession: SessionId
  clientExecutedVersion: number
}) {
  if (before.closed || before.retired || before.suspended || before.activeSession === 'none') {
    return clientExecutedVersion <= before.clientExecutedVersion
  }
  return true
}

/** 不变量：活跃会话绝不会同时处于已退役集合中。 */
export function activeSessionNeverRetired() {
  return (activeSession !== 'c1' || !c1Retired) && (activeSession !== 'c2' || !c2Retired)
}

/** 不变量：classic 重载确认只允许在退役后由新鲜且已加载首屏的会话完成。 */
export function classicReloadOnlyConfirmedByFreshLoadedSession() {
  return !classicReloadConfirmed || (retired && classicReloadConfirmedByFreshPage)
}

/** 不变量：关闭或退役后不存在残留的在途执行账本、写盘或 pull 状态。 */
export function closedOrRetiredHasNoPendingDeliveries() {
  if (!closed && !retired) {
    return true
  }
  return pendingExecutions === 0 && inFlightTargetVersion === 0 && pullState === 'none'
}

/** 不变量：`pull` 一旦同时收到 `executed` 与 `release`，必须立即从账本清理。 */
export function completedAndReleasedPullIsCleared() {
  return !(pullExecuted && pullReleased && pullState !== 'none')
}

/** 不变量：`initialReady` 仅在存在有效活跃会话或退役保留交接上下文时成立（全量提交后必重置）。 */
export function initialReadyResetOnNoSession() {
  return activeSession !== 'none' || !initialReady
}

/** 不变量：批次写盘与 pull 写盘共用 `publicationChain`，绝不会并发覆盖 `update.js`。 */
export function publicationChainSerialized() {
  return !(inFlightTargetVersion > 0 && pullState === 'publishing')
}

/**
 * 步进属性：`retired` 与 `closed` 状态单调不可逆。
 */
function terminalFlagsAreMonotonic(before: { retired: boolean, closed: boolean }) {
  if (before.retired && !retired) {
    return false
  }
  if (before.closed && !closed) {
    return false
  }
  return true
}

function _isBatchPublishIdle() {
  return inFlightTargetVersion === 0
}

/**
 * 活性属性：已启动的批次写盘在公平调度下最终必结束。
 */
function batchPublishEventuallyFinishes() {
  return inFlightTargetVersion > 0
}

function _isPullPublishIdle() {
  return pullState !== 'publishing'
}

/**
 * 活性属性：已启动的 pull 写盘在公平调度下最终必结束。
 */
function pullPublishEventuallyFinishes() {
  return pullState === 'publishing'
}

TLA.fair(finishPublishBatch)
TLA.fair(finishPullPublish)
TLA.always(before => inactiveOrTerminalNeverAdvancesExecution(before))
TLA.always(before => terminalFlagsAreMonotonic(before))
TLA.leadsTo(batchPublishEventuallyFinishes, _isBatchPublishIdle)
TLA.leadsTo(pullPublishEventuallyFinishes, _isPullPublishIdle)
