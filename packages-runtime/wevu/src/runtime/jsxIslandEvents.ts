import type { IslandComponentState, IslandTree } from './jsxIslandTree'
import { camelize, looseToNumber, toHandlerKey } from '@vue/shared'
import { hyphenate } from '../utils'
import { hasStopModifier } from './emit'
import { resolveDatasetEventValue } from './inlineDataset'

export type IslandHandler = (this: unknown, ...args: unknown[]) => unknown
export type IslandEventMode = 'capture-bind' | 'capture-catch' | 'catch' | 'mut-bind'

const eventPrefix = /^(?:on|catch|captureBind|captureCatch|mutBind)(?=[A-Z])/
const eventOptions = /(?:Capture|Once|Passive)+$/

function hostEventName(name: string) {
  const lower = name.toLowerCase().replaceAll(':', '-')
  return lower === 'click' || lower === 'dblclick' || lower === 'doubleclick' ? 'tap' : lower
}

export function eventNameFromProp(name: string) {
  if (name.startsWith('onUpdate:')) {
    return `update:${name.slice(9)}`
  }
  const prefix = eventPrefix.exec(name)
  if (prefix) {
    return hostEventName(name.slice(prefix[0].length).replace(eventOptions, ''))
  }
}

export function eventMode(name: string, handler: unknown, previous?: IslandEventMode): IslandEventMode | undefined {
  const capture = previous?.startsWith('capture') || name.startsWith('capture') || eventOptions.exec(name)?.[0].includes('Capture')
  const stop = previous?.endsWith('catch') || name.startsWith('catch') || name.startsWith('captureCatch') || hasStopModifier(handler)
  if (capture) {
    return stop ? 'capture-catch' : 'capture-bind'
  }
  if (stop) {
    return 'catch'
  }
  return name.startsWith('mutBind') ? 'mut-bind' : previous
}

function isHandler(value: unknown): value is IslandHandler {
  return typeof value === 'function'
}

/** Vue 可能合并多个 onUpdate 或普通监听器，按声明顺序执行，忽略条件表达式的空项。 */
export function eventHandler(value: unknown): IslandHandler | undefined {
  if (isHandler(value)) {
    return value
  }
  if (Array.isArray(value) && value.length) {
    return function (...args) {
      for (const handler of value) {
        eventHandler(handler)?.apply(this, args)
      }
    }
  }
}

export function modelValue(value: unknown, modifiers?: { trim?: boolean, number?: boolean }) {
  if (typeof value !== 'string' || !modifiers) {
    return value
  }
  const text = modifiers.trim ? value.trim() : value
  return modifiers.number ? looseToNumber(text) : text
}

/** 原生控件传 detail.value，组件 triggerEvent 直接传模型本身（也可能是带 value 的对象）。 */
export function nativeValue(event: unknown) {
  if (!event || typeof event !== 'object') {
    return event
  }
  if ('detail' in event) {
    const detail = event.detail
    return detail && typeof detail === 'object' && 'value' in detail ? detail.value : detail
  }
  if ('target' in event && event.target && typeof event.target === 'object' && 'value' in event.target) {
    return event.target.value
  }
}

function updateModifiers(props: Record<string, unknown>, event: string) {
  const name = event.slice(7)
  const modifiers = name === 'modelValue' || name === 'model-value'
    ? props.modelModifiers
    : props[`${name}Modifiers`] ?? props[`${camelize(name)}Modifiers`] ?? props[`${hyphenate(name)}Modifiers`]
  return modifiers && typeof modifiers === 'object' ? modifiers : undefined
}

export function componentEmit(state: IslandComponentState, event: string, args: unknown[]) {
  const props = state.raw
  const model = event.startsWith('update:')
  const name = toHandlerKey(event)
  const canonical = toHandlerKey(camelize(event))
  const alternate = model ? toHandlerKey(hyphenate(event)) : name
  const handler = props[name] ?? props[canonical] ?? props[alternate]
  const once = props[`${name}Once`] ?? props[`${canonical}Once`] ?? props[`${alternate}Once`]
  if (model) {
    const modifiers = updateModifiers(props, event)
    if (modifiers) {
      for (let i = 0; i < args.length; i++) {
        args[i] = modelValue(args[i], modifiers)
      }
    }
  }
  eventHandler(handler)?.(...args)
  if (once && !state.emitted?.has(canonical)) {
    ;(state.emitted ??= new Set()).add(canonical)
    eventHandler(once)?.(...args)
  }
}

export function hostHandler(props: Record<string, unknown>, name: string, event: string, raw: unknown, tree: IslandTree) {
  const handler = eventHandler(raw)
  if (!handler) {
    return
  }
  if (event.startsWith('update:')) {
    const modifiers = updateModifiers(props, event)
    return function (this: unknown, payload: unknown) {
      const detail = payload && typeof payload === 'object' && 'detail' in payload ? payload.detail : payload
      return handler.call(this, modelValue(detail, modifiers))
    }
  }
  if (eventOptions.exec(name)?.[0].includes('Once')) {
    const once = tree.node.once ??= new Map()
    const status = tree.previous?.once?.get(name) ?? { called: false }
    once.set(name, status)
    return function (this: unknown, payload: unknown) {
      if (!status.called) {
        status.called = true
        return handler.call(this, payload)
      }
    }
  }
  return handler
}

export function handlerBinding(dataset?: Record<string, unknown>) {
  if (dataset) {
    return dataset.wvJsxHandler ?? resolveDatasetEventValue(dataset, 'wvJsxHandler', undefined)
  }
}

/** 单事件模板传编号，多事件模板传事件表。支付宝与微信对长按、连字符和大小写的处理不同。 */
export function resolveHandlerId(binding: unknown, type: unknown) {
  if (typeof binding === 'string') {
    return binding
  }
  if (!binding || typeof binding !== 'object' || typeof type !== 'string') {
    return
  }
  const name = hostEventName(type)
  const direct = Reflect.get(binding, type) ?? Reflect.get(binding, name)
  if (direct) {
    return direct
  }
  if (name.startsWith('update-') || name.startsWith('update:')) {
    const argument = name.slice(7).replace(/-/g, '')
    for (const key of Object.keys(binding)) {
      if (key.startsWith('update:') && key.slice(7).toLowerCase().replace(/-/g, '') === argument) {
        return Reflect.get(binding, key)
      }
    }
  }
  if (name === 'longpress' || name === 'longtap') {
    return Reflect.get(binding, name === 'longtap' ? 'longpress' : 'longtap')
  }
  return Reflect.get(binding, name.replace(/-/g, ''))
}
