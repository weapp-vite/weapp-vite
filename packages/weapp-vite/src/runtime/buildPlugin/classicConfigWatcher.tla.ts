/**
 * `createClassicConfigWatcher` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/buildPlugin/classicConfigWatcher.ts`
 *
 * 模型边界（有限状态空间）：
 * - 单份配置文件版本 `diskVersion`（0..2），最多模拟 2 次保存
 * - 支持独立 `fileWatcher` 与宿主 `nativeWatch` 桥接切换、`prepareDependencies()` 启动窗口指纹核对、
 *   `registration.ready` 异步等待、`reload()` 合并加载循环、`ready` 后异常保留及 `close()` 竞争。
 */

import { TLA } from 'tla'

type WatchBackend = 'none' | 'file' | 'native'
type RegistrationState = 'none' | 'waiting' | 'closed'
type ReloadPhase = 'idle' | 'loading' | 'updatingDeps'
type CloseState = 'idle' | 'closing' | 'settled'

let diskVersion = 0
let preparedVersion = -1
let startupWindowDirty = false

let revision = 0
let loadedRevision = 0

let watchedBackend: WatchBackend = 'file'
let watcherReady = false
let registrationState: RegistrationState = 'none'

let reloadPhase: ReloadPhase = 'idle'
let reloadObservedRevision = 0

let listenerSubscribed = false
let notifyCount = 0

let runtimeErrorRecorded = false
let closeReportedError = false

let closed = false
let closeState: CloseState = 'idle'

function bumpRevisionAndNotify() {
  if (closed || revision >= 3) {
    return
  }
  revision += 1
  if (listenerSubscribed) {
    notifyCount += 1
  }
}

/** 独立 `fileWatcher` 就绪。 */
export function markFileWatcherReady() {
  if (closed || watchedBackend !== 'file' || watcherReady) {
    return
  }
  watcherReady = true
}

/** 磁盘上的配置文件发生保存：若当前处于已监听状态则实时推进 `revision`，否则留在磁盘待启动窗口指纹核对补齐。 */
export function saveConfigOnDisk() {
  if (diskVersion >= 2) {
    return
  }
  diskVersion += 1
  if (preparedVersion >= 0 && watchedBackend === 'none') {
    startupWindowDirty = true
  }
  if (!closed && watchedBackend !== 'none') {
    bumpRevisionAndNotify()
  }
}

/** `prepareDependencies()` 在 provider 创建前记录磁盘指纹，并进入切换到 `nativeWatch` 的启动窗口。 */
export function prepareForNativeHandoff() {
  if (closed || watchedBackend !== 'file' || preparedVersion >= 0) {
    return
  }
  preparedVersion = diskVersion
  watchedBackend = 'none'
  watcherReady = false
}

/** `updateDependencies()` 切入宿主 `nativeWatch` 并创建异步注册门禁 `registration`。 */
export function startNativeRegistration() {
  if (closed || watchedBackend !== 'none' || registrationState !== 'none') {
    return
  }
  registrationState = 'waiting'
}

/**
 * 宿主 `registration.ready` 完成并释放注册句柄；若启动窗口内磁盘指纹已变化则补齐 `revision`。
 */
export function finishNativeRegistration() {
  if (registrationState !== 'waiting') {
    return
  }
  registrationState = 'closed'
  if (closed) {
    return
  }
  watchedBackend = 'native'
  watcherReady = true
  if (preparedVersion >= 0) {
    const changedDuringStartup = diskVersion !== preparedVersion
    preparedVersion = -1
    if (changedDuringStartup) {
      bumpRevisionAndNotify()
    }
  }
}

/** 订阅配置变更通知（`subscribe`）。 */
export function subscribeConfigChanges() {
  if (closed || listenerSubscribed) {
    return
  }
  listenerSubscribed = true
}

/** `reload()` 开始一轮配置加载并记录当前 `observedRevision`。 */
export function startReload() {
  if (closed || reloadPhase !== 'idle' || revision === loadedRevision) {
    return
  }
  reloadObservedRevision = revision
  reloadPhase = 'loading'
}

