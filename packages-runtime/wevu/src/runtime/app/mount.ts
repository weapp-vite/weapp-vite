import type { WevuRuntimeBindingManifestV1 } from '@weapp-core/constants'
import type { WatchOptions, WatchStopHandle } from '../../reactivity'
import type {
  AppConfig,
  ComputedDefinitions,
  CreateAppOptions,
  ExtractComputed,
  MethodDefinitions,
  MiniProgramAdapter,
  RuntimeInstance,
  SetDataDebugInfo,
} from '../types'
import type { CommitAwareSetDataAdapter } from './setData/commitTracker'
import {
  WEVU_ATTRS_KEY,
  WEVU_PROPS_DERIVED_KEYS_KEY,
  WEVU_PROPS_KEY,
  WEVU_SETUP_STATE_KEY,
} from '@weapp-core/constants'
import { effect, effectScope, isReactive, reactive, shallowReactive, stop, touchReactive, watch } from '../../reactivity'
import { queueJob } from '../../scheduler'
import { hasOwn } from '../../utils'
import { createBindModel } from '../bindModel'
import { requireRuntimeCapability } from '../capabilities'
import { hasTrackableSetupBinding, touchSetupBinding } from '../setupTracking'
import { createRuntimeContext } from './context'
import { createDiagnosticsLogger } from './diagnostics'
import { createSetDataScheduler } from './setData/scheduler'
import { resolveSetDataOptions } from './setDataOptions'

function createWatchStopHandle(cleanup: () => void, baseHandle?: WatchStopHandle): WatchStopHandle {
  const stopHandle = (() => {
    cleanup()
  }) as WatchStopHandle
  stopHandle.stop = () => stopHandle()
  stopHandle.pause = () => {
    baseHandle?.pause?.()
  }
  stopHandle.resume = () => {
    baseHandle?.resume?.()
  }
  return stopHandle
}

type RuntimeInstanceWithSetupMethodsVersion<
  D extends object,
  C extends ComputedDefinitions,
  M extends MethodDefinitions,
> = RuntimeInstance<D, C, M> & {
  __wevu_touchSetupMethodsVersion?: () => void
  __wevu_flushSetupSnapshotSync?: () => void
  __wevu_cloneDispatchedSnapshot?: () => Record<string, any>
  __wevu_trackSetupReactiveKey?: (key: string) => void
}

function resolveDataOption<D extends object>(data: CreateAppOptions<D, any, any>['data']): D {
  if (typeof data === 'function') {
    return data()
  }
  return (data ?? {}) as D
}

