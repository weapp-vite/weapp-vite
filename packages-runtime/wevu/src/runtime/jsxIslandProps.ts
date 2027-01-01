import type { IslandComponentState } from './jsxIslandTree'
import { camelize, isOn, isPlainObject } from '@vue/shared'
import { hasOwn, hyphenate } from '../utils'

type Options = Record<string, unknown> | string[]
type Props = Record<string, unknown>

export interface InputOptions {
  props?: Options
  emits?: Options
  inheritAttrs?: boolean
}

function declares(options: Options, name: string) {
  return Array.isArray(options) ? options.includes(name) : hasOwn(options, name)
}

const schemas = new WeakMap<Options, Map<string, unknown>>()

function schema(options: Options) {
  let result = schemas.get(options)
  if (!result) {
    result = new Map()
    const array = Array.isArray(options)
    for (const name of array ? options : Object.keys(options)) {
      result.set(camelize(name), array ? null : options[name])
    }
    schemas.set(options, result)
  }
  return result
}

function resolveProp(state: IslandComponentState, props: Props, name: string, option: unknown) {
  const config = isPlainObject(option) ? option as Props : undefined
  const type = config ? config.type : option
  const absent = !hasOwn(props, name)
  let value = props[name]
  const hasDefault = config && hasOwn(config, 'default')
  if (value === undefined && hasDefault) {
    const fallback = config.default
    const isFunctionType = type === Function || (Array.isArray(type) && type.includes(Function))
    if (!isFunctionType && typeof fallback === 'function' && !config.skipFactory) {
      const defaults = state.defaults ??= Object.create(null)
      if (!hasOwn(defaults, name)) {
        defaults[name] = fallback(props)
      }
      value = defaults[name]
    }
    else {
      value = fallback
    }
  }
  const boolean = type === Boolean ? 0 : Array.isArray(type) ? type.indexOf(Boolean) : -1
  if (boolean >= 0) {
    if (absent && !hasDefault) {
      value = false
    }
    else if (value === '' || value === hyphenate(name)) {
      const string = Array.isArray(type) ? type.indexOf(String) : -1
      if (string < 0 || boolean < string) {
        value = true
      }
    }
  }
  props[name] = value
}

export function componentInputs(component: InputOptions, raw: Props, state: IslandComponentState) {
  const declared = component.props && schema(component.props)
  const attrs: Props = {}
  const props: Props = declared ? {} : attrs
  for (const key of Object.keys(raw)) {
    if (key === 'key' || key === 'ref') {
      continue
    }
    if (declared) {
      const name = camelize(key)
      if (declared.has(name)) {
        props[name] = raw[key]
        continue
      }
    }
    if (component.emits && isOn(key)) {
      const event = (key[2]!.toLowerCase() + key.slice(3)).replace(/Once$/, '')
      if (declares(component.emits, event) || declares(component.emits, hyphenate(event)) || declares(component.emits, camelize(event))) {
        continue
      }
    }
    attrs[key] = raw[key]
  }
  declared?.forEach((option, name) => resolveProp(state, props, name, option))
  return { props, attrs }
}

/** 无 props 声明的函数组件只透传 class、style 和监听器。显式转交过的值不能重复合并。 */
export function inheritedAttrs(component: InputOptions, props: Props, attrs: Props, root?: Props | null) {
  const limited = !component.props && typeof component === 'function'
  let result: Props | undefined
  for (const key of Object.keys(attrs)) {
    if (root?.[key] === attrs[key] || (limited && key !== 'class' && key !== 'style' && !isOn(key))) {
      continue
    }
    if (key.startsWith('onUpdate:') && hasOwn(props, camelize(key.slice(9)))) {
      continue
    }
    ;(result ??= {})[key] = attrs[key]
  }
  return result
}
