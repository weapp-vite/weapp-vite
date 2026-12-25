import { WEVU_SETUP_STATE_KEY } from '@weapp-core/constants'
import { unref } from '../reactivity'
import { hyphenate } from '../utils'

function hasOwnProperty(target: object, key: string) {
  return Object.prototype.hasOwnProperty.call(target, key)
}

function appendStyle(base: string, part: string) {
  if (!part) {
    return base
  }
  if (!base) {
    return part
  }
  let next = base
  if (!next.endsWith(';')) {
    next += ';'
  }
  const normalized = part.startsWith(';') ? part.slice(1) : part
  return next + normalized
}

function stringifyStyle(value: Record<string, any>) {
  let res = ''
  for (const key in value) {
    if (!hasOwnProperty(value, key)) {
      continue
    }
    const raw = unref(value[key])
    if (raw == null) {
      continue
    }
    const name = key.charCodeAt(0) === 45 && key.charCodeAt(1) === 45 ? key : hyphenate(key)
    if (Array.isArray(raw)) {
      for (let i = 0; i < raw.length; i++) {
        const item = unref(raw[i])
        if (item == null) {
          continue
        }
        const sep = res ? (res.charCodeAt(res.length - 1) === 59 ? '' : ';') : ''
        res = res ? `${res}${sep}${name}:${item}` : `${name}:${item}`
      }
    }
    else {
      const sep = res ? (res.charCodeAt(res.length - 1) === 59 ? '' : ';') : ''
      res = res ? `${res}${sep}${name}:${raw}` : `${name}:${raw}`
    }
  }
  return res
}

export function normalizeStyle(value: any): string {
  const unwrapped = unref(value)
  if (unwrapped == null) {
    return ''
  }
  if (typeof unwrapped === 'string') {
    return unwrapped
  }
  if (Array.isArray(unwrapped)) {
    let res = ''
    for (const item of unwrapped) {
      const normalized = normalizeStyle(item)
      if (normalized) {
        res = appendStyle(res, normalized)
      }
    }
    return res
  }
  if (typeof unwrapped === 'object') {
    return stringifyStyle(unwrapped)
  }
  return ''
}

export function normalizeClass(value: any): string {
  const unwrapped = unref(value)
  let res = ''
  if (!unwrapped) {
    return res
  }
  if (typeof unwrapped === 'string') {
    return unwrapped
  }
  if (Array.isArray(unwrapped)) {
    for (let i = 0; i < unwrapped.length; i++) {
      const normalized = normalizeClass(unwrapped[i])
      if (normalized) {
        res = res ? `${res} ${normalized}` : normalized
      }
    }
    return res.trim()
  }
  if (typeof unwrapped === 'object') {
    for (const key in unwrapped) {
      if (hasOwnProperty(unwrapped, key) && unref(unwrapped[key])) {
        res = res ? `${res} ${key}` : key
      }
    }
    return res.trim()
  }
  return res
}

export function resolvePropValue(target: any, key: string, fallback: any, preferProps = false) {
  if (target == null) {
    return fallback
  }
  const propsObject = unref(target.__wevuProps)
  if (key === 'data') {
    if (propsObject != null && (propsObject[key] !== undefined || hasOwnProperty(propsObject, key))) {
      return propsObject[key]
    }
    return key in target ? target[key] : fallback
  }
  const hasPropsValue = propsObject != null
    && (propsObject[key] !== undefined || hasOwnProperty(propsObject, key))
  if (preferProps) {
    if (hasPropsValue) {
      return propsObject[key]
    }
    if (key in target) {
      return target[key]
    }
    return fallback
  }
  const stateObject = unref(target.$state)
  const setupStateObject = stateObject?.[WEVU_SETUP_STATE_KEY]
  if (setupStateObject != null && hasOwnProperty(setupStateObject, key)) {
    return target[key]
  }
  if (stateObject != null && hasOwnProperty(stateObject, key)) {
    return stateObject[key]
  }
  if (hasPropsValue) {
    return propsObject[key]
  }
  if (!(key in target)) {
    return fallback
  }
  return target[key]
}
