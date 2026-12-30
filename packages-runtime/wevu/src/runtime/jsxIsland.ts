import type { WevuJsxVNode } from '../jsxTypes'
import { isPlainObject, toHandlerKey } from '@vue/shared'
import { WEVU_JSX_ISLAND_HANDLER_MAP_KEY } from '@weapp-core/constants'
import { isProxy } from '../reactivity'
import { normalizeClass, normalizeStyle } from './template'

export { withKeys, withModifiers } from './emit'
export { toDisplayString } from '@vue/shared'

export const Fragment = Symbol.for('wevu.jsx.fragment')
const Text = Symbol.for('wevu.jsx.text')

export interface WevuJsxIslandNode {
  children?: WevuJsxIslandNode[]
  events?: Record<string, string>
  kind: 'element' | 'fragment' | 'text'
  props?: Record<string, any>
  tag?: string
  text?: string
}

export interface WevuJsxIslandAdapters {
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
  return { default: typeof value === 'function' ? value : fallback ?? (() => [value]) }
}

/** 展开响应式属性时先读取快照，避免后续规范化写回数据源。 */
export function guardReactiveProps(props: WevuJsxVNode['props']) {
  return props && (isProxy(props) || Object.isFrozen(props)) ? { ...props } : props
}

export function normalizeProps(props: WevuJsxVNode['props']) {
  if (props?.class != null && typeof props.class !== 'string') {
    props.class = normalizeClass(props.class)
  }
  if (props?.style != null && typeof props.style !== 'string') {
    props.style = normalizeStyle(props.style)
  }
  return props
}

// 开发模式保留模块边界，不能从 @vue/runtime-core 导入列表和插槽工具，否则会一并启动 Vue HMR。
interface DynamicSlot {
  name: string
  fn: (...args: any[]) => unknown
}