/**
 * `reload()` 完成 `await load()`，进入 `updateDependencies()` 阶段。
 */
export function finishReloadLoad() {
  if (reloadPhase !== 'loading') {
    return
  }
  if (closed) {
    reloadPhase = 'idle'
    return
  }
  reloadPhase = 'updatingDeps'
}

/**
 * `reload()` 完成依赖更新：若期间无新保存则提交 `loadedRevision` 并返回；否则继续合并重读。
 */
export function finishReloadUpdateDeps() {
  if (reloadPhase !== 'updatingDeps') {
    return
  }
  if (closed) {
    reloadPhase = 'idle'
    return
  }
  if (reloadObservedRevision === revision) {
    loadedRevision = reloadObservedRevision
    reloadPhase = 'idle'
  }
  else {
    reloadObservedRevision = revision
    reloadPhase = 'loading'
  }
}

/** `ready` 之后监听层抛出运行期错误，记入 `failures` 以在关闭时上报。 */
export function emitRuntimeWatcherError() {
  if (closed || !watcherReady || runtimeErrorRecorded) {
    return
  }
  runtimeErrorRecorded = true
}

/** 调用 `close()` 停止配置监听并清除订阅。 */
export function callClose() {
  if (closeState !== 'idle') {
    return
  }
  closed = true
  listenerSubscribed = false
  watchedBackend = 'none'
  closeState = 'closing'
}

/**
 * 完成底层 watcher 关闭并收敛关闭状态。
 */
export function finishClose() {
  if (closeState !== 'closing' || registrationState === 'waiting') {
    return
  }
  closeReportedError = runtimeErrorRecorded
  closeState = 'settled'
}

/**
 * 步进属性：进入 `closed` 后不再推进 `revision`，也不再向监听者派发通知。
 */
function revisionAndNotificationsFrozenAfterClose(before: {
  closed: boolean
  revision: number
  notifyCount: number
}) {
  if (before.closed) {
    return revision === before.revision && notifyCount === before.notifyCount
  }
  return true
}

/** 不变量：已加载版本号永远不超过已观测修订号。 */
export function loadedRevisionNeverExceedsRevision() {
  return loadedRevision <= revision
}

/** 不变量：启动窗口期内发生过保存时，原生注册完成并核对指纹后必须推进过 `revision`。 */
export function startupWindowSaveNotLost() {
  if (watchedBackend === 'native' && preparedVersion === -1 && startupWindowDirty) {
    return revision > 0
  }
  return true
}

/** 不变量：关闭收敛后不再持有活跃监听后端、注册等待句柄或遗漏运行期错误。 */
export function settledCloseIsCleanAndPreservesErrors() {
  if (closeState !== 'settled') {
    return true
  }
  return (
    watchedBackend === 'none'
    && registrationState !== 'waiting'
    && !listenerSubscribed
    && (!runtimeErrorRecorded || closeReportedError)
  )
}

function _isReloadIdle() {
  return reloadPhase === 'idle'
}

/**
 * 活性属性：一旦进入 `reload()` 循环，在有限保存与公平调度下最终必收敛回 `idle`。
 */
function reloadEventuallyFinishes() {
  return reloadPhase !== 'idle'
}

function _isCloseSettled() {
  return closeState === 'settled'
}

/**
 * 活性属性：一旦调用 `close()`，最终必收敛到 `settled`。
 */
function closeEventuallySettles() {
  return closeState === 'closing'
}

TLA.fair(finishNativeRegistration)
TLA.fair(finishReloadLoad)
TLA.fair(finishReloadUpdateDeps)
TLA.fair(finishClose)
TLA.always(before => revisionAndNotificationsFrozenAfterClose(before))
TLA.leadsTo(reloadEventuallyFinishes, _isReloadIdle)
TLA.leadsTo(closeEventuallySettles, _isCloseSettled)
