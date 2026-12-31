import type { JsxCompileContext } from './types'
import { camelize, capitalize } from '@vue/shared'
import { WEVU_JSX_ISLAND_HANDLER, WEVU_JSX_ISLAND_TEMPLATE_NAME } from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import { isBuiltinComponent } from '../../../auto-import-components/builtin'
import { hyphenate } from '../../../utils/text'
import { ALIPAY_JSX_EVENT_NAME_ALIASES, TT_JSX_EVENT_NAME_ALIASES, WEAPP_JSX_EVENT_NAME_ALIASES } from '../../vue/compiler/template/platforms/generatedEventAliases'
import { toEventBindingName } from './attributes'
import { islandAttributes } from './generatedIslandAttributes'

const DEFAULT_DEPTH = 16
const TAG = /^[a-z][a-z0-9-]*$/
const PROP = /^[a-z][a-z0-9-]*$/i
const EVENT = /^(on|catch|captureBind|captureCatch|mutBind)([A-Z][\w:-]*)$/
const MODEL = /^(?:v-model|vModel)(?:_|$)/
const VOID = new Set(['input', 'image', 'icon', 'progress', 'slider', 'switch', 'checkbox', 'radio', 'textarea'])
const STRUCTURAL = new Set(['template', 'block', 'import', 'include', 'wxs', 'slot', 'component', 'Fragment', 'KeepAlive', 'Teleport', 'Transition'])

export function hostTag(name: string) {
  if (name === 'div') {
    return 'view'
  }
  return name === 'span' || /^h[1-6]$/.test(name) ? 'text' : name
}

export function isLocalComponent(name: string, context: JsxCompileContext) {
  return !isBuiltinComponent(name) && context.localComponents?.has(name) === true
}

export function needsIslandEvents(element: t.JSXElement, setupRender?: boolean) {
  return element.openingElement.attributes.some((attr) => {
    if (!t.isJSXAttribute(attr)) {
      return false
    }
    const key = t.isJSXNamespacedName(attr.name) ? attr.name.namespace.name : attr.name.name
    return key === 'on' || key === 'nativeOn' || key === 'v-on' || /^on[A-Z].*(?:_|Capture$|Once$|Passive$)/.test(key)
      || (t.isJSXNamespacedName(attr.name) && EVENT.test(key))
      || (setupRender && EVENT.test(key) && t.isJSXExpressionContainer(attr.value) && t.isFunction(attr.value.expression))
  })
}

type BindingModes = Map<string, { mode: string, binding: string }>

interface Host {
  name: string
  custom: boolean
  props: Map<string, string>
  events: Map<string, string>
  modes?: BindingModes
  variants?: Map<string, BindingModes>
}

function addProp(host: Host, name: string) {
  if (!PROP.test(name) || name === 'key' || name === 'ref' || name === 'data-wv-jsx-handler') {
    return
  }
  const attr = name === 'className' ? 'class' : hyphenate(name)
  host.props.set(attr, camelize(attr))
}

function addEvent(host: Host, source: string, context: JsxCompileContext) {
  const match = EVENT.exec(source)
  if (!match) {
    return
  }
  const [, prefix, raw] = match
  const [base, ...modifiers] = raw!.split('_')
  const suffix = /(?:Capture|Once|Passive)+$/.exec(base!)?.[0] ?? ''
  const capture = prefix!.startsWith('capture') || suffix.includes('Capture') || modifiers.includes('capture')
  const stop = prefix === 'catch' || prefix === 'captureCatch' || modifiers.includes('stop')
  const name = base!.slice(0, base!.length - suffix.length)
  const event = name.charAt(0).toLowerCase() + name.slice(1)
  const mapped = host.custom ? event : context.platform.mapEventName(event)
  const key = event.startsWith('update:') ? event : mapped.toLowerCase().replaceAll(':', '-')
  const binding = toEventBindingName(`on${name}`, context, host.custom, host.name)
  host.events.set(key, binding)
  if (capture || stop || prefix === 'mutBind') {
    const mode = capture ? (stop ? 'capture-catch' : 'capture-bind') : stop ? 'catch' : 'mut-bind'
    host.modes ??= new Map()
    host.modes.set(key, { mode, binding: context.platform.eventBindingAttr(`${mode}:${mapped}`) })
  }
}

