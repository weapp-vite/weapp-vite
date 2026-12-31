import type { WevuJsxContext, WevuJsxVNode } from '../jsxTypes'
import type { IslandEventMode } from './jsxIslandEvents'
import type { InputOptions } from './jsxIslandProps'
import type { IslandComponentState } from './jsxIslandTree'
import { camelize, isPlainObject, toHandlerKey } from '@vue/shared'
import { WEVU_JSX_ISLAND_HANDLER_MAP_KEY, WEVU_ON_BEFORE_UPDATE_HOOK, WEVU_PARENT_INSTANCE_KEY } from '@weapp-core/constants'
import { effectScope, isProxy, shallowReactive, unref } from '../reactivity'
import { runOutsideEffect } from '../reactivity/core'
import { hasOwn, hyphenate } from '../utils'
import { inheritStopModifier } from './emit'
import { callHookList, getCurrentInstance, getCurrentSetupContext } from './hooks/base'
import { IslandBatch } from './jsxIslandBatch'
import { componentEmit, eventHandler, eventMode, eventNameFromProp, handlerBinding, hostHandler, modelValue, nativeValue, resolveHandlerId } from './jsxIslandEvents'
import { componentInputs, inheritedAttrs } from './jsxIslandProps'
import { IslandTree, withIslandContext } from './jsxIslandTree'
import { getInstanceProvides } from './provideContext'
import { runTeardownSteps } from './teardown'

export { withKeys, withModifiers } from './emit'
export { toDisplayString } from '@vue/shared'

export const Fragment = Symbol.for('wevu.jsx.fragment')
const Text = Symbol.for('wevu.jsx.text')

export interface WevuJsxIslandNode {
  key?: number
  children?: WevuJsxIslandNode[]
  events?: Record<string, string>
  eventModes?: Record<string, IslandEventMode>
  kind: 'element' | 'fragment' | 'text'
  props?: Record<string, any>
  tag?: string
  text?: string
}

export interface WevuJsxIslandAdapters {
  maxDepth?: number
  normalizeClass: (value: unknown) => string
  normalizeStyle: (value: unknown) => string
}

export function createVNode(type: unknown, props?: Record<string, any> | null, children?: unknown): WevuJsxVNode {
  if (typeof type === 'string' && props && 'textContent' in props) {
    children = [props.textContent]
  }
  else if (typeof children === 'function') {
    children = { default: children }
  }
  return { type, props, children }
}

/** 文本叶子与可携带样式、事件的原生 <text> 必须分开。 */
export function createTextVNode(text: unknown): WevuJsxVNode {
  return createVNode(Text, null, String(text ?? ''))
}

/** 小程序没有注释占位节点，未命中的条件分支不参与渲染。 */
export function createCommentVNode() {
  return null
}

export function isVNode(value: unknown): value is WevuJsxVNode {
  return !!value && typeof value === 'object' && 'type' in value
}

/** 只求值编译器传入的惰性子节点，保留宿主可直接消费的原始值和数组。 */
export function normalizeVNode(value: unknown): unknown {
  const child = typeof value === 'function' ? value() : value
  return child == null || typeof child === 'boolean' ? createCommentVNode() : child
}

/** 函数是默认插槽，具名插槽保持原对象；普通子节点可由编译器延迟读取。 */
export function normalizeSlots(value: unknown, fallback?: () => unknown) {
  if (isPlainObject(value) && !isVNode(value)) {
    return value
  }
  return { default: typeof value === 'function' ? value : fallback ?? (() => Array.isArray(value) ? value : [value]) }
}

/** 展开响应式属性时先读取快照，避免后续规范化写回数据源。 */
export function guardReactiveProps(props: WevuJsxVNode['props']) {
  return props && (isProxy(props) || Object.isFrozen(props)) ? { ...props } : props
}

// 开发模式保留模块边界，不能从 @vue/runtime-core 导入列表和插槽工具，否则会一并启动 Vue HMR。
interface DynamicSlot {
  name: string
  fn: (...args: any[]) => unknown
}

/** 上游为 v-if 和 v-for 插槽分别生成可选描述符和描述符数组。 */
type DynamicSlotEntry = DynamicSlot | DynamicSlotEntry[] | null | undefined

export function createSlots(slots: Record<string, unknown>, dynamic: DynamicSlotEntry[]) {
  for (const entry of dynamic) {
    if (Array.isArray(entry)) {
      createSlots(slots, entry)
    }
    else if (entry) {
      slots[entry.name] = entry.fn
    }
  }
  return slots
}

