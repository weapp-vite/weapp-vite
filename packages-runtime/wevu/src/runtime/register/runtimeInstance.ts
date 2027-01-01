import type { SetDataAdapterSettlement, SetDataAdapterSettler, SetDataPayload } from '../app/setData/commitTracker'
import type { PhysicalSetDataObserver } from '../app/setData/observation'
import type {
  ComponentPropsOptions,
  ComputedDefinitions,
  DefineAppOptions,
  DefineComponentOptions,
  InternalRuntimeState,
  MethodDefinitions,
  RuntimeApp,
  RuntimeInstance,
  SetDataSnapshotOptions,
} from '../types'
import type { AdapterWithSetData } from './runtimeInstance/utils'
import type { WatchMap } from './watch'
import {
  WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY,
  WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE,
  WEVU_EFFECT_SCOPE_KEY,
  WEVU_EXPOSED_KEY,
  WEVU_HOOKS_KEY,
  WEVU_HOST_COMMIT_PROMISE_KEY,
  WEVU_NATIVE_SLOT_CONTEXT_KEY,
  WEVU_ON_BEFORE_UNMOUNT_HOOK,
  WEVU_PAGE_SCROLL_HOOK_DEPTH_KEY,
  WEVU_PARENT_INSTANCE_KEY,
  WEVU_PROPS_DERIVED_KEYS_KEY,
  WEVU_PROVIDES_KEY,
  WEVU_PUBLIC_RUNTIME_KEY,
  WEVU_RUNTIME_APP_KEY,
  WEVU_SETUP_CONTEXT_INSTANCE_KEY,
  WEVU_SLOT_OWNER_ID_KEY,
  WEVU_WATCH_STOPS_KEY,
} from '@weapp-core/constants'
import { effectScope as createEffectScope, isReactive, isRef } from '../../reactivity'
import { runtimeInstanceFields } from '../app/context'
import { observeSetDataCompletion } from '../app/setData/commitTracker'
import { observePhysicalDispatch } from '../app/setData/observation'
import { applySnapshotUpdate, isDeepEqualValue } from '../app/setData/snapshot'
import {
  isSetDataHighFrequencyWarningRequested,
  requireRuntimeCapability,
  runtimeCapabilityRegistry,
} from '../capabilities'
import { callHookList } from '../hooks'
import { defineRuntimeField } from '../internal'
import { isRuntimeLayoutComponentTarget } from '../layoutComponentMatcher'
import { getMiniProgramRuntimeGlobalObject } from '../platform'
import { runTeardownSteps } from '../teardown'
import { bridgeRuntimeMethodsToTarget } from './runtimeInstance/methodBridge'
import { releaseNativeDeclaration } from './runtimeInstance/nativeDeclaration'
import { attachRuntimeProvideParentContext } from './runtimeInstance/provideContext'
import {
  attachRuntimeSlots,
  createNoopWatchStopHandle,
  safeMarkNoSetData,
} from './runtimeInstance/setupContext'
import { runRuntimeSetupPhase } from './runtimeInstance/setupPhase'
import { restoreReactiveSetupSnapshot } from './runtimeInstance/setupSnapshot'
import {
  attachNativeInstanceRef,
  attachRuntimeInstance,
  attachRuntimeRef,
  callNativeSetData,
  ensureRuntimeProps,
  resolveNativeSetData,
} from './runtimeInstance/utils'
import { registerWatches } from './watch'

type ImportMetaWithEnv = ImportMeta & { env?: { PLATFORM?: string, PROD?: boolean } }

const initialReactiveSetupSnapshots = new WeakMap<object, Record<string, unknown>>()

function cloneInitialSnapshotValue(value: unknown, cache = new WeakMap<object, unknown>()): unknown {
  if (!value || typeof value !== 'object') {
    return value
  }
  if (cache.has(value as object)) {
    return cache.get(value as object)
  }
  if (Array.isArray(value)) {
    const next: unknown[] = []
    cache.set(value, next)
    for (const item of value) {
      next.push(cloneInitialSnapshotValue(item, cache))
    }
    return next
  }
  const next: Record<string, unknown> = {}
  cache.set(value as object, next)
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    next[key] = cloneInitialSnapshotValue(child, cache)
  }
  return next
}
function mergeBufferedSetDataPayload(
  buffered: SetDataPayload | undefined,
  incoming: SetDataPayload,
): SetDataPayload {
  const merged = buffered ?? {}
  for (const [path, value] of Object.entries(incoming)) {
    let ancestorPath: string | undefined
    for (const candidate of Object.keys(merged)) {
      if (path.startsWith(`${candidate}.`) || path.startsWith(`${candidate}[`)) {
        ancestorPath = candidate
        break
      }
    }
    if (ancestorPath) {
      const holder: Record<string, unknown> = { value: merged[ancestorPath] }
      applySnapshotUpdate(
        holder,
        `value${path.slice(ancestorPath.length)}`,
        value,
        'set',
        { cloneValue: false, clonedParents: new WeakSet<object>() },
      )
      merged[ancestorPath] = holder.value
      continue
    }
    const descendantPrefix = `${path}.`
    for (const candidate of Object.keys(merged)) {
      if (candidate.startsWith(descendantPrefix) || candidate.startsWith(`${path}[`)) {
        delete merged[candidate]
      }
    }
    merged[path] = value
  }
  return merged
}

