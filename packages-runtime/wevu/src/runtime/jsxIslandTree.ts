import type { WevuJsxContext } from '../jsxTypes'
import type { EffectScope } from '../reactivity'
import type { ReactiveEffect } from '../reactivity/core'
import type { IslandHandler } from './jsxIslandEvents'
import type { SavedBranch } from './jsxIslandRefresh'
import type { InternalRuntimeState } from './types'
import { WEVU_JSX_ISLAND_HANDLER_MAP_KEY, WEVU_NATIVE_INSTANCE_KEY, WEVU_ON_BEFORE_UNMOUNT_HOOK, WEVU_ON_UPDATED_HOOK } from '@weapp-core/constants'
import { isRef, markRaw, onScopeDispose } from '../reactivity'
import { publishInputEffects, runOutsideEffect, stageInputEffects } from '../reactivity/core'
import { hasOwn } from '../utils'
import { runtimeInstanceFields } from './app/context'
import { callHookList, getCurrentInstance, getCurrentSetupContext, setCurrentInstance, setCurrentSetupContext } from './hooks/base'
import { assertRestored, captureIslandState, consumeSavedBranch, restoreCursor, withSetupBindings } from './jsxIslandRefresh'
import { runTeardownSteps } from './teardown'

type ImportMetaWithEnv = ImportMeta & { env?: { PROD?: boolean } }

export function withIslandContext<T>(instance: InternalRuntimeState | undefined, context: WevuJsxContext | undefined, run: () => T): T {
  const previous = getCurrentSetupContext()
  const parent = getCurrentInstance()
  setCurrentSetupContext(context)
  setCurrentInstance(instance)
  try {
    return run()
  }
  finally {
    setCurrentInstance(parent)
    setCurrentSetupContext(previous)
  }
}

export interface IslandComponentState {
  scope: EffectScope & { pendingMount?: Set<ReactiveEffect> }
  instance: InternalRuntimeState
  bindings?: object[]
  defaults?: Record<string, unknown>
  emitted?: Set<string>
  props: Record<string, unknown>
  raw: Record<string, unknown>
  context: WevuJsxContext
  setup?: unknown
  exposed?: object
}

interface Inputs {
  raw: Record<string, unknown>
  props: Record<string, unknown>
  attrs: Record<string, unknown>
  slots: WevuJsxContext['slots']
  exposed?: object
}

function updateBindings(target: Record<string, unknown>, source: Record<string, unknown>) {
  for (const name of Object.keys(target)) {
    if (!hasOwn(source, name)) {
      delete target[name]
    }
  }
  Object.assign(target, source)
}

/** setup 持有原对象。先同步输入再统一触发依赖，失败时用已提交帧恢复。 */
function syncInputs(state: IslandComponentState, inputs: Inputs) {
  state.raw = inputs.raw
  state.exposed = inputs.exposed
  updateBindings(state.context.slots, inputs.slots)
  updateBindings(state.props, inputs.props)
  if (inputs.props !== inputs.attrs) {
    updateBindings(state.context.attrs, inputs.attrs)
  }
}

interface Branch {
  id: number
  type: unknown
  children?: Map<PropertyKey, Branch>
  first?: Branch
  component?: IslandComponentState
  events?: Record<string, string>
  once?: Map<string, { called: boolean }>
}

interface Frame {
  root: Branch
  components: Map<IslandComponentState, Inputs>
  handlers: Record<string, IslandHandler>
  nextNode: number
  nextEvent: number
}

function setRef(target: unknown, value: object | null) {
  if (typeof target === 'function') {
    target(value)
  }
  else if (isRef(target)) {
    target.value = value
  }
}

function callLifecycle(state: IslandComponentState, hook: string) {
  const { instance, context, scope } = state
  const call = () => withIslandContext(instance, context, () => callHookList(instance, hook))
  if (scope.active) {
    scope.run(call)
  }
  else {
    call()
  }
}