/** 与静态模板一致，数值循环的值从 1 起，索引从 0 起。 */
export function renderList(source: unknown, render: (value: unknown, key: string | number, index?: number) => unknown) {
  if (typeof source === 'number') {
    return Number.isSafeInteger(source) && source > 0 ? Array.from({ length: source }, (_, i) => render(i + 1, i)) : []
  }
  if (typeof source === 'string' || Array.isArray(source)) {
    return Array.from({ length: source.length }, (_, i) => render(source[i], i))
  }
  if (!source || typeof source !== 'object') {
    return []
  }
  if (Symbol.iterator in source && typeof source[Symbol.iterator] === 'function') {
    return Array.from(source as Iterable<unknown>, render)
  }
  return Object.keys(source).map((key, index) => render(Reflect.get(source, key), key, index))
}

function hasSlotContent(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasSlotContent)
  }
  if (isVNode(value) && value.type === Fragment) {
    return hasSlotContent(value.children)
  }
  return value != null && typeof value !== 'boolean'
}

/** 空分支和仅含空节点的片段都回退；数值 0 与空字符串仍是有效文本。 */
export function renderSlot(slots: Record<string, unknown>, name: string, props: Record<string, unknown> = {}, fallback?: () => unknown) {
  const slot = slots[name]
  const content = typeof slot === 'function' ? slot(props) : undefined
  return fallback && !hasSlotContent(content) ? fallback() : content
}

export function mergeProps(...sources: Array<Record<string, any> | null | undefined>) {
  const output: Record<string, any> = {}
  for (const source of sources) {
    if (!source) {
      continue
    }
    for (const [key, value] of Object.entries(source)) {
      if (key === 'class' && output.class) {
        output.class = [output.class, value]
      }
      else if (key === 'style' && output.style) {
        output.style = [output.style, value]
      }
      else if (eventNameFromProp(key)) {
        const previous = output[key]
        if (value && previous !== value && !(Array.isArray(previous) && previous.includes(value))) {
          output[key] = previous ? ([] as unknown[]).concat(previous, value) : value
        }
      }
      else {
        output[key] = value
      }
    }
  }
  return output
}

export function toHandlers(events: Record<string, unknown> | null | undefined) {
  const output: Record<string, unknown> = {}
  if (events) {
    for (const name of Object.keys(events)) {
      output[toHandlerKey(name)] = events[name]
    }
  }
  return output
}

export function resolveComponent(name: string) {
  return name
}

export const vShow = 'show'
export const vModelText = 'model-text'
export const vModelCheckbox = 'model-checkbox'
export const vModelDynamic = 'model-dynamic'
export const vModelRadio = 'model-radio'
export const vModelSelect = 'model-select'

export function withDirectives(vnode: WevuJsxVNode, directives: unknown[]) {
  const props = { ...(vnode.props ?? {}) }
  for (const raw of directives) {
    if (!Array.isArray(raw)) {
      continue
    }
    const [directive, value, argument, modifiers] = raw
    if (directive === vShow) {
      props.hidden = !value
      continue
    }
    if (
      directive === vModelText
      || directive === vModelCheckbox
      || directive === vModelDynamic
      || directive === vModelRadio
      || directive === vModelSelect
    ) {
      const modelName = typeof argument === 'string' && argument ? argument : 'modelValue'
      const key = hasOwn(props, `onUpdate:${modelName}`) ? `onUpdate:${modelName}` : `onUpdate:${camelize(modelName)}`
      const updater = eventHandler(props[key])
      // 原生更新器只由 input/change 调用，不能再作为组件的 update:* 事件注册。
      delete props[key]
      if (modelName !== 'modelValue') {
        props[modelName] = value
      }
      const checkbox = directive === vModelCheckbox || props.type === 'checkbox' || vnode.type === 'checkbox' || vnode.type === 'switch'
      if (checkbox) {
        props.checked = value
      }
      else {
        props.value = value
      }
      if (updater) {
        const text = directive === vModelText || (directive === vModelDynamic && !checkbox
          && props.type !== 'radio' && vnode.type !== 'select' && vnode.type !== 'radio' && vnode.type !== 'picker' && vnode.type !== 'slider')
        const eventName = text && !modifiers?.lazy ? 'onInput' : 'onChange'
        const listener = eventHandler(props[eventName])
        props[eventName] = inheritStopModifier(props[eventName], function (this: unknown, event: unknown) {
          updater.call(this, modelValue(nativeValue(event), modifiers))
          return listener?.call(this, event)
        })
      }
    }
  }
  return { ...vnode, props }
}

