import type { EffectScope } from '../reactivity'
import type { IslandComponentState } from './jsxIslandTree'
import { WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE } from '@weapp-core/constants'
import { isRef, toRaw } from '../reactivity'
import { restoreReactiveSetupSnapshot } from './register/runtimeInstance/setupSnapshot'

interface SavedValue {
  ref: boolean
  value: unknown
}

interface RefreshBranch {
  type: unknown
  component?: IslandComponentState
  children?: Map<PropertyKey, RefreshBranch>
  first?: RefreshBranch
}

export interface SavedBranch {
  type: string
  consumed?: boolean
  values?: SavedValue[]
  children?: Map<PropertyKey, SavedBranch>
}

function incompatible(): never {
  throw Object.assign(new Error('JSX 局部状态不能安全交接，需完整刷新。'), { code: WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE })
}

function clone(value: unknown, seen = new Set<object>()): unknown {
  if (value == null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
    return value
  }
  if (typeof value !== 'object') {
    return incompatible()
  }
  const raw = toRaw(value)
  if (seen.has(raw)) {
    return incompatible()
  }
  seen.add(raw)
  if (Array.isArray(raw)) {
    return raw.map(item => clone(item, seen))
  }
  if (Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null) {
    return incompatible()
  }
  const result: Record<string, unknown> = {}
  for (const key of Object.keys(raw)) {
    if (key === '__proto__' || !('value' in Object.getOwnPropertyDescriptor(raw, key)!)) {
      return incompatible()
    }
    result[key] = clone(Reflect.get(raw, key), seen)
  }
  return result
}

function typeName(type: any): string {
  if (typeof type === 'string') {
    return type
  }
  // 匿名局部组件没有可靠的跨模块引用身份。定义变化时宁可完整重载，也不把状态交给同位置的另一种组件。
  return `${typeof type}:${String(type?.name || type?.__name || type?.setup || type?.render || type)}`
}

/** 只交接仍挂载的、按父级与用户 key 定位的响应式数据。旧闭包、ref 本身及作用域都不会进入新代码。 */
export function captureIslandState(islands: Map<string, { root: RefreshBranch }>) {
  function capture(branch: RefreshBranch): SavedBranch | undefined {
    const saved: SavedBranch = { type: typeName(branch.type) }
    const bindings = branch.component?.bindings
    if (bindings?.length) {
      saved.values = bindings.map(binding => ({ ref: isRef(binding), value: clone(isRef(binding) ? binding.value : binding) }))
    }
    if (branch.first) {
      const first = capture(branch.first)
      if (first) {
        saved.children = new Map([[0, first]])
      }
    }
    branch.children?.forEach((child, key) => {
      const nested = capture(child)
      if (nested) {
        if (typeof key === 'symbol') {
          incompatible()
        }
        ;(saved.children ??= new Map()).set(key, nested)
      }
    })
    return saved.values || saved.children ? saved : undefined
  }
  const result = new Map<string, SavedBranch>()
  for (const [id, frame] of islands) {
    const saved = capture(frame.root)
    if (saved) {
      result.set(id, saved)
    }
  }
  return result.size ? result : undefined
}

/** 每次投影有独立游标；提前读取 computed 或放弃缓冲帧不能消耗正式首帧的状态。 */
export function restoreCursor(saved?: SavedBranch): SavedBranch | undefined {
  return saved && { type: saved.type, values: saved.values, children: saved.children && new Map(saved.children) }
}

export function consumeSavedBranch(parent: SavedBranch | undefined, key: PropertyKey, type: unknown) {
  const child = parent?.children?.get(key)
  if (child) {
    if (typeName(type) !== child.type) {
      incompatible()
    }
    parent!.children!.delete(key)
  }
  return restoreCursor(child)
}

export function assertRestored(branch?: SavedBranch) {
  if (branch?.children?.size || branch?.values) {
    incompatible()
  }
}

/** 恢复发生在局部 setup 内、首次渲染和订阅之前。仅记录同步 setup 直接分配的绑定。 */
export function withSetupBindings(state: IslandComponentState, branch: SavedBranch | undefined, setup: () => unknown) {
  const scope = state.scope as EffectScope & { captureBinding?: (value: object) => void }
  const values = branch?.values
  scope.captureBinding = (binding) => {
    const bindings = state.bindings ??= []
    if (values) {
      const saved = values[bindings.length]
      if (!saved || saved.ref !== isRef(binding)) {
        incompatible()
      }
      if (isRef(binding)) {
        if (typeof binding.value === 'function') {
          incompatible()
        }
        binding.value = clone(saved.value)
      }
      else {
        restoreReactiveSetupSnapshot(binding, clone(saved.value))
      }
    }
    bindings.push(binding)
  }
  try {
    const result = setup()
    if (values) {
      if (values.length !== state.bindings?.length) {
        incompatible()
      }
      branch!.values = undefined
    }
    return result
  }
  finally {
    delete scope.captureBinding
  }
}
