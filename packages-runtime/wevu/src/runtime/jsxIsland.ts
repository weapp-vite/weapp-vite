import type { WevuJsxContext, WevuJsxVNode } from '../jsxTypes'
import type { IslandEventMode, IslandHandler } from './jsxIslandEvents'
import { camelize, isPlainObject, toHandlerKey } from '@vue/shared'
import { WEVU_JSX_ISLAND_HANDLER_MAP_KEY } from '@weapp-core/constants'
import { isProxy, isRef, markRaw, unref } from '../reactivity'
import { hasOwn, hyphenate } from '../utils'
import { inheritStopModifier } from './emit'
import { getCurrentSetupContext, setCurrentSetupContext } from './hooks/base'
import { componentEmit, eventHandler, eventMode, eventNameFromProp, handlerBinding, hostHandler, modelValue, nativeValue, resolveHandlerId } from './jsxIslandEvents'

export { withKeys, withModifiers } from './emit'
export { toDisplayString } from '@vue/shared'

export const Fragment = Symbol.for('wevu.jsx.fragment')
const Text = Symbol.for('wevu.jsx.text')

export interface WevuJsxIslandNode {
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

function getHandlerMap(target: any): Record<string, IslandHandler> {
  const existing = target?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
  if (existing && typeof existing === 'object') {
    return existing
  }
  const next: Record<string, IslandHandler> = markRaw(Object.create(null))
  if (target && (typeof target === 'object' || typeof target === 'function')) {
    Object.defineProperty(target, WEVU_JSX_ISLAND_HANDLER_MAP_KEY, {
      value: next,
      configurable: true,
      writable: true,
    })
  }
  return next
}

interface IslandRender {
  handlers: Record<string, IslandHandler>
  islandId: string
  seed: number
  adapters: WevuJsxIslandAdapters
}

function isSlot(name: string, value: unknown) {
  return !name.startsWith('_') && name !== '$stable' && value != null
}

function withContext<T>(context: WevuJsxContext, run: () => T): T {
  const previous = getCurrentSetupContext()
  setCurrentSetupContext(context)
  try {
    return run()
  }
  finally {
    setCurrentSetupContext(previous)
  }
}

function componentSlots(children: unknown): WevuJsxContext['slots'] {
  const slots: WevuJsxContext['slots'] = Object.create(null)
  if (children == null || typeof children === 'boolean') {
    return slots
  }
  const owner = getCurrentSetupContext<WevuJsxContext>()
  for (const [name, slot] of Object.entries(normalizeSlots(children))) {
    if (isSlot(name, slot)) {
      slots[name] = (...args) => {
        const render = () => typeof slot === 'function' ? slot(...args) : slot
        const content = owner ? withContext(owner, render) : render()
        return Array.isArray(content) ? content : content == null || typeof content === 'boolean' ? [] : [content]
      }
    }
  }
  return slots
}

type ComponentProps = Record<string, unknown>
type ComponentOptions = Record<string, unknown> | string[]
interface IslandOptions {
  props?: ComponentOptions
  emits?: ComponentOptions
  setup?: (props: ComponentProps, context: WevuJsxContext) => unknown
  render?: (instance: ComponentProps) => unknown
}

type IslandComponent = IslandOptions | (IslandOptions & ((props: ComponentProps, context: WevuJsxContext) => unknown))

function declares(options: ComponentOptions, name: string) {
  return Array.isArray(options) ? options.includes(name) : hasOwn(options, name)
}

function renderComponent(component: IslandComponent, raw: ComponentProps, children: unknown, render: IslandRender, depth: number, slot?: string) {
  const attrs: ComponentProps = {}
  const props: ComponentProps = component.props ? {} : attrs
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'key' || key === 'ref') {
      continue
    }
    const name = camelize(key)
    if (component.props && declares(component.props, name)) {
      props[name] = value
      continue
    }
    if (component.emits && /^on[A-Z]/.test(key)) {
      const event = key[2].toLowerCase() + key.slice(3)
      if (declares(component.emits, event) || declares(component.emits, hyphenate(event))) {
        continue
      }
    }
    attrs[key] = value
  }
  const context: WevuJsxContext = {
    slots: componentSlots(children),
    attrs,
    emit: (name, ...args) => componentEmit(raw, name, args),
    expose(value = {}) {
      if (typeof raw.ref === 'function') {
        raw.ref(value)
      }
      else if (isRef(raw.ref)) {
        raw.ref.value = value
      }
    },
  }
  return withContext(context, () => {
    let result: unknown
    if (typeof component === 'function') {
      result = component(props, context)
      if (typeof result === 'function') {
        result = result()
      }
    }
    else {
      const setup = component.setup?.(props, context)
      const renderFn = typeof setup === 'function' ? setup : component.render
      if (renderFn) {
        const instance: ComponentProps = { ...props, $props: props, $attrs: attrs, $slots: context.slots, $emit: context.emit }
        if (setup && typeof setup === 'object') {
          for (const [key, value] of Object.entries(setup)) {
            instance[key] = unref(value)
          }
        }
        result = renderFn.call(instance, instance)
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
  function append(child: unknown, name?: string) {
    const resolved = normalizeVNode(child)
    if (Array.isArray(resolved)) {
      for (const item of resolved) {
        append(item, name)
      }
    }
    else if (!isVNode(resolved) && isPlainObject(resolved)) {
      for (const [key, content] of Object.entries(resolved)) {
        if (isSlot(key, content)) {
          append(content, key === 'default' ? name : key)
        }
      }
    }
    else if (resolved != null) {
      // eslint-disable-next-line ts/no-use-before-define
      const node = normalizeNode(resolved, render, depth, name)
      if (node) {
        children.push(node)
      }
    }
  }
  append(value, slot)
  return children
}

function checkDepth(render: IslandRender, depth: number) {
  const max = render.adapters.maxDepth
  if (max !== undefined && depth > max) {
    throw new Error(`JSX 动态岛 ${render.islandId} 节点深度 ${depth} 超出模板上限 ${max}`)
  }
}

function normalizeNode(value: unknown, render: IslandRender, depth: number, slot?: string): WevuJsxIslandNode | undefined {
  if (value == null || typeof value === 'boolean') {
    return
  }
  if (Array.isArray(value) || (isVNode(value) && value.type === Fragment)) {
    checkDepth(render, depth)
    return { kind: 'fragment', children: normalizeChildren(Array.isArray(value) ? value : value.children, render, depth + 1, slot) }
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
  const { handlers, islandId, adapters } = render
  if (rawProps) {
    for (const [name, raw] of Object.entries(rawProps)) {
      if (name === 'key' || name === 'ref' || name === 'textContent' || raw === undefined) {
        continue
      }
      const event = eventNameFromProp(name)
      if (event) {
        const handler = hostHandler(rawProps, name, event, raw)
        if (handler) {
          const id = events[event] ??= `${islandId}:${render.seed++}`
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

export function normalizeJsxIsland(
  this: any,
  value: unknown,
  islandId: string,
  adapters: WevuJsxIslandAdapters,
): WevuJsxIslandNode | null {
  const handlers = getHandlerMap(this)
  for (const key of Object.keys(handlers)) {
    if (key.startsWith(`${islandId}:`)) {
      delete handlers[key]
    }
  }
  return normalizeNode(value, { handlers, islandId, seed: 0, adapters }, 1) ?? null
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