export function resolveDirective(name: string) {
  return name
}

interface IslandRender {
  tree: IslandTree
  adapters: WevuJsxIslandAdapters
}

function isSlot(name: string, value: unknown) {
  return !name.startsWith('_') && name !== '$stable' && value != null
}

function componentSlots(children: unknown): WevuJsxContext['slots'] {
  const slots: WevuJsxContext['slots'] = Object.create(null)
  if (children == null || typeof children === 'boolean') {
    return slots
  }
  const owner = getCurrentSetupContext<WevuJsxContext>()
  const instance = getCurrentInstance()
  for (const [name, slot] of Object.entries(normalizeSlots(children))) {
    if (isSlot(name, slot)) {
      slots[name] = (...args) => {
        const render = () => typeof slot === 'function' ? slot(...args) : slot
        // 页面根没有局部 setup 上下文，也不能借用消费插槽的子组件。
        const content = withIslandContext(instance, owner, render)
        return Array.isArray(content) ? content : content == null || typeof content === 'boolean' ? [] : [content]
      }
    }
  }
  return slots
}

type ComponentProps = Record<string, unknown>
interface IslandOptions extends InputOptions {
  setup?: (props: ComponentProps, context: WevuJsxContext) => unknown
  render?: (instance: ComponentProps) => unknown
}

type IslandComponent = IslandOptions | (IslandOptions & ((props: ComponentProps, context: WevuJsxContext) => unknown))

const warnedLegacyFunctionalSlotComponents = new WeakSet<(...args: any[]) => unknown>()

/**
 * 检测函数式组件是否沿用旧版 `(props, slots)` 签名直接从第二参数读取插槽。
 * 保持 Vue 3 `SetupContext` 语义纯净，不做隐式兼容，每个组件函数最多警告一次。
 */
function guardFunctionalComponentContext(component: (...args: any[]) => unknown, context: WevuJsxContext): WevuJsxContext {
  if (
    warnedLegacyFunctionalSlotComponents.has(component)
    || (component.length < 2 && Object.keys(context.slots).length === 0)
  ) {
    return context
  }
  return new Proxy(context, {
    get(target, prop, receiver) {
      if (
        typeof prop === 'string'
        && !(prop in target)
        && (prop === 'default' || hasOwn(target.slots, prop))
        && !warnedLegacyFunctionalSlotComponents.has(component)
      ) {
        warnedLegacyFunctionalSlotComponents.add(component)
        const name = component.name || 'AnonymousComponent'
        // eslint-disable-next-line no-console
        console.warn(
          `[wevu] 函数式组件 "${name}" 直接在第二参数 context 上访问了插槽 "${prop}"。`
          + `JSX 函数式组件现已对齐 Vue 3 SetupContext 签名，请将 (props, slots) => slots.${prop}() 迁移为 (props, { slots }) => slots.${prop}()。`,
        )
      }
      return Reflect.get(target, prop, receiver)
    },
  })
}