export function createRuntimeMount<D extends object, C extends ComputedDefinitions, M extends MethodDefinitions>(options: {
  data: CreateAppOptions<D, C, M>['data']
  resolvedComputed: C
  resolvedMethods: M
  appConfig: AppConfig
  setDataOptions: CreateAppOptions<D, C, M>['setData']
  bindingManifest?: WevuRuntimeBindingManifestV1
}) {
  const {
    data,
    resolvedComputed,
    resolvedMethods,
    appConfig,
    setDataOptions,
    bindingManifest,
  } = options

  return (adapter?: MiniProgramAdapter): RuntimeInstance<D, C, M> => {
    if (setDataOptions?.strategy === 'patch') {
      requireRuntimeCapability('patchStrategy', 'createRuntimeMount(setData.strategy="patch")')
    }
    const rawState = resolveDataOption(data)
    const adapterInitialProps = (adapter as any)?.__wevu_initialProps
    // 预置 props 容器，确保编译器生成的 this.__wevuProps 回退表达式
    // 在 computed 首次求值阶段即可建立响应式依赖。
    if (rawState && typeof rawState === 'object' && !hasOwn(rawState as object, WEVU_PROPS_KEY)) {
      try {
        Object.defineProperty(rawState as object, WEVU_PROPS_KEY, {
          value: shallowReactive(Object.create(null)),
          configurable: true,
          enumerable: false,
          writable: false,
        })
      }
      catch {
        // 若 data 返回对象不可扩展，则跳过预置，后续由 mount 阶段兜底注入。
      }
    }
    const rawProps = rawState && typeof rawState === 'object'
      ? (rawState as any)[WEVU_PROPS_KEY]
      : undefined
    if (rawProps && typeof rawProps === 'object' && adapterInitialProps && typeof adapterInitialProps === 'object') {
      Object.assign(rawProps, adapterInitialProps)
    }
    const state = reactive(rawState)
    const setupState = reactive(Object.create(null))
    const adapterSnapshotOmitKeys = (adapter as any)?.__wevu_snapshotOmitKeys
    const deferInitialSnapshot = Boolean((adapter as any)?.__wevu_deferInitialSnapshot)
    const adapterInitialSnapshot = (adapter as any)?.__wevu_initialSnapshot
    const adapterInitialState = (adapter as any)?.__wevu_initialState
    const snapshotOmitKeys = new Set<string>(
      adapterSnapshotOmitKeys instanceof Set
        ? adapterSnapshotOmitKeys
        : Array.isArray(adapterSnapshotOmitKeys)
          ? adapterSnapshotOmitKeys
          : [],
    )
    if (rawState && typeof rawState === 'object' && !hasOwn(rawState as object, WEVU_SETUP_STATE_KEY)) {
      try {
        Object.defineProperty(rawState as object, WEVU_SETUP_STATE_KEY, {
          value: setupState,
          configurable: true,
          enumerable: false,
          writable: false,
        })
      }
      catch {
        // 若 data 返回对象不可扩展，则跳过预置，后续由注册阶段兜底注入。
      }
    }
    if (rawState && typeof rawState === 'object' && adapterInitialState && typeof adapterInitialState === 'object') {
      for (const [key, value] of Object.entries(adapterInitialState as Record<string, unknown>)) {
        if (snapshotOmitKeys.has(key)) {
          continue
        }
        ;(rawState as Record<string, unknown>)[key] = value
      }
    }
    const computedDefs = resolvedComputed
    const methodDefs = resolvedMethods

    let mounted = true
    const stopHandles: WatchStopHandle[] = []
    const trackedSetupReactiveKeys = new Set<string>()
    Object.keys(state as any).forEach((key) => {
      const value = (state as any)[key]
      if (hasTrackableSetupBinding(value)) {
        trackedSetupReactiveKeys.add(key)
      }
    })

    const {
      includeComputed,
      setDataStrategy,
      maxPatchKeys,
      maxPayloadBytes,
      mergeSiblingThreshold,
      mergeSiblingMaxInflationRatio,
      mergeSiblingMaxParentBytes,
      mergeSiblingSkipArray,
      computedCompare,
      computedCompareMaxDepth,
      computedCompareMaxKeys,
      prelinkMaxDepth,
      prelinkMaxKeys,
      debug,
      diagnostics,
      loopWarning,
      debugWhen,
      debugSampleRate,
      debugPhases,
      elevateTopKeyThreshold,
      toPlainMaxDepth,
      toPlainMaxKeys,
      includeFunctions,
      functionPaths,
      shouldIncludeKey,
    } = resolveSetDataOptions(setDataOptions)
    const diagnosticsLogger = createDiagnosticsLogger(diagnostics)
    const loopWarningLogger = diagnostics === 'off' && loopWarning
      ? createDiagnosticsLogger('fallback')
      : undefined
    const mergedDebug = (debug || diagnosticsLogger || loopWarningLogger)
      ? (info: SetDataDebugInfo) => {
          if (typeof debug === 'function') {
            try {
              debug(info)
            }
            catch {
              // 用户调试回调不得阻止默认诊断。
            }
          }
          diagnosticsLogger?.(info)
          if (info.reason === 'loopWarning') {
            loopWarningLogger?.(info)
          }
        }
      : undefined
    const mergedDebugWhen = diagnostics === 'always'
      ? 'always'
      : debugWhen

    // 计算属性的执行期资源随本次挂载退出，不应在卸载后继续消费外部响应式输入。
    const renderScope = effectScope(true)
    const {
      boundMethods,
      computedRefs,
      computedSetters,
      dirtyComputedKeys,
      computedProxy,
      publicInstance,
      touchSetupMethodsVersion,
    } = renderScope.run(() => createRuntimeContext({
      state,
      setupState: setupState as Record<string, any>,
      computedDefs,
      methodDefs,
      appConfig,
      includeComputed,
      setDataStrategy,
    }))!
    stopHandles.push(createWatchStopHandle(() => renderScope.stop()))

    const currentAdapter: CommitAwareSetDataAdapter = adapter ?? { setData: () => {} }
    const targetLabel = (currentAdapter as any).__wevu_targetLabel as string | undefined
    let tracker: ReturnType<typeof effect> | undefined
    const schedulerOptions = {
      state: state as any,
      setupState: setupState as any,
      snapshotOmitKeys,
      computedRefs,
      dirtyComputedKeys,
      includeComputed,
      setDataStrategy,
      computedCompare,
      computedCompareMaxDepth,
      computedCompareMaxKeys,
      currentAdapter,
      shouldIncludeKey,
      maxPatchKeys,
      maxPayloadBytes,
      mergeSiblingThreshold,
      mergeSiblingMaxInflationRatio,
      mergeSiblingMaxParentBytes,
      mergeSiblingSkipArray,
      elevateTopKeyThreshold,
      prelinkMaxDepth,
      prelinkMaxKeys,
      toPlainMaxDepth,
      toPlainMaxKeys,
      includeFunctions,
      functionPaths,
      debug: mergedDebug,
      debugWhen: mergedDebugWhen,
      debugSampleRate,
      debugPhases,
      bindingManifest,
      loopWarning,
      targetLabel,
      runTracker: () => tracker?.(),
      isMounted: () => mounted,
      initialSnapshot: adapterInitialSnapshot && typeof adapterInitialSnapshot === 'object'
        ? adapterInitialSnapshot
        : undefined,
      initialState: adapterInitialState && typeof adapterInitialState === 'object'
        ? adapterInitialState
        : undefined,
    }
    const scheduler = setDataStrategy === 'patch'
      ? requireRuntimeCapability('patchStrategy', 'createRuntimeMount(setData.strategy="patch")')
          .createScheduler(schedulerOptions)
      : createSetDataScheduler(schedulerOptions)
    const job = () => scheduler.job()
    // HMR 延迟快照可能把 setup 状态恢复为与宿主相同的值；此时调度器不会因值变化重新运行
    // tracker。先主动触达一次新 setup 的响应式依赖，确保后续 ref/computed 更新仍能进入调度器。
    const flushSetupSnapshotSync = () => {
      tracker?.()
      scheduler.job()
    }

    tracker = effect(
      () => {
        // 通过根版本信号跟踪任意状态变化
        touchReactive(state as any)
        // __wevuProps / __wevuAttrs 是非枚举属性，需显式跟踪，
        // 否则 props/attrs 更新不会触发 setData 调度。
        const runtimeProps = (state as any)[WEVU_PROPS_KEY]
        if (isReactive(runtimeProps)) {
          touchReactive(runtimeProps as any)
        }
        const runtimeAttrs = (state as any)[WEVU_ATTRS_KEY]
        if (isReactive(runtimeAttrs)) {
          touchReactive(runtimeAttrs as any)
        }
        // 在 setup 返回的 ref/computedRef 变更不会提升 reactive 根版本：
        // 仅跟踪这些明确注册过的键，避免每轮 flush 扫描整份 state。
        trackedSetupReactiveKeys.forEach((key) => {
          const v = (setupState as any)[key] ?? (state as any)[key]
          // setup 返回的组合式对象常常是“普通对象 + 内含 refs/reactive”，
          // 这里递归触达内部响应式源，确保异步更新也能继续驱动 setData。
          touchSetupBinding(v)
        })
      },
      {
        lazy: true,
        scheduler: () => queueJob(job),
      },
    )

    if (!deferInitialSnapshot) {
      job()
    }

    stopHandles.push(createWatchStopHandle(() => stop(tracker)))
    scheduler.start?.()
    if (scheduler.dispose) {
      stopHandles.push(createWatchStopHandle(scheduler.dispose))
    }

    function registerWatch<T>(
      source: (() => T) | Record<string, any>,
      cb: (value: T, oldValue: T) => void,
      watchOptions?: WatchOptions,
    ): WatchStopHandle {
      const stopHandle = watch(source as any, (value: T, oldValue: T) => cb(value, oldValue), watchOptions)
      stopHandles.push(stopHandle)
      return createWatchStopHandle(() => {
        stopHandle()
        const index = stopHandles.indexOf(stopHandle)
        if (index >= 0) {
          stopHandles.splice(index, 1)
        }
      }, stopHandle)
    }

    const bindModel = createBindModel(
      publicInstance as any,
      state as any,
      computedRefs,
      computedSetters,
      setupState as Record<string, any>,
    )

    const unmount = () => {
      if (!mounted) {
        return
      }
      mounted = false
      scheduler.dispose?.()
      try {
        currentAdapter.__wevu_disposeSetData?.()
      }
      catch {
        // 卸载阶段继续清理其余运行时资源。
      }
      stopHandles.forEach((handle) => {
        try {
          handle()
        }
        catch {
          // 卸载阶段忽略 stop 抛错，确保其余清理继续
        }
      })
      stopHandles.length = 0
    }

    const runtimeInstance: RuntimeInstance<D, C, M> = {
      get state() {
        return state
      },
      get setupState() {
        return setupState as Record<string, any>
      },
      get proxy() {
        return publicInstance
      },
      get methods() {
        return boundMethods
      },
      get computed() {
        return computedProxy as Readonly<ExtractComputed<C>>
      },
      get adapter() {
        return currentAdapter
      },
      bindModel,
      watch: registerWatch,
      snapshot: () => scheduler.snapshot(),
      unmount,
    }

    try {
      Object.defineProperty(runtimeInstance, '__wevu_touchSetupMethodsVersion', {
        value: touchSetupMethodsVersion,
        configurable: true,
        enumerable: false,
        writable: false,
      })
    }
    catch {
      ;(runtimeInstance as RuntimeInstanceWithSetupMethodsVersion<D, C, M>).__wevu_touchSetupMethodsVersion = touchSetupMethodsVersion
    }

    try {
      Object.defineProperty(runtimeInstance, '__wevu_flushSetupSnapshotSync', {
        value: flushSetupSnapshotSync,
        configurable: true,
        enumerable: false,
        writable: false,
      })
    }
    catch {
      ;(runtimeInstance as RuntimeInstanceWithSetupMethodsVersion<D, C, M>).__wevu_flushSetupSnapshotSync = flushSetupSnapshotSync
    }

    try {
      Object.defineProperty(runtimeInstance, '__wevu_cloneDispatchedSnapshot', {
        value: scheduler.cloneLatestSnapshot,
        configurable: true,
        enumerable: false,
        writable: false,
      })
    }
    catch {
      ;(runtimeInstance as RuntimeInstanceWithSetupMethodsVersion<D, C, M>).__wevu_cloneDispatchedSnapshot = scheduler.cloneLatestSnapshot
    }

    try {
      Object.defineProperty(runtimeInstance, '__wevu_trackSetupReactiveKey', {
        value: (key: string) => {
          trackedSetupReactiveKeys.add(key)
        },
        configurable: true,
        enumerable: false,
        writable: false,
      })
    }
    catch {
      ;(runtimeInstance as RuntimeInstanceWithSetupMethodsVersion<D, C, M>).__wevu_trackSetupReactiveKey = (key: string) => {
        trackedSetupReactiveKeys.add(key)
      }
    }

    try {
      Object.defineProperty(runtimeInstance, WEVU_PROPS_DERIVED_KEYS_KEY, {
        value: snapshotOmitKeys,
        configurable: true,
        enumerable: false,
        writable: false,
      })
    }
    catch {
      ;(runtimeInstance as any)[WEVU_PROPS_DERIVED_KEYS_KEY] = snapshotOmitKeys
    }

    return runtimeInstance
  }
}