function addModel(host: Host, name: string, context: JsxCompileContext) {
  if (host.custom) {
    addProp(host, name)
    addProp(host, name === 'modelValue' ? 'modelModifiers' : `${name}Modifiers`)
    addEvent(host, `onUpdate:${name}`, context)
  }
  else {
    addProp(host, host.name === 'switch' || host.name === 'checkbox' ? 'checked' : 'value')
    addEvent(host, 'onInput', context)
    addEvent(host, 'onChange', context)
  }
}

function collectHost(element: t.JSXOpeningElement, host: Host, context: JsxCompileContext) {
  for (const attr of element.attributes) {
    if (t.isJSXSpreadAttribute(attr)) {
      // 目录只在遇到动态展开时使用，普通节点不生成整个平台的属性和事件。
      const platform = context.platform.name
      const catalog = platform === 'alipay' ? 'alipay' : platform === 'tt' ? 'tt' : 'weapp'
      const events = catalog === 'alipay' ? ALIPAY_JSX_EVENT_NAME_ALIASES : catalog === 'tt' ? TT_JSX_EVENT_NAME_ALIASES : WEAPP_JSX_EVENT_NAME_ALIASES
      for (const key of islandAttributes[catalog]?.[host.name]?.split(' ') ?? []) {
        addProp(host, key)
      }
      for (const key of Object.keys(events[host.name] ?? {})) {
        addEvent(host, `on${capitalize(key)}`, context)
      }
      for (const name of ['onTap', 'onLongPress', 'onTouchStart', 'onTouchMove', 'onTouchEnd', 'onTouchCancel']) {
        addEvent(host, name, context)
      }
      if (t.isObjectExpression(attr.argument)) {
        for (const prop of attr.argument.properties) {
          if (!t.isObjectProperty(prop) || prop.computed) {
            continue
          }
          const key = t.isIdentifier(prop.key) ? prop.key.name : t.isStringLiteral(prop.key) ? prop.key.value : ''
          if (EVENT.test(key)) {
            addEvent(host, key, context)
          }
          else {
            addProp(host, key)
          }
        }
      }
      continue
    }
    const name = t.isJSXNamespacedName(attr.name) ? attr.name.namespace.name : attr.name.name
    const arg = t.isJSXNamespacedName(attr.name) ? attr.name.name.name : ''
    if (MODEL.test(name)) {
      context.bindingManifest.features.model = true
      const value = t.isJSXExpressionContainer(attr.value) ? attr.value.expression : undefined
      const model = t.isArrayExpression(value) ? value.elements[1] : undefined
      addModel(host, arg.split('_')[0] || (t.isStringLiteral(model) ? model.value : 'modelValue'), context)
    }
    else if (name === 'on' || name === 'nativeOn' || name === 'v-on') {
      if (arg) {
        addEvent(host, `on${capitalize(arg)}`, context)
      }
      else if (t.isJSXExpressionContainer(attr.value) && t.isObjectExpression(attr.value.expression)) {
        for (const property of attr.value.expression.properties) {
          if (!t.isSpreadElement(property) && !property.computed) {
            const key = t.isIdentifier(property.key) ? property.key.name : t.isStringLiteral(property.key) ? property.key.value : ''
            addEvent(host, `on${capitalize(key)}`, context)
          }
        }
      }
    }
    else if (EVENT.test(name)) {
      addEvent(host, arg ? `${name}:${arg}` : name, context)
    }
    else if (!name.startsWith('v-') && !arg && name !== 'slot') {
      addProp(host, name)
    }
  }
}