function renderComponent(component: IslandComponent, raw: ComponentProps, children: unknown, render: IslandRender, depth: number, slot?: string) {
  const { tree } = render
  const slots = componentSlots(children)
  const prior = tree.previous?.component
  const state: IslandComponentState = prior ?? {
    scope: effectScope(true),
    instance: { [WEVU_PARENT_INSTANCE_KEY]: getCurrentInstance() ?? tree.parent },
    raw,
    props: shallowReactive({}),
    context: {
      slots: shallowReactive(Object.create(null)),
      attrs: shallowReactive({}),
      emit(name, ...args) {
        if (state.scope.active) {
          componentEmit(state, name, args)
        }
      },
      expose(value = {}) {
        state.exposed = value
      },
    },
  }
  const { context, instance } = state
  return withIslandContext(instance, context, () => {
    if (!prior) {
      const parent = instance[WEVU_PARENT_INSTANCE_KEY]
      if (parent) {
        getInstanceProvides(parent)
      }
    }
    const { props, attrs } = componentInputs(component, raw, state)
    if (!prior) {
      Object.assign(state.props, props)
      Object.assign(context.slots, slots)
      if (props === attrs) {
        context.attrs = state.props
      }
      else {
        Object.assign(context.attrs, attrs)
      }
    }
    const inputs = { raw, props, attrs, slots, exposed: state.exposed }
    tree.bind(state, inputs)
    if (prior && instance.__wevuHooks) {
      runOutsideEffect(() => state.scope.run(() => callHookList(instance, WEVU_ON_BEFORE_UPDATE_HOOK)))
    }
    let result: unknown
    if (typeof component === 'function') {
      state.exposed = undefined
      result = component(state.props, guardFunctionalComponentContext(component, context))
      if (typeof result === 'function') {
        result = result()
      }
    }
    else {
      if (!prior && component.setup) {
        state.setup = tree.setup(state, () => component.setup!(state.props, context))
      }
      const setup = state.setup
      const renderFn = typeof setup === 'function' ? setup : component.render
      if (renderFn) {
        const instance: ComponentProps = { ...state.props, $props: state.props, $attrs: context.attrs, $slots: context.slots, $emit: context.emit }
        if (setup && typeof setup === 'object') {
          for (const [key, value] of Object.entries(setup)) {
            instance[key] = unref(value)
          }
        }
        result = renderFn.call(instance, instance)
      }
    }
    inputs.exposed = state.exposed
    if (component.inheritAttrs !== false && isVNode(result) && result.type !== Fragment && result.type !== Text) {
      const extra = inheritedAttrs(component, props, attrs, result.props)
      if (extra) {
        result = { ...result, props: mergeProps(result.props, extra) }
      }
    }
    // eslint-disable-next-line ts/no-use-before-define
    return normalizeNode(result, render, depth, slot)
  })
}

function normalizeChildren(value: unknown, render: IslandRender, depth: number, slot?: string) {
  const children: WevuJsxIslandNode[] = []
  if (value == null) {
    return children
  }
  function append(child: unknown, position: number, name?: string) {
    const resolved = normalizeVNode(child)
    if (Array.isArray(resolved)) {
      // 宿主只需扁平 children，但各个 map 必须独立匹配，不能挤掉后续未带 key 的兄弟。
      render.tree.visit(Array, undefined, position, () => {
        for (let i = 0; i < resolved.length; i++) {
          append(resolved[i], i, name)
        }
      })
    }
    else if (!isVNode(resolved) && isPlainObject(resolved)) {
      render.tree.visit(Object, undefined, position, () => {
        for (const [key, content] of Object.entries(resolved)) {
          if (isSlot(key, content)) {
            render.tree.visit(Object, key, 0, () => append(content, 0, key === 'default' ? name : key))
          }
        }
      })
    }
    else {
      // eslint-disable-next-line ts/no-use-before-define
      const node = normalizeNode(resolved, render, depth, name, position)
      if (node) {
        children.push(node)
      }
    }
  }
  append(value, 0, slot)
  return children
}

function checkDepth(render: IslandRender, depth: number) {
  const max = render.adapters.maxDepth
  if (max !== undefined && depth > max) {
    throw new Error(`JSX 动态岛 ${render.tree.islandId} 节点深度 ${depth} 超出模板上限 ${max}`)
  }
}

function normalizeNode(value: unknown, render: IslandRender, depth: number, slot?: string, position = 0): WevuJsxIslandNode | undefined {
  if (value == null || typeof value === 'boolean') {
    return
  }
  const vnode = isVNode(value) ? value : undefined
  const type = vnode ? vnode.type === 'component' ? vnode.props?.is : vnode.type : Array.isArray(value) ? Fragment : Text
  return render.tree.visit(type, vnode?.props?.key, position, () => {
    // eslint-disable-next-line ts/no-use-before-define
    const node = normalizeContent(value, render, depth, slot)
    // 组件只转发实际输出根的身份，组件切换根节点时不能复用旧宿主控件。
    if (node && depth > 1) {
      node.key ??= render.tree.node.id
    }
    return node
  })
}

