import { queueJob } from '../scheduler'

export type EffectScheduler = () => void

export type Dep = Set<ReactiveEffect>

export interface ReactiveEffect<T = any> {
  (): T
  deps: Dep[]
  scheduler?: EffectScheduler
  active: boolean
  _running: boolean
  _fn: () => T
  _computed?: boolean
  onStop?: () => void
  /** 当前 effect 执行期间创建的嵌套 effect。 */
  _children?: Set<ReactiveEffect>
  _parent?: ReactiveEffect
}

const targetMap = new WeakMap<object, Map<PropertyKey, Dep>>()

let activeEffect: ReactiveEffect | null = null
let shouldTrack = true
let activeEffectScope: EffectScopeImpl | undefined

/** 开发态只记录同步 setup 直接创建的局部绑定，内部惰性代理不参与热更新交接。 */
export function captureSetupBinding<T extends object>(binding: T): T {
  if ((import.meta as ImportMeta & { env?: { PROD?: boolean } }).env?.PROD !== true) {
    ;(activeEffectScope as { captureBinding?: (value: object) => void } | undefined)?.captureBinding?.(binding)
  }
  return binding
}

let batchDepth = 0
let isFlushingBatch = false
const batchedEffects = new Set<ReactiveEffect>()
let stagedEffects: Set<ReactiveEffect> | undefined
const batchedCallbacks = new Set<() => void>()

function runScheduledEffect(ef: ReactiveEffect) {
  if (!ef.active) {
    return
  }
  if (ef.scheduler) {
    const previousScope = activeEffectScope
    activeEffectScope = (ef as ScopedReactiveEffect)._scope
    try {
      ef.scheduler()
    }
    finally {
      activeEffectScope = previousScope
    }
    return
  }
  ef()
}

/** 在当前批次的同步副作用全部完成后执行包内通知。 */
export function queueBatchCallback(callback: () => void) {
  if (batchDepth > 0 || isFlushingBatch) {
    batchedCallbacks.add(callback)
    return
  }
  batchedCallbacks.delete(callback)
  callback()
}

export function startBatch() {
  batchDepth++
}

function takeBatchedEffect(effects: Set<ReactiveEffect>): ReactiveEffect | undefined {
  const next = effects.values().next()
  if (next.done) {
    return undefined
  }
  effects.delete(next.value)
  return next.value
}

function flushBatchedEffects() {
  let firstError: unknown
  let hasError = false
  isFlushingBatch = true
  try {
    while (batchedEffects.size) {
      const effect = takeBatchedEffect(batchedEffects)
      if (!effect) {
        continue
      }
      try {
        runScheduledEffect(effect)
      }
      catch (error) {
        if (!hasError) {
          firstError = error
          hasError = true
        }
      }
    }
  }
  finally {
    isFlushingBatch = false
  }
  // 通知属于已完成批次之后的操作，保留订阅回调内同步变更的重入保护。
  while (batchedCallbacks.size) {
    const callback = batchedCallbacks.values().next().value!
    batchedCallbacks.delete(callback)
    try {
      callback()
    }
    catch (error) {
      if (!hasError) {
        firstError = error
        hasError = true
      }
    }
  }
  if (hasError) {
    throw firstError
  }
}

export function endBatch() {
  if (batchDepth === 0) {
    return
  }
  batchDepth--
  if (batchDepth === 0 && !isFlushingBatch) {
    flushBatchedEffects()
  }
}

export function batch<T>(fn: () => T): T {
  startBatch()
  try {
    return fn()
  }
  finally {
    endBatch()
  }
}

function cleanupEffect(effect: ReactiveEffect) {
  const { deps } = effect
  for (let i = 0; i < deps.length; i++) {
    deps[i].delete(effect)
  }
  deps.length = 0
}

function cleanupNestedEffects(effect: ReactiveEffect) {
  const children = effect._children
  if (!children?.size) {
    return
  }
  const previousActiveEffect = activeEffect
  const previousShouldTrack = shouldTrack
  activeEffect = null
  shouldTrack = false
  let firstError: unknown
  try {
    for (const child of [...children]) {
      try {
        // eslint-disable-next-line ts/no-use-before-define -- stop 需要复用同一套递归清理逻辑
        stop(child)
      }
      catch (error) {
        firstError ??= error
      }
    }
  }
  finally {
    activeEffect = previousActiveEffect
    shouldTrack = previousShouldTrack
  }
  if (firstError) {
    throw firstError
  }
}