function collectSlotNames(slots: Set<string>, value: t.Node | undefined | null) {
  if (!t.isJSXExpressionContainer(value) || !t.isObjectExpression(value.expression)) {
    return
  }
  for (const property of value.expression.properties) {
    if (t.isSpreadElement(property) || property.computed) {
      continue
    }
    const name = t.isIdentifier(property.key) ? property.key.name : t.isStringLiteral(property.key) ? property.key.value : ''
    if (name !== 'default' && PROP.test(name)) {
      slots.add(name)
    }
  }
}

function collectHosts(context: JsxCompileContext) {
  const hosts = new Map<string, Host>()
  function ensure(name: string) {
    let host = hosts.get(name)
    if (!host) {
      host = { name, custom: !isBuiltinComponent(name), props: new Map(), events: new Map() }
      for (const key of ['id', 'class', 'style', 'hidden']) {
        addProp(host, key)
      }
      hosts.set(name, host)
    }
    return host
  }
  for (const tag of ['view', 'text', 'button', 'image']) {
    addEvent(ensure(tag), 'onTap', context)
  }
  addProp(ensure('image'), 'src')
  addModel(ensure('input'), 'value', context)
  let depth = DEFAULT_DEPTH
  const slots = new Set<string>()
  function scan(root: t.Node, island: boolean) {
    t.traverse(root, {
      enter(node, ancestors) {
        if (island && t.isJSXElement(node) && t.isJSXIdentifier(node.openingElement.name)
          && !isBuiltinComponent(node.openingElement.name.name)) {
          for (const child of node.children) {
            collectSlotNames(slots, child)
          }
        }
        if (!t.isJSXOpeningElement(node) || !t.isJSXIdentifier(node.name)) {
          return
        }
        let raw = node.name.name
        if (raw === 'component') {
          const is = node.attributes.find(attr => t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name, { name: 'is' }))
          const value = t.isJSXAttribute(is) && t.isJSXExpressionContainer(is.value) ? is.value.expression : t.isJSXAttribute(is) ? is.value : undefined
          if (t.isStringLiteral(value)) {
            raw = value.value
          }
        }
        const tag = hyphenate(hostTag(raw))
        if (!TAG.test(tag) || STRUCTURAL.has(raw) || isLocalComponent(raw, context) || (!island && !isBuiltinComponent(tag))) {
          return
        }
        const host = ensure(tag)
        for (const attr of node.attributes) {
          if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name)) {
            continue
          }
          if (attr.name.name === 'slot' && t.isStringLiteral(attr.value) && PROP.test(attr.value.value)) {
            slots.add(attr.value.value)
          }
          if (host.custom && (attr.name.name === 'v-slots' || attr.name.name === 'vSlots')) {
            collectSlotNames(slots, attr.value)
          }
        }
        collectHost(node, host, context)
        if (host.modes) {
          // 只枚举源节点真实出现的组合，避免为 N 个事件生成 2^N 个模板。
          const key = [...host.modes].map(([event, { mode }]) => `${event}=${mode}`).sort().join(',')
          host.variants ??= new Map()
          host.variants.set(key, host.modes)
          host.modes = undefined
        }
        // 文本和 Fragment 也占一层。用可见的嵌套结构扩展模板，而不是在第八层丢掉子树。
        if (ancestors.length >= depth - 1) {
          const levels = ancestors.filter(({ node: parent }) => t.isJSXElement(parent) || t.isJSXFragment(parent)).length
          depth = Math.max(depth, levels + 2)
        }
      },
    })
  }
  if (context.jsxModule) {
    scan(context.jsxModule, false)
  }
  for (const plan of context.islandPlans ?? []) {
    scan(plan.root, true)
  }
  for (const island of context.dynamicIslands ?? []) {
    island.maxDepth = depth
  }
  return { hosts, depth, slots }
}