function resolveInitialSnapshotFromNativeData(
  target: InternalRuntimeState,
  omitKeys?: string[],
  extraEntries?: Record<string, unknown>,
) {
  const data = (target as any).data
  if ((!data || typeof data !== 'object') && (!extraEntries || !Object.keys(extraEntries).length)) {
    return undefined
  }
  const omitSet = Array.isArray(omitKeys) && omitKeys.length
    ? new Set(omitKeys)
    : undefined
  const snapshot: Record<string, any> = {}
  if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (omitSet?.has(key)) {
        continue
      }
      snapshot[key] = cloneInitialSnapshotValue(value)
    }
  }
  if (extraEntries) {
    for (const [key, value] of Object.entries(extraEntries)) {
      if (omitSet?.has(key)) {
        continue
      }
      snapshot[key] = cloneInitialSnapshotValue(value)
    }
  }
  return snapshot
}

function hasTemplateRuntimeBindings(runtimeApp: RuntimeApp<any, any, any>) {
  return Boolean((runtimeApp as any)?.__wevuHasTemplateRuntimeBindings)
}

type RuntimeSetupFunction<
  D extends object,
  C extends ComputedDefinitions,
  M extends MethodDefinitions,
> = DefineComponentOptions<ComponentPropsOptions, D, C, M>['setup']
  | DefineAppOptions<D, C, M>['setup']

type RuntimeInstanceWithSyncFlush<
  D extends object,
  C extends ComputedDefinitions,
  M extends MethodDefinitions,
> = RuntimeInstance<D, C, M> & {
  __wevu_flushSetupSnapshotSync?: () => void
  __wevu_touchSetupMethodsVersion?: () => void
  __wevu_trackSetupReactiveKey?: (key: string) => void
  __wevu_cloneDispatchedSnapshot?: () => Record<string, any>
}

interface BufferedSetDataSettlement {
  settle: SetDataAdapterSettler
  next: BufferedSetDataSettlement | undefined
}

interface RuntimeMountOptions {
  deferSetData?: boolean
  snapshotOmitKeys?: string[]
  attached?: boolean
  layoutParent?: InternalRuntimeState
}

interface RuntimeRefreshOptions extends RuntimeMountOptions {
  refreshState?: unknown
}

interface IslandRefreshFields {
  __wevuCaptureJsxState?: () => unknown
  __wevuJsxIslandHmrState?: ReadonlyMap<string, { consumed?: boolean }>
}

/** 只通过当前挂载的私有字段交接数据，不让普通页面依赖 JSX 渲染器。 */
function getRefreshFields(proxy: object): IslandRefreshFields | undefined {
  return Reflect.get(proxy, runtimeInstanceFields)
}

/**
 * 挂载运行时实例（框架内部注册流程使用）。
 * @internal
 */
export function mountRuntimeInstance<D extends object, C extends ComputedDefinitions, M extends MethodDefinitions>(
  target: InternalRuntimeState,
  runtimeApp: RuntimeApp<D, C, M>,
  watchMap: WatchMap | undefined,
  setup?: RuntimeSetupFunction<D, C, M>,
  options?: RuntimeMountOptions,
): RuntimeInstance<D, C, M> {
  if (target.__wevu) {
    // 经典 HMR 可能复用宿主页面实例并重新执行页面脚本。此时旧 runtime
    // 仍然存在，但它绑定的是上一轮模块创建的 runtimeApp；继续直接返回会
    // 让新脚本闭包更新一份未被旧 tracker 订阅的 setup 状态。通过统一刷新
    // 路径重建响应式绑定，同时保留宿主实例和已提交的数据快照。
    // 只在应用明确为生产构建时裁剪；未提供 Vite env 的消费者保留刷新兼容。
    if ((import.meta as ImportMetaWithEnv).env?.PROD !== true && target[WEVU_RUNTIME_APP_KEY] && target[WEVU_RUNTIME_APP_KEY] !== runtimeApp) {
      // eslint-disable-next-line ts/no-use-before-define -- refreshRuntimeInstance 统一处理旧实例快照与 facade 复用。
      return refreshRuntimeInstance(target, runtimeApp, watchMap, setup, {
        snapshotOmitKeys: options?.snapshotOmitKeys,
        attached: options?.attached,
      })
    }
    return target.__wevu as RuntimeInstance<D, C, M>
  }
  try {
    // eslint-disable-next-line ts/no-use-before-define -- 统一事务边界覆盖声明注册后、setup 前的挂载失败。
    return mountRuntimeInstanceWithContext(target, runtimeApp, watchMap, setup, options)
  }
  catch (error) {
    try {
      // eslint-disable-next-line ts/no-use-before-define -- 所有挂载失败共用 teardown，不能留下原生声明地址。
      teardownRuntimeInstance(target, { skipHooks: true })
    }
    catch {
      // 保留原始挂载异常，清理异常不能覆盖它。
    }
    throw error
  }
}