/** 上游为 v-if 和 v-for 插槽分别生成可选描述符和描述符数组。 */
export function createSlots(slots: Record<string, unknown>, dynamic: (DynamicSlot | DynamicSlot[] | undefined)[]) {
  for (const entry of dynamic) {
    if (Array.isArray(entry)) {
      for (const slot of entry) {
        slots[slot.name] = slot.fn
      }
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

/** 动态岛没有 Vue 渲染实例，直接调用当前小程序上下文中的插槽或其回退内容。 */
export function renderSlot(slots: Record<string, unknown>, name: string, props: Record<string, unknown>, fallback?: () => unknown) {
  const slot = slots[name]
  return typeof slot === 'function' ? slot(props) : fallback?.()
}

function eventNameFromProp(name: string) {
  if (!/^on[A-Z]/.test(name)) {
    return undefined
  }
  const event = name.slice(2).toLowerCase()
  return event === 'click' || event === 'dblclick' ? 'tap' : event
}

/** Vue JSX 可将重复的 onXxx 声明合并为数组，宿主事件表只接受单个函数。 */
function eventHandler(value: unknown) {
  if (typeof value === 'function') {
    return value
  }
  if (Array.isArray(value) && value.length && value.every(handler => typeof handler === 'function')) {
    return function (this: unknown, ...args: unknown[]) {
      for (const handler of value) {
        handler.apply(this, args)
      }
    }
  }
  return undefined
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
      else if (output[key] && value && output[key] !== value && eventNameFromProp(key)) {
        output[key] = ([] as unknown[]).concat(output[key], value)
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
    const [directive, value, argument] = raw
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
      const updater = eventHandler(props[`onUpdate:${modelName}`])
      if (modelName !== 'modelValue') {
        props[modelName] = value
      }
      props.value = value
      if (updater) {
        const text = directive === vModelText
          || (directive === vModelDynamic && vnode.type !== 'select' && props.type !== 'checkbox' && props.type !== 'radio')
        const eventName = text ? 'onInput' : 'onChange'
        const listener = eventHandler(props[eventName])
        props[eventName] = function (this: unknown, event: { detail?: { value?: unknown } }) {
          updater(event?.detail?.value ?? event?.detail)
          return listener?.call(this, event)
        }
      }
    }
  }
  return { ...vnode, props }
}

export function resolveDirective(name: string) {
  return name
}

function getHandlerMap(target: any): Record<string, (...args: any[]) => any> {
  const existing = target?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
  if (existing && typeof existing === 'object') {
    return existing
  }
  const next: Record<string, (...args: any[]) => any> = Object.create(null)
  if (target && (typeof target === 'object' || typeof target === 'function')) {
    Object.defineProperty(target, WEVU_JSX_ISLAND_HANDLER_MAP_KEY, {
      value: next,
      configurable: true,
      writable: true,
    })
  }
  return next
}

function normalizeChildren(
  value: unknown,
  target: any,
  islandId: string,
  seed: { value: number },
  adapters: WevuJsxIslandAdapters,
): WevuJsxIslandNode[] {
  const resolved = normalizeVNode(value)
  if (resolved == null) {
    return []
  }
  if (Array.isArray(resolved)) {
    const children: WevuJsxIslandNode[] = []
    for (const item of resolved) {
      children.push(...normalizeChildren(item, target, islandId, seed, adapters))
    }
    return children
  }
  if (typeof resolved === 'object' && !isVNode(resolved)) {
    const slots = resolved as Record<string, unknown>
    return normalizeChildren(slots.default, target, islandId, seed, adapters)
  }
  // eslint-disable-next-line ts/no-use-before-define
  const node = normalizeNode(resolved, target, islandId, seed, adapters)
  return node ? [node] : []
}

function normalizeNode(
  value: unknown,
  target: any,
  islandId: string,
  seed: { value: number },
  adapters: WevuJsxIslandAdapters,
): WevuJsxIslandNode | undefined {
  if (value == null || value === false || value === true) {
    return undefined
  }
  if (Array.isArray(value)) {
    return { kind: 'fragment', children: normalizeChildren(value, target, islandId, seed, adapters) }
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return { kind: 'text', text: String(value) }
  }
  if (!isVNode(value)) {
    return { kind: 'text', text: String(value) }
  }
  if (value.type === Fragment) {
    return { kind: 'fragment', children: normalizeChildren(value.children, target, islandId, seed, adapters) }
  }
  if (value.type === Text) {
    return { kind: 'text', text: String(value.children ?? '') }
  }
  if (typeof value.type === 'function') {
    return normalizeNode(value.type(value.props ?? {}, value.children), target, islandId, seed, adapters)
  }
  if (value.type && typeof value.type === 'object' && typeof (value.type as any).render === 'function') {
    return normalizeNode((value.type as any).render.call(value.props ?? {}), target, islandId, seed, adapters)
  }
  const tag = typeof value.type === 'string' ? value.type : undefined
  if (!tag) {
    return undefined
  }

  const props: Record<string, any> = {}
  const events: Record<string, string> = {}
  const handlers = getHandlerMap(target)
  for (const [name, raw] of Object.entries(value.props ?? {})) {
    if (name === 'key' || name === 'textContent' || name.startsWith('onUpdate:')) {
      continue
    }
    const eventName = eventNameFromProp(name)
    const handler = eventName && eventHandler(raw)
    if (eventName && handler) {
      const handlerId = `${islandId}:${seed.value++}`
      handlers[handlerId] = handler as (...args: unknown[]) => unknown
      events[eventName] = handlerId
      continue
    }
    if (typeof raw === 'function' || raw === undefined) {
      continue
    }
    if (name === 'class' || name === 'className') {
      props.class = adapters.normalizeClass(raw)
    }
    else if (name === 'style') {
      props.style = adapters.normalizeStyle(raw)
    }
    else {
      props[name] = raw
    }
  }
  return {
    kind: 'element',
    tag,
    props,
    events,
    children: normalizeChildren(value.children, target, islandId, seed, adapters),
  }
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
  return normalizeNode(value, this, islandId, { value: 0 }, adapters) ?? null
}

export function runJsxIslandHandler(target: any, event: any) {
  const handlerId = event?.currentTarget?.dataset?.wvJsxHandler ?? event?.target?.dataset?.wvJsxHandler
  if (typeof handlerId !== 'string' || !handlerId) {
    return undefined
  }
  const runtime = target?.__wevu
  const handlers = target?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
    ?? runtime?.proxy?.[WEVU_JSX_ISLAND_HANDLER_MAP_KEY]
  const handler = handlers?.[handlerId]
  return typeof handler === 'function' ? handler.call(runtime?.proxy ?? target, event) : undefined
}