function finishSteps(steps: Array<() => void>) {
  if (!steps.length) {
    return
  }
  try {
    runOutsideEffect(() => runTeardownSteps(steps))
  }
  catch (error) {
    // eslint-disable-next-line no-console -- 已提交的宿主帧不能因旧实例清理失败而回滚。
    console.error('[wevu] JSX 组件引用或作用域清理失败', error)
  }
}

function retire(previous: Frame, next?: Frame) {
  const steps: Array<() => void> = []
  const removed: IslandComponentState[] = []
  for (const [instance, prior] of previous.components) {
    const current = next?.components.get(instance)
    const ref = prior.raw.ref
    if (ref != null && prior.exposed && (ref !== current?.raw.ref || !current?.exposed)) {
      steps.push(() => setRef(ref, null))
    }
    if (!current) {
      removed.push(instance)
      steps.push(() => callLifecycle(instance, WEVU_ON_BEFORE_UNMOUNT_HOOK))
    }
  }
  for (const instance of removed.reverse()) {
    steps.push(() => instance.scope.stop(), () => callLifecycle(instance, 'onUnload'))
  }
  finishSteps(steps)
}

function attach(previous: Frame, next: Frame) {
  const steps: Array<() => void> = []
  const hooks: Array<() => void> = []
  for (const [instance, { raw, exposed }] of next.components) {
    const prior = previous.components.get(instance)
    if (raw.ref != null && exposed && (raw.ref !== prior?.raw.ref || exposed !== prior?.exposed)) {
      steps.push(() => setRef(raw.ref, exposed))
    }
    if (instance.instance.__wevuHooks) {
      hooks.push(() => callLifecycle(instance, prior ? WEVU_ON_UPDATED_HOOK : 'onReady'))
    }
  }
  finishSteps(steps)
  finishSteps(hooks.reverse())
}

type Handlers = Record<string, IslandHandler> & { islands: Map<string, Frame> }

function getHandlers(target: any): Handlers {
  const owner = target?.[runtimeInstanceFields] ?? target
  const existing = owner?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
  if (existing) {
    return existing
  }
  const handlers: Handlers = markRaw(Object.create(null))
  const islands = new Map<string, Frame>()
  Object.defineProperty(handlers, 'islands', { value: islands })
  if ((import.meta as ImportMetaWithEnv).env?.PROD !== true && target?.[runtimeInstanceFields]) {
    owner.__wevuCaptureJsxState = () => captureIslandState(islands)
  }
  onScopeDispose(() => {
    if (owner?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY] === handlers) {
      delete owner[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
    }
    const frames = [...islands.values()]
    islands.clear()
    for (const id of Object.keys(handlers)) {
      delete handlers[id]
    }
    runTeardownSteps(frames.map(frame => () => retire(frame)))
  })
  if (owner && (typeof owner === 'object' || typeof owner === 'function')) {
    Object.defineProperty(owner, WEVU_JSX_ISLAND_HANDLER_MAP_KEY, { value: handlers, configurable: true, writable: true })
  }
  return handlers
}

function createFrame(previous?: Frame): Frame {
  return {
    root: { id: -1, type: null },
    nextNode: previous?.nextNode ?? 0,
    nextEvent: previous?.nextEvent ?? 0,
    components: new Map(),
    handlers: Object.create(null),
  }
}

/** 每个岛只保留上一棵已提交树；用户 key 只在同一父节点内比较，不直接拼入宿主模板或 dataset。 */
export class IslandTree {
  private readonly table: Handlers
  private readonly before: Frame
  private pending?: Set<ReactiveEffect>
  readonly next: Frame
  node: Branch
  previous?: Branch
  private saved?: SavedBranch
  private restoreRoot?: SavedBranch
  readonly parent?: InternalRuntimeState

  constructor(owner: unknown, readonly islandId: string) {
    this.table = getHandlers(owner)
    this.parent = getCurrentInstance() ?? (owner as any)?.[WEVU_NATIVE_INSTANCE_KEY]
    if ((import.meta as ImportMetaWithEnv).env?.PROD !== true) {
      const restored = (owner as any)?.[runtimeInstanceFields]?.__wevuJsxIslandHmrState
      this.restoreRoot = restored?.get(islandId)
      this.saved = restoreCursor(this.restoreRoot)
    }
    this.before = this.table.islands.get(islandId) ?? createFrame()
    this.next = createFrame(this.before)
    this.node = this.next.root
    this.previous = this.before.root
  }