function mountRuntimeInstanceWithContext<D extends object, C extends ComputedDefinitions, M extends MethodDefinitions>(
  target: InternalRuntimeState,
  runtimeApp: RuntimeApp<D, C, M>,
  watchMap: WatchMap | undefined,
  setup?: RuntimeSetupFunction<D, C, M>,
  options?: RuntimeRefreshOptions,
) {
  const runtimeSetDataOptions = (
    runtimeApp as typeof runtimeApp & { __wevuSetDataOptions?: SetDataSnapshotOptions }
  ).__wevuSetDataOptions
  const hasScopedSlotBindings = hasTemplateRuntimeBindings(runtimeApp)
  const scopedSlotHooks = hasScopedSlotBindings
    ? requireRuntimeCapability('scopedSlots', 'mountRuntimeInstance(scoped-slot bindings)')
    : undefined
  const scopedSlotState = scopedSlotHooks?.prepareMount(target)
  const templateRefBindings = target.__wevuTemplateRefs
  if (Array.isArray(templateRefBindings) && templateRefBindings.length) {
    requireRuntimeCapability('templateRefs', 'mountRuntimeInstance(template refs)')
  }
  const highFrequencyWarningRequested = isSetDataHighFrequencyWarningRequested(
    runtimeSetDataOptions?.highFrequencyWarning,
  )
  const highFrequencyWarningHooks = highFrequencyWarningRequested
    ? requireRuntimeCapability('setDataHighFrequencyWarning', 'mountRuntimeInstance(setData.highFrequencyWarning)')
    : undefined
  attachRuntimeProvideParentContext(target, runtimeApp, options?.attached, options?.layoutParent)
  safeMarkNoSetData(target)
  const suspendWhenHidden = Boolean(runtimeSetDataOptions?.suspendWhenHidden)
  const targetLabel = typeof (target as any).route === 'string' && (target as any).route
    ? `page:${(target as any).route}`
    : typeof (target as any).is === 'string' && (target as any).is
      ? `component:${(target as any).is}`
      : 'unknown-target'
  const highFrequencyWarning = highFrequencyWarningHooks?.createMonitor({
    option: runtimeSetDataOptions?.highFrequencyWarning,
    targetLabel,
    isInPageScrollHook: () => Number((target as any)[WEVU_PAGE_SCROLL_HOOK_DEPTH_KEY] ?? 0) > 0,
  })
  let visible = true
  let enabled = !options?.deferSetData
  let disposed = false
  let dispatchGeneration = 0
  let pendingPayload: SetDataPayload | undefined
  let pendingSettlementHead: BufferedSetDataSettlement | undefined
  let pendingSettlementTail: BufferedSetDataSettlement | undefined
  let pendingObservers: PhysicalSetDataObserver[] | undefined
  let pendingRawCallbacks: Array<() => void> = []
  const ownsHostCommit = !(WEVU_HOST_COMMIT_PROMISE_KEY in target)
  let pendingHostCommits = 0
  let hostCommitFailed = false
  let hostCommitCause: unknown
  let hostCommitPromise: Promise<void> | undefined
  let resolveHostCommit: (() => void) | undefined
  let rejectHostCommit: ((cause: unknown) => void) | undefined

  const resetHostCommitFailure = () => {
    if (!pendingHostCommits && !pendingPayload && !hostCommitPromise) {
      hostCommitFailed = false
      hostCommitCause = undefined
    }
  }
  const flushHostCommitWaiter = () => {
    if (pendingHostCommits || pendingPayload) {
      return
    }
    if (hostCommitFailed) {
      rejectHostCommit?.(hostCommitCause)
    }
    else {
      resolveHostCommit?.()
    }
    hostCommitPromise = undefined
    resolveHostCommit = undefined
    rejectHostCommit = undefined
  }
  const beginHostCommit = () => {
    if (ownsHostCommit) {
      pendingHostCommits += 1
    }
  }
  const finishHostCommit = (settlement: SetDataAdapterSettlement = 'committed', cause?: unknown) => {
    if (!ownsHostCommit || disposed) {
      return
    }
    if (settlement === 'failed' && !hostCommitFailed) {
      hostCommitFailed = true
      hostCommitCause = cause
    }
    pendingHostCommits -= 1
    flushHostCommitWaiter()
  }
  const failHostCommit = (cause: unknown) => finishHostCommit('failed', cause)
  if (ownsHostCommit) {
    Object.defineProperty(target, WEVU_HOST_COMMIT_PROMISE_KEY, {
      configurable: true,
      enumerable: false,
      get: () => {
        if (!pendingHostCommits && !pendingPayload) {
          return hostCommitFailed ? Promise.reject(hostCommitCause) : undefined
        }
        // 只有实例 $nextTick 消费宿主屏障时才创建 Promise。
        hostCommitPromise ??= new Promise<void>((resolve, reject) => {
          resolveHostCommit = resolve
          rejectHostCommit = reject
        })
        return hostCommitPromise
      },
    })
  }

  const refreshOwnerSnapshot = () => {
    if (scopedSlotState) {
      runtimeCapabilityRegistry.scopedSlots?.refresh(target, scopedSlotState)
    }
  }
  const completeSuccessfulSetData = () => {
    if (disposed) {
      return
    }
    const bindings = target.__wevuTemplateRefs
    if (!runtimeCapabilityRegistry.templateRefs && (!Array.isArray(bindings) || !bindings.length)) {
      if (ownsHostCommit) {
        finishHostCommit()
      }
      return
    }
    requireRuntimeCapability(
      'templateRefs',
      'mountRuntimeInstance(template ref completion)',
    ).schedule(
      target,
      ownsHostCommit ? finishHostCommit : undefined,
      target,
      ownsHostCommit ? failHostCommit : undefined,
    )
  }
  const syncNativeOwnerId = () => {
    if (scopedSlotState) {
      scopedSlotHooks?.syncNativeOwnerId(target, scopedSlotState)
    }
  }
  const appendPendingSettlement = (settle: SetDataAdapterSettler, observer?: PhysicalSetDataObserver) => {
    const record: BufferedSetDataSettlement = {
      settle,
      next: undefined,
    }
    if (pendingSettlementTail) {
      pendingSettlementTail.next = record
    }
    else {
      pendingSettlementHead = record
    }
    pendingSettlementTail = record
    if (observer) {
      (pendingObservers ??= []).push(observer)
    }
  }
  const settlePendingRecords = (
    first: BufferedSetDataSettlement | undefined,
    settlement: SetDataAdapterSettlement,
    cause?: unknown,
  ) => {
    let current = first
    let isFirst = true
    while (current) {
      const next = current.next
      current.next = undefined
      if (settlement === 'failed' && !isFirst) {
        current.settle('abandoned')
      }
      else {
        current.settle(settlement, cause)
      }
      current = next
      isFirst = false
    }
  }
  const dispatchPhysicalSetData = (
    payload: SetDataPayload,
    settle: SetDataAdapterSettler,
    observer?: PhysicalSetDataObserver,
  ) => {
    const generation = dispatchGeneration
    beginHostCommit()
    refreshOwnerSnapshot()
    observeSetDataCompletion({
      observer,
      invoke: (callback) => {
        const setData = resolveNativeSetData(target)
        if (!setData) {
          callback()
          return undefined
        }
        if (observer) {
          observePhysicalDispatch(observer, payload)
        }
        return callNativeSetData(target, setData, payload, callback)
      },
      completion: 'callback',
      settle: (settlement, cause) => {
        if (disposed || generation !== dispatchGeneration) {
          return
        }
        if (settlement !== 'committed') {
          finishHostCommit(settlement, cause)
          settle(settlement, cause)
          return
        }
        // 物理提交已成功，但实例屏障仍需等待原始回调；回调失败不能回滚快照账本。
        try {
          settle(settlement, cause)
        }
        catch (error) {
          finishHostCommit('failed', error)
          throw error
        }
        completeSuccessfulSetData()
      },
    })
  }
  const flushPendingSetData = () => {
    if (!pendingPayload) {
      return
    }
    const payload = pendingPayload
    const settlements = pendingSettlementHead
    const rawCallbacks = pendingRawCallbacks
    pendingPayload = undefined
    pendingSettlementHead = undefined
    pendingSettlementTail = undefined
    pendingRawCallbacks = []
    const observers = pendingObservers
    pendingObservers = undefined
    const observer: PhysicalSetDataObserver | undefined = observers && {
      dispatch: info => observers.forEach(item => item.dispatch(info)),
      returned: returnedAt => observers.forEach(item => item.returned(returnedAt)),
      complete: boundary => observers.forEach(item => item.complete(boundary)),
    }
    dispatchPhysicalSetData(payload, (settlement, cause) => {
      if (settlement === 'committed') {
        try {
          for (const callback of rawCallbacks) {
            callback()
          }
        }
        finally {
          settlePendingRecords(settlements, settlement, cause)
        }
        return
      }
      settlePendingRecords(settlements, settlement, cause)
    }, observer)
  }
  const abandonPendingSetData = () => {
    pendingObservers = undefined
    const settlements = pendingSettlementHead
    pendingPayload = undefined
    pendingSettlementHead = undefined
    pendingSettlementTail = undefined
    pendingRawCallbacks = []
    settlePendingRecords(settlements, 'abandoned')
    flushHostCommitWaiter()
  }
  const bufferPayload = (payload: SetDataPayload) => {
    resetHostCommitFailure()
    pendingPayload = mergeBufferedSetDataPayload(pendingPayload, payload)
  }

  const adapter: AdapterWithSetData = {
    setData(payload: Record<string, any>, callback?: () => void) {
      highFrequencyWarning?.()
      if (!enabled || (suspendWhenHidden && !visible)) {
        bufferPayload(payload)
        if (callback) {
          pendingRawCallbacks.push(callback)
        }
        refreshOwnerSnapshot()
        return undefined
      }

      refreshOwnerSnapshot()
      resetHostCommitFailure()
      beginHostCommit()
      const setData = resolveNativeSetData(target)
      if (!setData) {
        try {
          callback?.()
        }
        catch (cause) {
          finishHostCommit('failed', cause)
          throw cause
        }
        completeSuccessfulSetData()
        return undefined
      }

      let invoking = true
      let callbackCalled = false
      let returnIsAuthoritative = false
      let successHandled = false
      const handleFailure = (cause: unknown) => {
        if (successHandled) {
          return
        }
        successHandled = true
        finishHostCommit('failed', cause)
      }
      const handleSuccess = () => {
        if (successHandled) {
          return
        }
        successHandled = true
        completeSuccessfulSetData()
      }
      const nativeCallback = () => {
        try {
          callback?.()
        }
        catch (cause) {
          handleFailure(cause)
          throw cause
        }
        if (invoking) {
          callbackCalled = true
          return
        }
        if (!returnIsAuthoritative) {
          handleSuccess()
        }
      }
      let result: void | Promise<void>
      try {
        result = callNativeSetData(target, setData, payload, nativeCallback)
      }
      catch (cause) {
        handleFailure(cause)
        throw cause
      }
      invoking = false
      returnIsAuthoritative = Boolean(result && typeof result.then === 'function')
      if (result && typeof result.then === 'function') {
        return result.then(
          () => {
            handleSuccess()
          },
          (cause) => {
            handleFailure(cause)
            throw cause
          },
        )
      }
      if (callbackCalled) {
        handleSuccess()
      }
      return result
    },
    __wevu_dispatchSetData(payload, settle, observer) {
      highFrequencyWarning?.()
      if (disposed) {
        settle('abandoned')
        return
      }
      if (!enabled || (suspendWhenHidden && !visible)) {
        bufferPayload(payload)
        appendPendingSettlement(settle, observer)
        refreshOwnerSnapshot()
        return
      }
      resetHostCommitFailure()
      dispatchPhysicalSetData(payload, settle, observer)
    },
    __wevu_enableSetData(discardPending = false) {
      enabled = true
      if (discardPending) {
        abandonPendingSetData()
        return
      }
      flushPendingSetData()
    },
    __wevu_setVisibility(nextVisible: boolean) {
      visible = nextVisible
      if (visible && enabled) {
        flushPendingSetData()
      }
    },
    __wevu_disposeSetData() {
      if (disposed) {
        return
      }
      disposed = true
      dispatchGeneration += 1
      pendingPayload = undefined
      pendingSettlementHead = undefined
      pendingSettlementTail = undefined
      pendingRawCallbacks = []
      pendingHostCommits = 0
      hostCommitFailed = false
      hostCommitCause = undefined
      flushHostCommitWaiter()
      if (ownsHostCommit) {
        Reflect.deleteProperty(target, WEVU_HOST_COMMIT_PROMISE_KEY)
      }
    },
  }

  const baseMountAdapter = {
    ...adapter,
  }
  defineRuntimeField(baseMountAdapter, '__wevu_reportSetDataError', (error: Error) => {
    callHookList(target, 'onError', [error])
  })
  defineRuntimeField(baseMountAdapter, '__wevu_targetLabel', targetLabel)
  const targetProperties = (target as any).properties
  if (targetProperties && typeof targetProperties === 'object') {
    defineRuntimeField(baseMountAdapter, '__wevu_initialProps', targetProperties)
  }
  if (Array.isArray(options?.snapshotOmitKeys) && options.snapshotOmitKeys.length) {
    defineRuntimeField(baseMountAdapter, '__wevu_snapshotOmitKeys', options.snapshotOmitKeys)
  }
  const initialSnapshot = resolveInitialSnapshotFromNativeData(
    target,
    options?.snapshotOmitKeys,
  )
  if (initialSnapshot && Object.keys(initialSnapshot).length) {
    defineRuntimeField(baseMountAdapter, '__wevu_initialSnapshot', initialSnapshot)
  }
  if (scopedSlotState) {
    defineRuntimeField(baseMountAdapter, '__wevu_initialState', { [WEVU_SLOT_OWNER_ID_KEY]: scopedSlotState.ownerId })
  }
  const shouldDeferInitialSnapshot = Boolean(options?.deferSetData)
    || Boolean(setup)
    || Boolean(targetProperties && typeof targetProperties === 'object' && Object.keys(targetProperties).length > 0)
  if (shouldDeferInitialSnapshot) {
    defineRuntimeField(baseMountAdapter, '__wevu_deferInitialSnapshot', true)
  }
  const runtime = runtimeApp.mount(baseMountAdapter)
  attachRuntimeInstance(runtime as RuntimeInstance<any, any, any>, target)
  const runtimeProxy = runtime?.proxy ?? {}
  if ((import.meta as ImportMetaWithEnv).env?.PROD !== true && options?.refreshState !== undefined) {
    // 延迟首帧时也可能由 setup 或立即执行的 watch 提前求值。
    const fields = getRefreshFields(runtimeProxy)
    if (fields) {
      Object.defineProperty(fields, '__wevuJsxIslandHmrState', { configurable: true, value: options.refreshState })
    }
  }
  const runtimeState = runtime?.state ?? {}
  const runtimeSetupState = runtime?.setupState ?? Object.create(null)
  if (runtimeState && typeof runtimeState === 'object') {
    attachRuntimeRef(runtimeState as Record<string, any>, runtime)
    attachNativeInstanceRef(runtimeState as Record<string, any>, target)
  }
  const runtimeComputed = (runtime as any)?.computed ?? Object.create(null)
  // 防护：适配器可能返回不完整的 runtime（或被插件篡改），此处兜底补齐
  if (!runtime?.methods) {
    try {
      ;(runtime as any).methods = Object.create(null)
    }
    catch {
      // 若对象只读则忽略，后续将使用兜底 runtimeMethods
    }
  }
  const runtimeMethods = runtime?.methods ?? Object.create(null)
  const runtimeWatch = (runtime as any)?.watch ?? (() => createNoopWatchStopHandle())
  const runtimeBindModel = (runtime as any)?.bindModel ?? (() => {})
  const runtimeWithDefaults = {
    ...(runtime ?? {}),
    state: runtimeState,
    setupState: runtimeSetupState,
    proxy: runtimeProxy,
    methods: runtimeMethods,
    computed: runtimeComputed,
    watch: runtimeWatch,
    bindModel: runtimeBindModel,
    snapshot: (runtime as any)?.snapshot ?? (() => Object.create(null)),
    unmount: (runtime as any)?.unmount ?? (() => {}),
  } satisfies RuntimeInstance<any, any, any>
  defineRuntimeField(runtimeWithDefaults, '__wevu_initialRuntimeSnapshot', cloneInitialSnapshotValue(runtimeState))
  const runtimeWithSyncFlush = runtimeWithDefaults as RuntimeInstanceWithSyncFlush<D, C, M>
  const internalRuntimeFields = {
    __wevu_flushSetupSnapshotSync: (runtime as RuntimeInstanceWithSyncFlush<D, C, M>).__wevu_flushSetupSnapshotSync,
    __wevu_touchSetupMethodsVersion: (runtime as RuntimeInstanceWithSyncFlush<D, C, M>).__wevu_touchSetupMethodsVersion,
    __wevu_trackSetupReactiveKey: (runtime as RuntimeInstanceWithSyncFlush<D, C, M>).__wevu_trackSetupReactiveKey,
    __wevu_cloneDispatchedSnapshot: (runtime as RuntimeInstanceWithSyncFlush<D, C, M>).__wevu_cloneDispatchedSnapshot,
    [WEVU_PROPS_DERIVED_KEYS_KEY]: (runtime as any)[WEVU_PROPS_DERIVED_KEYS_KEY],
  }
  for (const [key, value] of Object.entries(internalRuntimeFields)) {
    if (!value) {
      continue
    }
    defineRuntimeField(runtimeWithDefaults, key, value, true)
  }

  defineRuntimeField(target, WEVU_PUBLIC_RUNTIME_KEY, runtimeWithDefaults)
  target.__wevu = runtimeWithDefaults
  const runtimeProps = ensureRuntimeProps(target, runtimeState as Record<string, any>)
  attachRuntimeSlots(runtimeState as Record<string, any>, runtimeProps)

  if (scopedSlotState) {
    scopedSlotHooks?.attachMount(target, runtimeWithDefaults, scopedSlotState, Boolean(options?.deferSetData))
  }
  syncNativeOwnerId()

  if (setup) {
    runRuntimeSetupPhase({
      target,
      runtime,
      runtimeWithDefaults,
      runtimeState: runtimeState as Record<string, any>,
      runtimeProxy: runtimeProxy as Record<string, any>,
      setup,
    })
  }

  const watchStops = watchMap
    ? registerWatches(runtimeWithDefaults, watchMap, target)
    : []
  if (watchStops.length) {
    target[WEVU_WATCH_STOPS_KEY] = watchStops
  }

  if (setup) {
    if ((import.meta as ImportMetaWithEnv).env?.PROD !== true && typeof getMiniProgramRuntimeGlobalObject()?.[WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY]?.trackWevuComponent === 'function') {
      const initialReactiveSetupSnapshot: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(runtimeWithDefaults.setupState ?? {})) {
        if (isReactive(value)) {
          initialReactiveSetupSnapshot[key] = cloneInitialSnapshotValue(value)
        }
      }
      initialReactiveSetupSnapshots.set(runtimeWithDefaults, initialReactiveSetupSnapshot)
    }
    if (!options?.deferSetData) {
      runtimeWithSyncFlush.__wevu_flushSetupSnapshotSync?.()
    }
    if (!options?.deferSetData) {
      refreshOwnerSnapshot()
    }
  }
  else if (
    !options?.deferSetData
    && (target as any).properties
    && typeof (target as any).properties === 'object'
    && Object.keys((target as any).properties).length > 0
  ) {
    runtimeWithSyncFlush.__wevu_flushSetupSnapshotSync?.()
    refreshOwnerSnapshot()
  }

  // 将 runtime.methods 透传到原生实例，供小程序事件处理直接调用
  bridgeRuntimeMethodsToTarget(target, runtime)

  return runtime
}