function normalizeContent(value: unknown, render: IslandRender, depth: number, slot?: string): WevuJsxIslandNode | undefined {
  if (Array.isArray(value) || (isVNode(value) && value.type === Fragment)) {
    checkDepth(render, depth)
    const fragment: WevuJsxIslandNode = { kind: 'fragment', children: normalizeChildren(Array.isArray(value) ? value : value.children, render, depth + 1, slot) }
    if (slot) {
      fragment.props = { slot }
    }
    return fragment
  }
  if (!isVNode(value) || value.type === Text) {
    checkDepth(render, slot ? depth + 1 : depth)
    const text: WevuJsxIslandNode = { kind: 'text', text: String(isVNode(value) ? value.children ?? '' : value) }
    return slot ? { kind: 'element', tag: 'text', props: { slot }, children: [text] } : text
  }
  let { type, props: rawProps } = value
  if (type === 'component' && rawProps) {
    const { is, ...rest } = rawProps
    type = is
    rawProps = rest
  }
  if (typeof type === 'function' || (typeof type === 'object' && isPlainObject(type))) {
    return renderComponent(type as IslandComponent, rawProps ?? {}, value.children, render, depth, slot)
  }
  if (typeof type !== 'string' || !type) {
    return
  }
  checkDepth(render, depth)
  const tag = type === 'div'
    ? 'view'
    : /^(?:span|h[1-6])$/.test(type)
      ? 'text'
      : /^[a-z][a-z0-9-]*$/.test(type) ? type : hyphenate(type)
  const props: Record<string, unknown> = {}
  const events: Record<string, string> = Object.create(null)
  let eventModes: WevuJsxIslandNode['eventModes']
  const { tree, adapters } = render
  const { handlers } = tree.next
  tree.node.events = events
  if (rawProps) {
    for (const [name, raw] of Object.entries(rawProps)) {
      if (name === 'key' || name === 'ref' || name === 'textContent' || raw === undefined) {
        continue
      }
      const event = eventNameFromProp(name)
      if (event) {
        const handler = hostHandler(rawProps, name, event, raw, tree)
        if (handler) {
          const id = events[event] ??= tree.previous?.events?.[event] ?? `${tree.islandId}:${tree.next.nextEvent++}`
          const previous = handlers[id]
          handlers[id] = previous && previous !== handler ? eventHandler([previous, handler])! : handler
          const mode = eventMode(name, raw, eventModes?.[event])
          if (mode) {
            eventModes ??= {}
            eventModes[event] = mode
          }
        }
      }
      else if (name === 'class' || name === 'className') {
        props.class = adapters.normalizeClass(raw)
      }
      else if (name === 'style') {
        props.style = adapters.normalizeStyle(raw)
      }
      else if (typeof raw !== 'function') {
        props[camelize(name)] = raw
      }
    }
  }
  if (slot) {
    props.slot = slot
  }
  const node: WevuJsxIslandNode = {
    kind: 'element',
    tag,
    props,
    events,
    children: normalizeChildren(value.children, render, depth + 1),
  }
  if (eventModes) {
    node.eventModes = eventModes
  }
  return node
}

function projectIsland(batch: IslandBatch, owner: unknown, value: unknown, id: string, adapters: WevuJsxIslandAdapters) {
  const tree = new IslandTree(owner, id)
  batch.add(tree)
  const node = normalizeNode(value, { tree, adapters }, 1)
  tree.complete()
  return node ?? null
}

function renderBatch<T>(batch: IslandBatch, render: () => T): T {
  let result: T
  try {
    result = render()
  }
  catch (error) {
    // 清理失败也不能覆盖本次渲染的第一处错误。
    runTeardownSteps([
      () => {
        throw error
      },
      () => batch.abort(),
    ])
    throw error
  }
  batch.publish()
  return result
}

/** 编译器将同一入口的岛合并为一个事务；单独使用的动态节点仍可独立投影。 */
export function renderJsxIslands(this: unknown, expressions: Record<string, () => unknown>, adapters: WevuJsxIslandAdapters) {
  const batch = new IslandBatch(this, true)
  return renderBatch(batch, () => {
    const output: Record<string, WevuJsxIslandNode | null> = {}
    for (const [id, render] of Object.entries(expressions)) {
      output[id] = batch.evaluate(id, () => projectIsland(batch, this, render(), id, adapters))
    }
    return output
  })
}

export function normalizeJsxIsland(
  this: any,
  value: unknown,
  islandId: string,
  adapters: WevuJsxIslandAdapters,
): WevuJsxIslandNode | null {
  const batch = new IslandBatch(this)
  return renderBatch(batch, () => projectIsland(batch, this, value, islandId, adapters))
}

export function runJsxIslandHandler(target: any, event: any) {
  const binding = handlerBinding(event?.currentTarget?.dataset) ?? handlerBinding(event?.target?.dataset)
  const handlerId = resolveHandlerId(binding, event?.type)
  if (typeof handlerId !== 'string' || !handlerId) {
    return undefined
  }
  const runtime = target?.__wevu
  const handlers = target?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
    ?? runtime?.proxy?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
  const handler = handlers?.[handlerId]
  return typeof handler === 'function' ? handler.call(runtime?.proxy ?? target, event) : undefined
}
