/**
 * `addHostWatchTargets` / `releaseHostWatchTargets` 的实验性 TLA-ts 形式化模型。
 *
 * 对应源码：
 * - `packages/weapp-vite/src/runtime/watch/nativeWatch.ts`
 *
 * 模型边界（有限状态空间）：
 * - 1 组存在父子包含关系的目录：`parent` 与 `child`（`isPathInside(parent, child) === true`）
 * - 2 个插件持有者（`a`、`b`）与 1 个宿主保护持有者（`host`）
 * - 覆盖共享借用、父子重叠释放保护、Chokidar `released` 集合恢复、
 *   `hostOwner` 保护宿主原有监听不被插件 `unwatch`，以及 `unlinkDir` 清理与监听器回收。
 */

type PluginOwner = 'a' | 'b'
type WatchTarget = 'parent' | 'child'

let parentHostProtected = false
let parentUnlinked = false

let parentWatched = false
let childWatched = false
let parentReleased = false
let childReleased = false
let unlinkListenerAttached = false

let parentOwnerHost = false
let parentOwnerA = false
let parentOwnerB = false

let childOwnerHost = false
let childOwnerA = false
let childOwnerB = false

function hasParentOwner() {
  return parentOwnerHost || parentOwnerA || parentOwnerB
}

function hasChildOwner() {
  return childOwnerHost || childOwnerA || childOwnerB
}

function setParentPluginOwner(owner: PluginOwner, value: boolean) {
  if (owner === 'a') {
    parentOwnerA = value
  }
  else {
    parentOwnerB = value
  }
}

function setChildPluginOwner(owner: PluginOwner, value: boolean) {
  if (owner === 'a') {
    childOwnerA = value
  }
  else {
    childOwnerB = value
  }
}

/** 模拟初始配置中 `parent` 与宿主自有输入重叠（后续插件登记时会自动附带 `hostOwner` 保护）。 */
export function markParentHostProtected() {
  if (parentHostProtected || parentWatched || parentReleased || parentUnlinked) {
    return
  }
  parentHostProtected = true
}

/** 对应 `addHostWatchTargets`：多插件增量登记或借用 `parent` / `child`，并从 `released` 恢复被 Chokidar 忽略的目标。 */
export function addTarget(owner: PluginOwner, target: WatchTarget) {
  if (target === 'parent') {
    if (parentWatched) {
      setParentPluginOwner(owner, true)
      return
    }
    const wasEmpty = !parentWatched && !childWatched
    parentWatched = true
    parentReleased = false
    parentUnlinked = false
    setParentPluginOwner(owner, true)
    if (parentHostProtected) {
      parentOwnerHost = true
    }
    if (childReleased) {
      childWatched = true
      childReleased = false
      setChildPluginOwner(owner, true)
    }
    if (wasEmpty) {
      unlinkListenerAttached = true
    }
    return
  }

  // target === 'child'
  if (parentWatched) {
    // 递归宿主模式下，已存在的父根直接被子目标借用，不重复登记子目录。
    setParentPluginOwner(owner, true)
    return
  }
  if (childWatched) {
    setChildPluginOwner(owner, true)
    return
  }
  const wasEmpty = !parentWatched && !childWatched
  childWatched = true
  childReleased = false
  setChildPluginOwner(owner, true)
  if (wasEmpty) {
    unlinkListenerAttached = true
  }
}

/** 对应 `releaseHostWatchTargets`：释放指定插件的持有权；仅在无其他持有者且无重叠活跃根时执行 `unwatch`。 */
export function releaseOwner(owner: PluginOwner) {
  const hadOwnership = (owner === 'a' && (parentOwnerA || childOwnerA))
    || (owner === 'b' && (parentOwnerB || childOwnerB))
  if (!hadOwnership) {
    return
  }

  setParentPluginOwner(owner, false)
  setChildPluginOwner(owner, false)

  const parentActive = parentWatched && hasParentOwner()
  const childActive = childWatched && hasChildOwner()
  const parentUnused = parentWatched && !parentActive
  const childUnused = childWatched && !childActive

  // 存在父子重叠的活跃根时，保留物理观察避免 Chokidar unwatch 误伤整棵子树。
  if (parentUnused && !childActive) {
    parentWatched = false
    parentReleased = true
  }
  if (childUnused && !parentActive) {
    childWatched = false
    childReleased = true
  }

  if (!parentWatched && !childWatched) {
    unlinkListenerAttached = false
  }
}

/** 对应 `unlinkDir` 回调 `forget(parent)`：目录被系统删除时遗忘整棵子树，并在根集合清空后注销 `unlinkDir` 监听。 */
export function unlinkParentDir() {
  if (!parentWatched && !childWatched) {
    return
  }
  parentUnlinked = true
  parentWatched = false
  childWatched = false
  parentOwnerHost = false
  parentOwnerA = false
  parentOwnerB = false
  childOwnerHost = false
  childOwnerA = false
  childOwnerB = false
  unlinkListenerAttached = false
}

/** 不变量：只要任意 owner 仍持有目标，该目标（或其递归父根）必须保持物理监听。 */
export function activeOwnerAlwaysCovered() {
  if (hasParentOwner() && !parentWatched) {
    return false
  }
  if (hasChildOwner() && !childWatched && !parentWatched) {
    return false
  }
  return true
}

/** 不变量：受宿主保护的目录在未被系统删除前，绝不会因插件释放而被 `unwatch`。 */
export function hostProtectedParentNeverUnwatched() {
  if (parentHostProtected && !parentUnlinked) {
    return !parentReleased
  }
  return true
}

/** 不变量：同一目标不能同时处于 `watched` 与 `released` 状态。 */
export function watchedAndReleasedMutuallyExclusive() {
  return !(parentWatched && parentReleased) && !(childWatched && childReleased)
}

/** 不变量：`unlinkDir` 监听器与活跃根集合严格同步，清空后不泄漏监听器。 */
export function unlinkListenerMatchesActiveRoots() {
  return unlinkListenerAttached === (parentWatched || childWatched)
}

/** 不变量：所有 owner 均释放后，不会残留无主物理监听。 */
export function noOrphanWatchWhenAllOwnersReleased() {
  if (!hasParentOwner() && !hasChildOwner()) {
    return !parentWatched && !childWatched && !unlinkListenerAttached
  }
  return true
}