function preserveRuntimeFacadeIdentity<D extends object, C extends ComputedDefinitions, M extends MethodDefinitions>(
  target: InternalRuntimeState,
  previousRuntime: RuntimeInstance<D, C, M>,
  nextRuntime: RuntimeInstance<D, C, M>,
) {
  for (const key of Reflect.ownKeys(previousRuntime)) {
    if (!Reflect.has(nextRuntime, key)) {
      const descriptor = Reflect.getOwnPropertyDescriptor(previousRuntime, key)
      if (descriptor?.configurable) {
        Reflect.deleteProperty(previousRuntime, key)
      }
    }
  }
  for (const key of Reflect.ownKeys(nextRuntime)) {
    const descriptor = Reflect.getOwnPropertyDescriptor(nextRuntime, key)
    if (!descriptor) {
      continue
    }
    try {
      Reflect.defineProperty(previousRuntime, key, descriptor)
    }
    catch {
      try {
        ;(previousRuntime as any)[key] = (nextRuntime as any)[key]
      }
      catch {
        // 宿主包装对象仍持有旧 runtime 时，保留无法覆盖的只读字段。
      }
    }
  }
  attachRuntimeRef(previousRuntime.state as Record<string, any>, previousRuntime)
  const nextInitialSetupSnapshot = initialReactiveSetupSnapshots.get(nextRuntime)
  if (nextInitialSetupSnapshot) {
    initialReactiveSetupSnapshots.set(previousRuntime, nextInitialSetupSnapshot)
  }
  target.__wevu = previousRuntime
  defineRuntimeField(target, WEVU_PUBLIC_RUNTIME_KEY, previousRuntime)
  return previousRuntime
}

