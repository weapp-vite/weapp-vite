import type { WevuJsxContext } from '../jsxTypes'
import type { EffectScope } from '../reactivity'
import type { ReactiveEffect } from '../reactivity/core'
import type { IslandHandler } from './jsxIslandEvents'
import { WEVU_JSX_ISLAND_HANDLER_MAP_KEY } from '@weapp-core/constants'
import { isRef, markRaw, onScopeDispose } from '../reactivity'
import { publishInputEffects, runOutsideEffect, stageInputEffects } from '../reactivity/core'
import { hasOwn } from '../utils'
import { runtimeInstanceFields } from './app/context'
import { runTeardownSteps } from './teardown'

export interface IslandComponentState {
  scope: EffectScope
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

/** 只向宿主发布已完成的树。先摘除旧引用，再挂接新引用，避免同一 ref 换组件后被旧实例清空。 */
function retire(previous: Frame, next?: Frame) {
  const steps: Array<() => void> = []
  for (const [instance, prior] of previous.components) {
    const current = next?.components.get(instance)
    const ref = prior.raw.ref
    if (ref != null && prior.exposed && (ref !== current?.raw.ref || !current?.exposed)) {
      steps.push(() => setRef(ref, null))
    }
    if (!current) {
      steps.push(() => instance.scope.stop())
    }
  }
  for (const [instance, { raw, exposed }] of next?.components ?? []) {
    const prior = previous.components.get(instance)
    if (raw.ref != null && exposed && (raw.ref !== prior?.raw.ref || exposed !== prior?.exposed)) {
      steps.push(() => setRef(raw.ref, exposed))
    }
  }
  if (steps.length) {
    try {
      runOutsideEffect(() => runTeardownSteps(steps))
    }
    catch (error) {
      // 已提交的树不能因用户清理回调而中断 setData，否则点击目标与画面属于不同的帧。
      // eslint-disable-next-line no-console -- 卸载阶段只有已提交的新树，不再有可回滚的旧实例。
      console.error('[wevu] JSX 组件引用或作用域清理失败', error)
    }
  }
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

  constructor(owner: unknown, readonly islandId: string) {
    this.table = getHandlers(owner)
    this.before = this.table.islands.get(islandId) ?? createFrame()
    this.next = createFrame(this.before)
    this.node = this.next.root
    this.previous = this.before.root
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
    const siblings = parent.children ??= new Map()
    // 无 key 的位置序号不能与用户的数字 key、字符串 key 互相匹配。
    const identity = key == null ? position : typeof key === 'symbol' ? key : `${typeof key}:${key}`
    if (siblings.has(identity)) {
      throw new Error(`JSX 动态岛 ${this.islandId} 的同级节点存在重复 key: ${String(key)}`)
    }
    const old = oldParent?.children?.get(identity)
    this.previous = old && old.type === type ? old : undefined
    this.node = { id: this.previous?.id ?? this.next.nextNode++, type }
    siblings.set(identity, this.node)
    try {
      return render()
    }
    finally {
      this.node = parent
      this.previous = oldParent
    }
  }

  commit() {
    for (const id of Object.keys(this.before.handlers)) {
      delete this.table[id]
    }
    Object.assign(this.table, this.next.handlers)
    this.table.islands.set(this.islandId, this.next)
    retire(this.before, this.next)
    if (this.pending) {
      publishInputEffects(this.pending)
    }
  }

  abort() {
    const steps: Array<() => void> = []
    for (const instance of this.next.components.keys()) {
      const prior = this.before.components.get(instance)
      steps.push(prior ? () => stageInputEffects(this.pending!, () => syncInputs(instance, prior)) : () => instance.scope.stop())
    }
    runOutsideEffect(() => runTeardownSteps(steps))
  }
}