  setup(state: IslandComponentState, run: () => unknown) {
    return runOutsideEffect(() => state.scope.run(() => (import.meta as ImportMetaWithEnv).env?.PROD === true
      ? run()
      : withSetupBindings(state, this.saved, run)))
  }

  complete() {
    if ((import.meta as ImportMetaWithEnv).env?.PROD !== true) {
      assertRestored(this.saved)
      if (this.restoreRoot && this.node === this.next.root) {
        this.restoreRoot.consumed = true
      }
    }
  }

  bind(state: IslandComponentState, inputs: Inputs) {
    this.node.component = state
    this.next.components.set(state, inputs)
    if (this.previous?.component) {
      stageInputEffects(this.pending ??= new Set(), () => syncInputs(state, inputs))
    }
  }

  visit<T>(type: unknown, key: unknown, position: number, render: () => T): T {
    const parent = this.node
    const oldParent = this.previous
    // 单子节点和文本叶的父节点不必分配 Map。无 key 序号与用户 key 独立。
    const first = key == null && position === 0
    const siblings = first ? undefined : parent.children ??= new Map()
    const identity = key == null ? position : typeof key === 'symbol' ? key : `${typeof key}:${key}`
    if (first ? parent.first : siblings!.has(identity)) {
      throw new Error(`JSX 动态岛 ${this.islandId} 的同级节点存在重复 key: ${String(key)}`)
    }
    const old = first ? oldParent?.first : oldParent?.children?.get(identity)
    this.previous = old && old.type === type ? old : undefined
    this.node = { id: this.previous?.id ?? this.next.nextNode++, type }
    if (first) {
      parent.first = this.node
    }
    else {
      siblings!.set(identity, this.node)
    }
    const saved = this.saved
    if ((import.meta as ImportMetaWithEnv).env?.PROD !== true && saved) {
      this.saved = consumeSavedBranch(saved, identity, type)
    }
    try {
      const result = render()
      if (saved) {
        this.complete()
      }
      return result
    }
    finally {
      this.saved = saved
      this.node = parent
      this.previous = oldParent
    }
  }

  private suspended = false

  suspend() {
    if (this.suspended) {
      return
    }
    this.suspended = true
    for (const instance of this.next.components.keys()) {
      const prior = this.before.components.get(instance)
      if (prior) {
        stageInputEffects(this.pending!, () => syncInputs(instance, prior))
      }
      else {
        instance.scope.pendingMount = this.pending ??= new Set()
      }
    }
  }

  install() {
    if (this.suspended) {
      for (const [instance, inputs] of this.next.components) {
        if (this.before.components.has(instance)) {
          stageInputEffects(this.pending!, () => syncInputs(instance, inputs))
        }
        else {
          instance.scope.pendingMount = undefined
        }
      }
    }
    const { handlers } = this.next
    for (const id of Object.keys(this.before.handlers)) {
      if (!handlers[id]) {
        delete this.table[id]
      }
    }
    for (const id of Object.keys(handlers)) {
      if (this.table[id] !== handlers[id]) {
        this.table[id] = handlers[id]!
      }
    }
    this.table.islands.set(this.islandId, this.next)
  }

  detach() {
    if (this.before.components.size) {
      retire(this.before, this.next)
    }
  }

  finish() {
    if (this.next.components.size) {
      attach(this.before, this.next)
    }
    if (this.pending) {
      publishInputEffects(this.pending)
    }
  }

  abort() {
    const steps: Array<() => void> = []
    for (const instance of this.next.components.keys()) {
      const prior = this.before.components.get(instance)
      if (!prior) {
        steps.push(() => instance.scope.stop())
      }
      else if (!this.suspended) {
        steps.push(() => stageInputEffects(this.pending!, () => syncInputs(instance, prior)))
      }
    }
    runOutsideEffect(() => runTeardownSteps(steps))
  }
}