function createRuntimeStateSnapshot(
  runtime: RuntimeInstance<any, any, any>,
  nativeData: Record<string, any> | undefined,
  preferredState?: Record<string, any>,
) {
  const runtimeState = runtime.state as Record<string, any>
  const setupState = runtime.setupState as Record<string, any> | undefined
  const snapshot: Record<string, any> = {}
  for (const key of Object.keys(nativeData ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(runtimeState, key)) {
      continue
    }
    const setupBinding = setupState?.[key]
    if (setupState && Object.prototype.hasOwnProperty.call(setupState, key) && !isRef(setupBinding) && !isReactive(setupBinding)) {
      continue
    }
    if (preferredState && Object.prototype.hasOwnProperty.call(preferredState, key)) {
      snapshot[key] = cloneInitialSnapshotValue(preferredState[key])
      continue
    }
    snapshot[key] = cloneInitialSnapshotValue(isRef(setupBinding) ? setupBinding.value : runtimeState[key])
  }
  return snapshot
}

function syncRuntimeStateFromNativeData(
  target: InternalRuntimeState,
  options?: { includeSetupState?: boolean, nativeData?: Record<string, any>, initialSetupState?: Record<string, unknown> },
) {
  const runtime = target.__wevu
  const runtimeState = runtime?.state as Record<string, any> | undefined
  const setupState = runtime?.setupState as Record<string, any> | undefined
  const nativeData = options?.nativeData ?? (target as any).data as Record<string, any> | undefined
  if (!runtimeState || typeof runtimeState !== 'object' || !nativeData || typeof nativeData !== 'object') {
    return
  }
  const initialRuntimeSnapshot = (runtime as any)?.__wevu_initialRuntimeSnapshot as Record<string, any> | undefined
  for (const [key, value] of Object.entries(nativeData)) {
    if (!key || key === 'undefined') {
      continue
    }
    if (Object.prototype.hasOwnProperty.call(runtimeState, key)) {
      try {
        const setupBinding = setupState?.[key]
        const runtimeValue = cloneInitialSnapshotValue(value)
        if (setupState && Object.prototype.hasOwnProperty.call(setupState, key)) {
          // 普通 setup 值来自当前代码；仅 ref/reactive 绑定承接宿主状态。
          if (!options?.includeSetupState || (!isRef(setupBinding) && !isReactive(setupBinding))) {
            continue
          }
        }
        if (
          !options?.includeSetupState
          && initialRuntimeSnapshot
          && Object.prototype.hasOwnProperty.call(initialRuntimeSnapshot, key)
          && !isDeepEqualValue(runtimeState[key], initialRuntimeSnapshot[key], 20, { keys: 10_000 })
        ) {
          continue
        }
        if (
          !options?.includeSetupState
          && initialRuntimeSnapshot
          && !Object.prototype.hasOwnProperty.call(initialRuntimeSnapshot, key)
        ) {
          continue
        }
        if (isRef(setupBinding)) {
          setupBinding.value = runtimeValue
          continue
        }
        if (isReactive(setupBinding) && runtimeValue && typeof runtimeValue === 'object') {
          restoreReactiveSetupSnapshot(setupBinding, runtimeValue, options?.initialSetupState?.[key])
          continue
        }
        runtimeState[key] = runtimeValue
      }
      catch {
        // DevTools 热更新期间可能带入响应式 state 拒绝写入的临时 data key，跳过即可。
      }
    }
  }
}

