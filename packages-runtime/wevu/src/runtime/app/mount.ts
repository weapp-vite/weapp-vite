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
import type { RenderPort } from './renderFrame'
import type { CommitAwareSetDataAdapter } from './setData/commitTracker'
import {
  WEVU_ATTRS_KEY,
  WEVU_JSX_ISLAND_DATA_KEY,
  WEVU_PROPS_DERIVED_KEYS_KEY,
  WEVU_PROPS_KEY,
  WEVU_SETUP_STATE_KEY,
} from '@weapp-core/constants'
import { effect, effectScope, isReactive, reactive, shallowReactive, stop, touchReactive, watch } from '../../reactivity'
import { track } from '../../reactivity/core'
import { queueJob } from '../../scheduler'
import { hasOwn } from '../../utils'
import { createBindModel } from '../bindModel'
import { requireRuntimeCapability } from '../capabilities'
import { defineRuntimeField } from '../internal'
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
        defineRuntimeField(rawState, WEVU_PROPS_KEY, shallowReactive(Object.create(null)))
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
        defineRuntimeField(rawState, WEVU_SETUP_STATE_KEY, setupState)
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
    const renderHost: RenderPort | undefined = includeComputed && hasOwn(computedDefs, WEVU_JSX_ISLAND_DATA_KEY)
      && shouldIncludeKey(WEVU_JSX_ISLAND_DATA_KEY) && !snapshotOmitKeys.has(WEVU_JSX_ISLAND_DATA_KEY)
      ? {}
      : undefined
    const {
      boundMethods,
      computedRefs,
      computedSetters,
      dirtyComputedKeys,
      computedProxy,
      publicInstance,
      touchSetupMethodsVersion,
    } = renderScope.run(() => createRuntimeContext({
      renderHost,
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
    const islands = renderHost && computedRefs[WEVU_JSX_ISLAND_DATA_KEY]
    const schedulerOptions = {
      renderHost,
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
    const job = (): void => {
      if (!renderHost) {
        scheduler.job()
        return
      }
      if (renderHost.frame?.defer()) {
        return
      }
      renderHost.collecting = true
      try {
        scheduler.job()
      }
      catch (error) {
        // getter 抛错时尚未产生候选帧，patch 也必须保留下次重新求值的信号。
        renderHost.invalidate?.()
        renderHost.frame?.dispose()
        throw error
      }
      finally {
        renderHost.collecting = false
      }
      renderHost.frame?.settle(job)
    }
    // HMR 延迟快照也走 prepareJob 的依赖刷新和同一个提交边界。
    const flushSetupSnapshotSync = job

    tracker = effect(
      () => {
        // 通过根版本信号跟踪任意状态变化
        touchReactive(state as any)
        // 子组件闭包里的 ref 不属于页面 data，独立订阅渲染结果才能派发纯局部更新。
        if (islands) {
          track(islands, 'value')
        }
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
      renderHost?.frame?.dispose()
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

    defineRuntimeField(runtimeInstance, '__wevu_touchSetupMethodsVersion', touchSetupMethodsVersion)
    defineRuntimeField(runtimeInstance, '__wevu_flushSetupSnapshotSync', flushSetupSnapshotSync)
    defineRuntimeField(runtimeInstance, '__wevu_cloneDispatchedSnapshot', scheduler.cloneLatestSnapshot)
    defineRuntimeField(runtimeInstance, '__wevu_trackSetupReactiveKey', (key: string) => {
      trackedSetupReactiveKeys.add(key)
    })
    defineRuntimeField(runtimeInstance, WEVU_PROPS_DERIVED_KEYS_KEY, snapshotOmitKeys)
    return runtimeInstance
  }
}
