import type { TriggerEventOptions } from './types'
import { hasOwn, hyphenate } from '../utils'

function isTriggerEventOptions(value: unknown): value is TriggerEventOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  return (
    hasOwn(value, 'bubbles')
    || hasOwn(value, 'composed')
    || hasOwn(value, 'capturePhase')
  )
}

export function normalizeEmitEventName(eventName: string) {
  return eventName.includes(':') ? eventName.replace(/:/g, '-').toLowerCase() : hyphenate(eventName)
}

export function normalizeEmitPayload(args: any[]): { detail: any, options: TriggerEventOptions | undefined } {
  if (args.length === 0) {
    return {
      detail: undefined,
      options: undefined,
    }
  }

  if (args.length === 1) {
    return {
      detail: args[0],
      options: undefined,
    }
  }

  const maybeOptions = args[args.length - 1]
  if (isTriggerEventOptions(maybeOptions)) {
    const detailArgs = args.slice(0, -1)
    return {
      detail: detailArgs.length <= 1 ? detailArgs[0] : detailArgs,
      options: maybeOptions,
    }
  }

  return {
    detail: args,
    options: undefined,
  }
}

// 微信需要在绑定阶段选择 catch，事件对象本身不一定提供 stopPropagation。
const stopHandlers = new WeakSet<object>()

export function hasStopModifier(handler: unknown): boolean {
  return Array.isArray(handler) ? handler.some(hasStopModifier) : typeof handler === 'function' && stopHandlers.has(handler)
}

export function inheritStopModifier<T extends object>(handler: unknown, wrapper: T) {
  if (hasStopModifier(handler)) {
    stopHandlers.add(wrapper)
  }
  return wrapper
}

interface ModifierEvent {
  type?: string
  target?: object | null
  currentTarget?: object | null
  button?: number
  key?: string
  ctrlKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
  metaKey?: boolean
  detail?: unknown
  stopPropagation?: () => void
  preventDefault?: () => void
}

function isSelfEvent({ target, currentTarget }: ModifierEvent) {
  if (target === currentTarget) {
    return true
  }
  if (!target || !currentTarget) {
    return false
  }
  const targetId = Reflect.get(target, 'id')
  const currentId = Reflect.get(currentTarget, 'id')
  if (targetId || currentId) {
    return targetId === currentId
  }
  // 小程序会分别生成 target 和 currentTarget 的快照；无 id 时比较节点独有的事件编号。
  const a = Reflect.get(target, 'dataset')?.wvJsxHandler
  const b = Reflect.get(currentTarget, 'dataset')?.wvJsxHandler
  if (typeof a === 'string') {
    return a === b
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const key = Object.keys(a)[0]
    return key !== undefined && Reflect.get(a, key) === Reflect.get(b, key)
  }
  return false
}

const systemKeys = ['ctrl', 'shift', 'alt', 'meta']
const mouseButtons = ['left', 'middle', 'right']

export function withModifiers<E extends ModifierEvent, Args extends unknown[], Result>(handler: (event: E, ...args: Args) => Result, modifiers: string[]) {
  function wrapped(this: unknown, event: E, ...args: Args) {
    for (const modifier of modifiers) {
      if (modifier === 'stop') {
        event.stopPropagation?.()
      }
      else if (modifier === 'prevent') {
        event.preventDefault?.()
      }
      else if (modifier === 'self' && !isSelfEvent(event)) {
        return
      }
      else if (systemKeys.includes(modifier) && !Reflect.get(event, `${modifier}Key`)) {
        return
      }
      else if (modifier === 'exact' && systemKeys.some(key => Reflect.get(event, `${key}Key`) && !modifiers.includes(key))) {
        return
      }
      else if (event.button != null && mouseButtons.includes(modifier) && mouseButtons[event.button] !== modifier) {
        return
      }
    }
    return handler.call(this, event, ...args)
  }
  if (modifiers.includes('stop') || hasStopModifier(handler)) {
    stopHandlers.add(wrapped)
  }
  return wrapped
}

const keyAliases: Record<string, string> = {
  esc: 'escape',
  space: ' ',
  up: 'arrow-up',
  left: 'arrow-left',
  right: 'arrow-right',
  down: 'arrow-down',
  delete: 'backspace',
}

export function withKeys<E extends ModifierEvent, Args extends unknown[], Result>(handler: (event: E, ...args: Args) => Result, keys: string[]) {
  function wrapped(this: unknown, event: E, ...args: Args) {
    const raw = event.key ?? (event.detail && typeof event.detail === 'object' && 'key' in event.detail ? event.detail.key : undefined)
    if (typeof raw !== 'string') {
      return
    }
    const key = hyphenate(raw)
    if (keys.some(name => name === key || keyAliases[name] === key)) {
      return handler.call(this, event, ...args)
    }
  }
  return inheritStopModifier(handler, wrapped)
}