export function enableDeferredSetData(
  target: InternalRuntimeState,
  options?: { rehydrateSetupState?: boolean },
) {
  const runtime = target.__wevu
  const adapter = runtime?.adapter as AdapterWithSetData | undefined
  const fields = (import.meta as ImportMetaWithEnv).env?.PROD !== true && options?.rehydrateSetupState && runtime?.proxy
    ? getRefreshFields(runtime.proxy)
    : undefined
  try {
    syncRuntimeStateFromNativeData(target, {
      includeSetupState: options?.rehydrateSetupState,
    })
    adapter?.__wevu_enableSetData?.(true)
    ;(target as any).__wevu?.__wevu_flushSetupSnapshotSync?.()
    if ((import.meta as ImportMetaWithEnv).env?.PROD !== true && fields?.__wevuJsxIslandHmrState) {
      for (const branch of fields.__wevuJsxIslandHmrState.values()) {
        if (!branch.consumed) {
          throw Object.assign(new Error('JSX 局部状态没有匹配的渲染节点，需完整刷新。'), { code: WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE })
        }
      }
    }
  }
  finally {
    // 新脚本未渲染的岛不能在以后的条件分支挂载时取回旧状态。
    if (fields) {
      delete fields.__wevuJsxIslandHmrState
    }
  }
}

