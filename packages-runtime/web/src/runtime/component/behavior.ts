import type {
  ComponentOptions,
  ComponentPublicInstance,
  DataRecord,
  LifeTimeHooks,
  PageLifeTimeHooks,
} from './types'

function isPlainObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const LIFETIME_KEYS: readonly (keyof LifeTimeHooks)[] = ['created', 'attached', 'ready', 'detached']
const PAGE_LIFETIME_KEYS: readonly (keyof PageLifeTimeHooks)[] = ['show', 'hide', 'resize']

type HookFn = (this: ComponentPublicInstance, ...args: any[]) => void

function mergeHookMap<T extends object, K extends keyof T>(
  target: T,
  source: T,
  keys: readonly K[],
) {
  for (const key of keys) {
    const next = source[key] as HookFn | undefined
    if (!next) {
      continue
    }
    const current = target[key] as HookFn | undefined
    target[key] = (current
      ? function merged(this: ComponentPublicInstance, ...args: any[]) {
        current.apply(this, args)
        next.apply(this, args)
      }
      : next) as T[K]
  }
}

export function normalizeBehaviors(component: ComponentOptions | undefined) {
  if (!component) {
    return { component: undefined, warnings: [] as string[] }
  }
  const warnings: string[] = []
  const visited = new Set<ComponentOptions>()
  const merged: ComponentOptions = {}

  const mergeComponent = (source: ComponentOptions) => {
    if (source.properties) {
      merged.properties = { ...(merged.properties ?? {}), ...source.properties }
    }
    if (source.data) {
      const nextData = typeof source.data === 'function'
        ? source.data()
        : source.data
      if (isPlainObject(nextData)) {
        merged.data = { ...((merged.data as DataRecord) ?? {}), ...nextData }
      }
    }
    if (source.methods) {
      merged.methods = { ...(merged.methods ?? {}), ...source.methods }
    }
    if (source.observers) {
      merged.observers = { ...(merged.observers ?? {}), ...source.observers }
    }
    if (source.options) {
      merged.options = { ...(merged.options ?? {}), ...source.options }
    }
    if (source.lifetimes) {
      mergeHookMap(merged.lifetimes ??= {}, source.lifetimes, LIFETIME_KEYS)
    }
    if (source.pageLifetimes) {
      mergeHookMap(merged.pageLifetimes ??= {}, source.pageLifetimes, PAGE_LIFETIME_KEYS)
    }
    const native = source as ComponentOptions & LifeTimeHooks
    if (LIFETIME_KEYS.some(key => native[key])) {
      mergeHookMap(merged.lifetimes ??= {}, native, LIFETIME_KEYS)
    }
    if (source.relations) {
      merged.relations = { ...(merged.relations ?? {}), ...source.relations }
    }
  }

  const walk = (source: ComponentOptions) => {
    if (visited.has(source)) {
      warnings.push('[@weapp-vite/web] behaviors 存在循环引用，已跳过。')
      return
    }
    visited.add(source)
    const behaviors = source.behaviors ?? []
    if (Array.isArray(behaviors)) {
      for (const behavior of behaviors) {
        if (!behavior || !isPlainObject(behavior)) {
          warnings.push('[@weapp-vite/web] behaviors 仅支持对象，已忽略非对象条目。')
          continue
        }
        walk(behavior as ComponentOptions)
        mergeComponent(behavior as ComponentOptions)
      }
    }
    else if (behaviors) {
      warnings.push('[@weapp-vite/web] behaviors 仅支持数组，已忽略。')
    }
  }

  walk(component)
  mergeComponent(component)

  return {
    component: merged,
    warnings,
  }
}