function renderHost(host: Host, context: JsxCompileContext) {
  const attrs = [...host.props].map(([name, key]) => `${name}="{{props.${key}}}"`)
  if (host.events.size) {
    attrs.push('data-wv-jsx-handler="{{events}}"')
  }
  const { directives } = context.platform
  const tagCondition = `${directives.elifAttr}="{{tag=='${host.name}'}}"`
  function branch(condition: string, modes?: BindingModes) {
    const bindings = new Set<string>()
    for (const [event, binding] of host.events) {
      bindings.add(`${modes?.get(event)?.binding ?? binding}="${WEVU_JSX_ISLAND_HANDLER}"`)
    }
    const open = `<${host.name} ${condition} ${[...attrs, ...bindings].join(' ')}`
    return (children: string, slotted: string) => VOID.has(host.name) ? `${open} />` : `${open}>${host.custom ? slotted : children}</${host.name}>`
  }
  if (!host.variants) {
    return branch(tagCondition)
  }
  // 小程序事件属性必须是静态方法名，不能把 {{表达式}} 当作方法名交给宿主。
  const variants = [...host.variants.values()].sort((a, b) => b.size - a.size).map((modes, index) => {
    const tests = [...modes].map(([event, { mode }]) => `eventModes['${event}']=='${mode}'`)
    const condition = `${index ? directives.elifAttr : directives.ifAttr}="{{eventModes?(${tests.join('&&')}):false}}"`
    return branch(condition, modes)
  })
  variants.push(branch(directives.elseAttr))
  return (children: string, slotted: string) => `<block ${tagCondition}>${variants.map(render => render(children, slotted)).join('')}</block>`
}

/** 生成当前模块实际用到的宿主分支；每个节点共享一份按事件名索引的 handler 表。 */
export function renderIslandTemplates(context: JsxCompileContext) {
  const { hosts, depth, slots } = collectHosts(context)
  const { directives } = context.platform
  const template = WEVU_JSX_ISLAND_TEMPLATE_NAME
  const branches: ReturnType<typeof renderHost>[] = []
  // 入口使用公开模板名。后续层名在每个容器分支都会重复，限于编译器的私有命名空间。
  const layerName = (i: number) => i ? `__wv_j${i}` : template
  const terminal = [`<block ${directives.ifAttr}="{{!tag}}">{{text}}</block>`]
  const terminalTests = [`kind=='text'`]
  let terminalModes = false
  // 文本和无子节点的控件不需要下一层模板。只生成一份，避免展开属性和事件表随深度倍增。
  for (const host of hosts.values()) {
    const render = renderHost(host, context)
    if (VOID.has(host.name)) {
      terminal.push(render('', ''))
      terminalModes ||= Boolean(host.variants)
      terminalTests.push(`tag=='${host.name}'`)
    }
    else {
      branches.push(render)
    }
  }
  const leaf = `<template ${directives.ifAttr}="{{${terminalTests.join('||')}}}" is="__wv_leaf" data="{{tag,text,props,events${terminalModes ? ',eventModes' : ''}}}"/>`
  const loop = `${directives.forAttr}="{{children}}" ${directives.keyAttr}="index"`
  const names = [...slots]
  const layers = Array.from({ length: depth }, (_, i) => {
    const name = layerName(i)
    const next = `is="${layerName(i + 1)}"`
    const child = i + 1 < depth ? `<template ${next} ${loop} data="{{...item}}"/>` : ''
    let slotted = child
    if (names.length && child) {
      // AXML 要求具名 slot 位于组件下，只有需要投影的组件才展开插槽分支。
      const invoke = `<template ${next} data="{{...item}}"/>`
      const projections = names.map((slot, index) => `<view slot="${slot}" ${index ? directives.elifAttr : directives.ifAttr}="{{item.props.slot=='${slot}'}}">${invoke}</view>`)
      slotted = `<block ${loop}>${projections.join('')}<block ${directives.elseAttr}>${invoke}</block></block>`
    }
    return `<template name="${name}">${leaf}${branches.map(branch => branch(child, slotted)).join('')}<block ${directives.elseAttr}>${child}</block></template>`
  })
  return `<template name="__wv_leaf">${terminal.join('')}</template>${layers.join('')}`
}