export function setRuntimeSetDataVisibility(target: InternalRuntimeState, visible: boolean) {
  const adapter = target.__wevu?.adapter as AdapterWithSetData | undefined
  adapter?.__wevu_setVisibility?.(visible)
}

/**
 * 卸载运行时实例（框架内部注册流程使用）。
 * @internal
 */
export function teardownRuntimeInstance(target: InternalRuntimeState, options?: {
  skipHooks?: boolean
  preserveNativeDeclarationChildren?: boolean
}) {
  const runtime = target.__wevu

  const stops = target[WEVU_WATCH_STOPS_KEY]
  const effectScope = target[WEVU_EFFECT_SCOPE_KEY]

  runTeardownSteps([
    () => {
      if (!options?.skipHooks && runtime && target[WEVU_HOOKS_KEY]?.[WEVU_ON_BEFORE_UNMOUNT_HOOK]) {
        if (effectScope?.active) {
          effectScope.run(() => callHookList(target, WEVU_ON_BEFORE_UNMOUNT_HOOK))
        }
        else {
          const teardownScope = createEffectScope(true)
          runTeardownSteps([
            () => teardownScope.run(() => callHookList(target, WEVU_ON_BEFORE_UNMOUNT_HOOK)),
            () => teardownScope.stop(),
          ])
        }
      }
    },
    ...((!(import.meta as ImportMetaWithEnv).env?.PLATFORM || (import.meta as ImportMetaWithEnv).env?.PLATFORM === 'weapp')
      && target[WEVU_NATIVE_SLOT_CONTEXT_KEY] === true
      ? [() => releaseNativeDeclaration(target, options?.preserveNativeDeclarationChildren)]
      : []),
    () => runtimeCapabilityRegistry.scopedSlots?.teardown(target),
    () => {
      if (Array.isArray(target.__wevuTemplateRefs) && target.__wevuTemplateRefs.length > 0) {
        requireRuntimeCapability('templateRefs', 'teardownRuntimeInstance(template refs)').clear(target)
      }
    },
    () => {
      // 触发卸载钩子（仅在 teardown 首次执行时触发）
      if (!options?.skipHooks && runtime && target[WEVU_HOOKS_KEY]) {
        callHookList(target, 'onUnload', [])
      }
    },
    () => {
      // 清理注册的生命周期钩子
      if (target[WEVU_HOOKS_KEY]) {
        target[WEVU_HOOKS_KEY] = undefined
      }
    },
    () => {
      if (Array.isArray(stops)) {
        for (const stop of stops) {
          try {
            stop()
          }
          catch {
            // 避免 teardown 中断：单个 stop 失败不阻塞其他清理
          }
        }
      }
    },
    () => {
      target[WEVU_WATCH_STOPS_KEY] = undefined
    },
    () => {
      effectScope?.stop()
    },
    () => {
      target[WEVU_EFFECT_SCOPE_KEY] = undefined
    },
    () => runtime?.unmount(),
    () => {
      const adapter = runtime?.adapter as AdapterWithSetData | undefined
      adapter?.__wevu_disposeSetData?.()
    },
    () => {
      delete (target as any)[WEVU_SETUP_CONTEXT_INSTANCE_KEY]
      delete (target as any)[WEVU_EXPOSED_KEY]
    },
    () => {
      delete target.__wevu
    },
    () => {
      if (WEVU_PUBLIC_RUNTIME_KEY in target) {
        delete (target as any)[WEVU_PUBLIC_RUNTIME_KEY]
      }
    },
    () => {
      // 只解除宿主引用，不清空 provides 或撤销用户已持有的注入对象。
      delete target[WEVU_PARENT_INSTANCE_KEY]
    },
    () => {
      delete target[WEVU_PROVIDES_KEY]
    },
    () => {
      delete target[WEVU_RUNTIME_APP_KEY]
    },
  ])
}