export function stop(runner: ReactiveEffect) {
  if (!runner.active) {
    return
  }
  runner.active = false
  const scope = (runner as ScopedReactiveEffect)._scope
  if (scope?.active) {
    const index = scope.effects.indexOf(runner)
    if (index !== -1) {
      scope.effects.splice(index, 1)
    }
  }
  cleanupEffect(runner)
  if (runner._parent?._children) {
    runner._parent._children.delete(runner)
    runner._parent = undefined
  }
  try {
    cleanupNestedEffects(runner)
  }
  finally {
    runner.onStop?.()
  }
}

export interface EffectScope {
  active: boolean
  effects: ReactiveEffect[]
  cleanups: (() => void)[]
  run: <T>(fn: () => T) => T | undefined
  stop: () => void
}

class EffectScopeImpl implements EffectScope {
  active = true
  effects: ReactiveEffect[] = []
  cleanups: (() => void)[] = []
  pendingMount?: Set<ReactiveEffect>
  private parent: EffectScopeImpl | undefined
  private scopes: EffectScopeImpl[] | undefined

  constructor(private detached = false) {
    if (!detached && activeEffectScope) {
      if (!activeEffectScope.active) {
        this.active = false
        return
      }
      this.parent = activeEffectScope
      ;(activeEffectScope.scopes ||= []).push(this)
    }
  }

  run<T>(fn: () => T): T | undefined {
    if (!this.active) {
      return
    }
    const prev = activeEffectScope
    // eslint-disable-next-line ts/no-this-alias -- 允许 this 临时别名
    activeEffectScope = this
    try {
      return fn()
    }
    finally {
      activeEffectScope = prev
    }
  }

  stop(): void {
    if (!this.active) {
      return
    }
    this.active = false
    const prev = activeEffectScope
    // eslint-disable-next-line ts/no-this-alias -- teardown 期间需要把新建 scope 绑定到当前停止中的 scope
    activeEffectScope = this

    let firstError: unknown
    let hasError = false
    const recordError = (error: unknown) => {
      if (hasError) {
        return
      }
      firstError = error
      hasError = true
    }

    try {
      const effects = this.effects.splice(0)
      for (const effect of effects) {
        try {
          stop(effect)
        }
        catch (error) {
          recordError(error)
        }
      }

      const cleanups = this.cleanups.splice(0)
      for (const cleanup of cleanups) {
        try {
          cleanup()
        }
        catch (error) {
          recordError(error)
        }
      }

      const scopes = this.scopes
      this.scopes = undefined
      if (scopes) {
        for (const scope of scopes) {
          try {
            scope.stop()
          }
          catch (error) {
            recordError(error)
          }
        }
        scopes.length = 0
      }
    }
    finally {
      if (this.parent?.scopes) {
        const index = this.parent.scopes.indexOf(this)
        if (index >= 0) {
          this.parent.scopes.splice(index, 1)
        }
      }
      this.parent = undefined
      activeEffectScope = prev
    }

    if (hasError) {
      throw firstError
    }
  }
}

interface ScopedReactiveEffect<T = any> extends ReactiveEffect<T> {
  _scope: EffectScopeImpl | undefined
}

export function effectScope(detached = false): EffectScope {
  return new EffectScopeImpl(detached)
}

export function getCurrentScope(): EffectScope | undefined {
  return activeEffectScope
}

export function onScopeDispose(fn: () => void): void {
  if (activeEffectScope?.active) {
    activeEffectScope.cleanups.push(fn)
  }
}

/**
 * 在不把读取记录到当前副作用的情况下执行函数。
 * 函数内部主动运行的新副作用仍会正常收集自己的依赖。
 */
export function runWithoutTracking<T>(fn: () => T): T {
  const previousShouldTrack = shouldTrack
  shouldTrack = false
  try {
    return fn()
  }
  finally {
    shouldTrack = previousShouldTrack
  }
}

/** 子组件的 setup 由自己的作用域管理，不成为外层渲染重算时要销毁的嵌套副作用。 */
export function runOutsideEffect<T>(fn: () => T): T {
  const previous = activeEffect
  activeEffect = null
  try {
    return fn()
  }
  finally {
    activeEffect = previous
  }
}

function recordEffectScope(effect: ReactiveEffect) {
  if (!activeEffectScope) {
    return
  }
  if (activeEffectScope.active) {
    activeEffectScope.effects.push(effect)
    return
  }
  stop(effect)
}

export interface EffectOptions {
  scheduler?: EffectScheduler
  lazy?: boolean
  onStop?: () => void
}

