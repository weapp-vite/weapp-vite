import { mutationRecorders } from './mutation'

export const rawRootMap = new WeakMap<object, object>()
export const rawVersionMap = new WeakMap<object, number>()
export const rawParentMap = new WeakMap<object, { parent: object, key: PropertyKey }>()
export const rawParentsMap = new WeakMap<object, Map<object, Set<PropertyKey>>>()
export const rawMultiParentSet = new WeakSet<object>()
export const rawPathMap = new WeakMap<object, string>()
export const rootPatchNodesMap = new WeakMap<object, Set<object>>()
const detachedRoots = new WeakSet<object>()

/** 移除旧树的根标记，后代只在被新树复用时检查，不扫描未访问的列表行。 */
export function detachRoot(value: object) {
  if (!rawParentsMap.has(value)) {
    detachedRoots.add(value)
    rootPatchNodesMap.get(rawRootMap.get(value)!)?.delete(value)
  }
}

/** 重新挂载曾脱离的根对象时清除其脱离标记。 */
export function attachRoot(value: object) {
  detachedRoots.delete(value)
}

function detached(parent: object) {
  let current: object | undefined = parent
  for (let i = 0; current && i < 2000; i++) {
    if (detachedRoots.has(current)) {
      rootPatchNodesMap.get(rawRootMap.get(parent)!)?.delete(parent)
      return true
    }
    current = rawParentMap.get(current)?.parent
  }
  return false
}

function getRootPatchNodes(root: object) {
  let nodes = rootPatchNodesMap.get(root)
  if (!nodes) {
    nodes = new Set()
    rootPatchNodesMap.set(root, nodes)
  }
  return nodes
}

export function indexPatchNode(root: object, node: object) {
  getRootPatchNodes(root).add(node)
}

export function bumpRawVersion(target: object) {
  rawVersionMap.set(target, (rawVersionMap.get(target) ?? 0) + 1)
}

export function getRawVersion(target: object) {
  return rawVersionMap.get(target) ?? 0
}

/**
 * 将尚未归属父状态树的响应式节点接入父级根节点。
 * @internal
 */
export function adoptReactiveRoot(child: object, parent: object) {
  const parentRoot = rawRootMap.get(parent) ?? parent
  const existingRoot = rawRootMap.get(child)
  // 整个旧根被重新嵌入另一棵树后，子孙仍可能持有旧根；按访问顺序惰性改挂。
  if (!existingRoot || existingRoot === child || existingRoot === parent || detachedRoots.has(existingRoot) || rawRootMap.get(existingRoot) !== existingRoot) {
    rawRootMap.set(child, parentRoot)
  }
}

export function bumpAncestorVersions(target: object) {
  const visited = new Set<object>()
  const stack: object[] = [target]
  for (let i = 0; i < 2000 && stack.length; i++) {
    const current = stack.pop()!
    const parents = rawParentsMap.get(current)
    if (!parents) {
      continue
    }
    for (const parent of parents.keys()) {
      if (visited.has(parent)) {
        continue
      }
      visited.add(parent)
      bumpRawVersion(parent)
      stack.push(parent)
    }
  }
}

function refreshPathUniqueness(child: object) {
  const parents = rawParentsMap.get(child)
  if (parents && parents.size > 1) {
    for (const parent of parents.keys()) {
      if (detached(parent)) {
        parents.delete(parent)
      }
    }
  }
  if (!parents?.size) {
    rawMultiParentSet.delete(child)
    rawParentMap.delete(child)
    return
  }
  if (parents.size === 1) {
    const [parent, keys] = parents.entries().next().value!
    if (keys.size === 1) {
      rawMultiParentSet.delete(child)
      rawParentMap.set(child, { parent, key: keys.values().next().value! })
      return
    }
  }
  rawMultiParentSet.add(child)
  rawParentMap.delete(child)
}

export function recordParentLink(child: object, parent: object, key: PropertyKey) {
  if (typeof key !== 'string') {
    rawMultiParentSet.add(child)
    rawParentMap.delete(child)
    return
  }

  if (mutationRecorders.size) {
    const root = rawRootMap.get(parent) ?? parent
    indexPatchNode(root, parent)
    indexPatchNode(root, child)
  }

  if (detachedRoots.delete(child)) {
    bumpRawVersion(child)
  }
  let parents = rawParentsMap.get(child)
  if (!parents) {
    parents = new Map()
    rawParentsMap.set(child, parents)
  }

  let keys = parents.get(parent)
  if (!keys) {
    keys = new Set()
    parents.set(parent, keys)
  }
  else if (parents.size === 1 && keys.has(key)) {
    return
  }
  keys.add(key)
  refreshPathUniqueness(child)
}

export function removeParentLink(child: object, parent: object, key: PropertyKey) {
  const parents = rawParentsMap.get(child)
  if (!parents) {
    return
  }
  const keys = parents.get(parent)
  if (!keys) {
    return
  }
  keys.delete(key)
  if (!keys.size) {
    parents.delete(parent)
  }
  if (!parents.size) {
    rawParentsMap.delete(child)
    detachRoot(child)
  }
  refreshPathUniqueness(child)
}

export function resolvePathToTarget(root: object, target: object): string[] | undefined {
  if (target === root) {
    return []
  }
  const segments: string[] = []
  let current: object = target
  for (let i = 0; i < 2000; i++) {
    if (current === root) {
      return segments.reverse()
    }
    if (rawMultiParentSet.has(current) && (rawParentsMap.get(current)?.size ?? 0) > 1) {
      refreshPathUniqueness(current)
    }
    const info = rawParentMap.get(current)
    if (!info) {
      return undefined
    }
    if (typeof info.key !== 'string') {
      return undefined
    }
    segments.push(info.key)
    current = info.parent
  }
  return undefined
}