/**
 * 重建运行时实例，同时保持宿主包装对象持有的 runtime facade 身份稳定。
 * @internal
 */
export function refreshRuntimeInstance<D extends object, C extends ComputedDefinitions, M extends MethodDefinitions>(
  target: InternalRuntimeState,
  runtimeApp: RuntimeApp<D, C, M>,
  watchMap: WatchMap | undefined,
  setup?: RuntimeSetupFunction<D, C, M>,
  options?: { snapshotOmitKeys?: string[], stateSnapshot?: Record<string, any>, attached?: boolean, refreshState?: unknown },
): RuntimeInstance<D, C, M> {
  const previousRuntime = target.__wevu as RuntimeInstance<D, C, M> | undefined
  const initialSetupState = previousRuntime ? initialReactiveSetupSnapshots.get(previousRuntime) : undefined
  const previousRuntimeState = previousRuntime
    ? createRuntimeStateSnapshot(previousRuntime, (target as any).data, options?.stateSnapshot)
    : undefined
  // 页面上方的 layout 由独立挂载插入；HMR 仅在本次重建期间保留仍存活的 layout。
  const parent = target[WEVU_PARENT_INSTANCE_KEY]
  const layoutParent = parent && isRuntimeLayoutComponentTarget(parent) ? parent : undefined
  const mountOptions: RuntimeRefreshOptions = {
    deferSetData: true,
    snapshotOmitKeys: options?.snapshotOmitKeys,
    attached: options?.attached,
    layoutParent,
  }
  if ((import.meta as ImportMetaWithEnv).env?.PROD !== true) {
    // 同一 WebView 的新包装对象没有旧 proxy；优先使用桥接器在更新前捕获的局部状态。
    if (options?.refreshState !== undefined) {
      mountOptions.refreshState = options.refreshState
    }
    else if (previousRuntime?.proxy && getMiniProgramRuntimeGlobalObject()?.[WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY]?.isApplying?.()) {
      mountOptions.refreshState = getRefreshFields(previousRuntime.proxy)?.__wevuCaptureJsxState?.()
    }
  }
  teardownRuntimeInstance(target, { skipHooks: true, preserveNativeDeclarationChildren: true })
  const nextRuntime = mountRuntimeInstance(target, runtimeApp, watchMap, setup, mountOptions)
  const stateSnapshot = previousRuntimeState ?? (options?.stateSnapshot
    ? createRuntimeStateSnapshot(nextRuntime, options.stateSnapshot, options.stateSnapshot)
    : undefined)
  if (stateSnapshot) {
    const nativeData = (target as any).data
    if (nativeData && typeof nativeData === 'object') {
      Object.assign(nativeData, cloneInitialSnapshotValue(stateSnapshot))
    }
    syncRuntimeStateFromNativeData(target, {
      includeSetupState: true,
      nativeData: stateSnapshot,
      initialSetupState,
    })
  }
  if (!previousRuntime || previousRuntime === nextRuntime) {
    return nextRuntime
  }
  return preserveRuntimeFacadeIdentity(target, previousRuntime, nextRuntime)
}