export function createReactiveEffect<T>(fn: () => T, options: EffectOptions = {}): ReactiveEffect<T> {
  const effect = function reactiveEffect() {
    if (!effect.active) {
      return fn()
    }
    if (effect._running) {
      return fn()
    }
    cleanupEffect(effect)
    const previousEffect = activeEffect
    const previousScope = activeEffectScope
    activeEffectScope = effect._scope
    const previousShouldTrack = shouldTrack
    try {
      shouldTrack = true
      effect._running = true
      activeEffect = effect
      cleanupNestedEffects(effect)
      return fn()
    }
    finally {
      activeEffect = previousEffect
      effect._running = false
      activeEffectScope = previousScope
      shouldTrack = previousShouldTrack
    }
  } as ScopedReactiveEffect<T>

  effect.deps = []
  effect.scheduler = options.scheduler
  effect.onStop = options.onStop
  effect.active = true
  effect._running = false
  effect._fn = fn
  effect._scope = activeEffectScope
  if (activeEffect?.active && activeEffect !== effect) {
    effect._parent = activeEffect
    ;(activeEffect._children ||= new Set()).add(effect)
  }

  return effect
}

function createEffect<T>(
  fn: () => T,
  options: EffectOptions,
  computed: boolean,
): ReactiveEffect<T> {
  const runner = createReactiveEffect(fn, options)
  runner._computed = computed
  recordEffectScope(runner)
  if (!options.lazy) {
    runner()
  }
  return runner
}

export function effect<T = any>(fn: () => T, options: EffectOptions = {}): ReactiveEffect<T> {
  return createEffect(fn, options, false)
}

export function createComputedEffect<T>(
  fn: () => T,
  options: EffectOptions = {},
): ReactiveEffect<T> {
  return createEffect(fn, options, true)
}

export function track(target: object, key: PropertyKey) {
  if (!shouldTrack || !activeEffect) {
    return
  }
  let depsMap = targetMap.get(target)
  if (!depsMap) {
    depsMap = new Map()
    targetMap.set(target, depsMap)
  }
  let dep = depsMap.get(key)
  if (!dep) {
    dep = new Set()
    depsMap.set(key, dep)
  }
  if (!dep.has(activeEffect)) {
    dep.add(activeEffect)
    activeEffect.deps.push(dep)
  }
}

function scheduleEffect(ef: ReactiveEffect) {
  if (ef._running) {
    return
  }
  // 计算属性只同步失效缓存，普通消费者仍由批处理队列合并。
  if (ef._computed) {
    runScheduledEffect(ef)
    return
  }
  const pending = stagedEffects ?? (ef as ScopedReactiveEffect)._scope?.pendingMount
  if (pending) {
    pending.add(ef)
    return
  }
  if (batchDepth > 0 || isFlushingBatch) {
    batchedEffects.add(ef)
    return
  }
  runScheduledEffect(ef)
}

/** 暂存输入同步引发的消费者通知，计算属性仍立即失效，以便渲染读取本次值。 */
export function stageInputEffects(pending: Set<ReactiveEffect>, update: () => void) {
  const previous = stagedEffects
  stagedEffects = pending
  try {
    runOutsideEffect(update)
  }
  finally {
    stagedEffects = previous
  }
}

/** 仅在宿主事件表已切换后唤醒订阅者。不能在外层计算仍执行时丢掉重入更新。 */
export function publishInputEffects(pending: Set<ReactiveEffect>) {
  if (!pending.size) {
    return
  }
  const flush = () => batch(() => pending.forEach(scheduleEffect))
  if (activeEffect) {
    queueJob(flush)
  }
  else {
    flush()
  }
}

export function trigger(target: object, key: PropertyKey) {
  const depsMap = targetMap.get(target)
  if (!depsMap) {
    return
  }
  const effects = depsMap.get(key)
  if (!effects) {
    return
  }
  const effectsToRun = new Set<ReactiveEffect>()
  effects.forEach((ef) => {
    if (ef !== activeEffect) {
      effectsToRun.add(ef)
    }
  })
  effectsToRun.forEach(scheduleEffect)
}

export function trackEffects(dep: Dep) {
  if (!shouldTrack || !activeEffect) {
    return
  }
  if (!dep.has(activeEffect)) {
    dep.add(activeEffect)
    activeEffect.deps.push(dep)
  }
}

export function triggerEffects(dep: Dep) {
  // 迭代时复制依赖集合，避免遍历过程中被重新加入导致死循环。
  const effectsToRun = new Set(dep)
  effectsToRun.forEach(scheduleEffect)
}

// 导出队列调度工具，供 watch/watchEffect 等高层 API 复用同一批处理逻辑
export { queueJob }
