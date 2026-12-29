/* eslint-disable ts/no-use-before-define -- 静态模板渲染器按 JSX 递归结构组织。 */
import type {
  Expression,
  JSXAttribute,
  JSXElement,
  JSXExpressionContainer,
  JSXFragment,
} from '@weapp-vite/ast/babelTypes'
import type { StaticTemplateRenderContext } from './types'
import {
  WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME,
  WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME,
  WEAPP_REACT_EVENT_METHOD_NAME,
  WEAPP_REACT_TAP_OWNER_KEY,
} from '@weapp-core/constants'
import { escapeWxmlAttribute, escapeWxmlText } from '@weapp-core/shared'
import * as t from '@weapp-vite/ast/babelTypes'
import { compileStaticStyle } from './style'
import { ReactStaticTemplateUnsupportedError } from './types'

const INTRINSIC_HOST_TAGS = new Set(['button', 'input', 'text', 'view'])

const EVENT_NAMES: Record<string, string> = {
  onChange: 'bindchange',
  onInput: 'bindinput',
}
const EVENT_PROP_RE = /^on[A-Z]/
const IDENTIFIER_RE = /^[A-Z_$][\w$]*$/i

function normalizeJsxText(value: string) {
  return value
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .join(' ')
}

interface ResolvedTag {
  kind: 'host' | 'native' | 'slot'
  tag: string
}

function readTagName(node: JSXElement['openingElement']['name'], context: StaticTemplateRenderContext): ResolvedTag {
  if (!t.isJSXIdentifier(node)) {
    throw new ReactStaticTemplateUnsupportedError('static template 暂不支持 member/namespaced JSX tag')
  }
  if (INTRINSIC_HOST_TAGS.has(node.name)) {
    return { kind: 'host', tag: node.name }
  }
  if (node.name === 'slot') {
    return { kind: 'slot', tag: 'slot' }
  }
  if (!t.react.isCompatTag(node.name) && context.isModuleBinding(node.name)) {
    const tag = context.hostComponentTags.get(node.name)
    if (tag) {
      return { kind: 'host', tag }
    }
    if (context.slotComponentNames.has(node.name)) {
      return { kind: 'slot', tag: 'slot' }
    }
    const nativeTag = context.nativeComponentTags.get(node.name)
    if (nativeTag) {
      context.usedNativeComponents.add(nativeTag)
      return { kind: 'native', tag: nativeTag }
    }
  }
  throw new ReactStaticTemplateUnsupportedError(`static template 暂不支持动态组件 <${node.name}>`)
}

function readAttributeExpression(attribute: JSXAttribute) {
  if (!attribute.value) {
    return t.booleanLiteral(true) as Expression
  }
  if (t.isStringLiteral(attribute.value)) {
    return attribute.value as Expression
  }
  if (!t.isJSXExpressionContainer(attribute.value) || t.isJSXEmptyExpression(attribute.value.expression)) {
    return undefined
  }
  return attribute.value.expression as Expression
}

function readStaticPrimitive(expression: Expression) {
  if (t.isStringLiteral(expression) || t.isNumericLiteral(expression) || t.isBooleanLiteral(expression)) {
    return expression.value
  }
  if (t.isTemplateLiteral(expression) && expression.expressions.length === 0) {
    return expression.quasis[0]?.value.cooked ?? ''
  }
  return undefined
}

function appendInternalAttribute(element: JSXElement, name: string, value: string) {
  element.openingElement.attributes.push(
    t.jsxAttribute(t.jsxIdentifier(name), t.stringLiteral(value)),
  )
}

function toKebabCase(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
}

function resolveNativeEvent(name: string) {
  if (!EVENT_PROP_RE.test(name)) {
    return undefined
  }
  const capture = name.endsWith('Capture')
  const eventName = name.slice(2, capture ? -7 : undefined)
  if (!eventName) {
    return undefined
  }
  return `${capture ? 'capture-bind' : 'bind'}:${toKebabCase(eventName)}`
}

function renderBindingExpression(slot: string, name: string) {
  return IDENTIFIER_RE.test(name)
    ? `slots.${slot}.${name}`
    : `slots.${slot}['${name}']`
}

const TAP_OWNER_ATTRIBUTE = `data-${toKebabCase(WEAPP_REACT_TAP_OWNER_KEY)}`

function compileAttributes(
  element: JSXElement,
  slot: string,
  bindingFields: Set<string>,
  tagKind: ResolvedTag['kind'],
  ancestorTapOwner: string | undefined,
) {
  const output: string[] = []
  let hasEvent = false
  let hasTap = false
  let hasTapCapture = false
  for (const attribute of element.openingElement.attributes) {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name)) {
      throw new ReactStaticTemplateUnsupportedError('static template 暂不支持 JSX spread 或动态属性名')
    }
    const name = attribute.name.name
    if (name === 'key') {
      continue
    }
    if (name === 'onTap') {
      hasTap = true
      continue
    }
    if (name === 'onTapCapture') {
      hasTapCapture = true
      continue
    }
    const eventName = tagKind === 'native' ? resolveNativeEvent(name) : EVENT_NAMES[name]
    if (eventName) {
      hasEvent = true
      output.push(`${eventName}="${WEAPP_REACT_EVENT_METHOD_NAME}"`)
      continue
    }
    if (EVENT_PROP_RE.test(name)) {
      throw new ReactStaticTemplateUnsupportedError(`static template 暂不支持事件 ${name}`)
    }
    const expression = readAttributeExpression(attribute)
    if (!expression) {
      continue
    }
    const outputName = name === 'className' ? 'class' : name
    if (name === 'style' && t.isObjectExpression(expression)) {
      const style = compileStaticStyle(expression)
      if (style !== undefined) {
        output.push(`style="${escapeWxmlAttribute(style)}"`)
        continue
      }
    }
    const staticValue = readStaticPrimitive(expression)
    if (staticValue !== undefined) {
      output.push(`${outputName}="${escapeWxmlAttribute(String(staticValue))}"`)
      continue
    }
    bindingFields.add(name)
    output.push(`${outputName}="{{${renderBindingExpression(slot, name)}}}"`)
  }
  const tapOwner = hasTap || hasTapCapture ? slot : ancestorTapOwner
  // A native component can emit a capture-only tap below the bridge or a direct
  // non-capturing tap at the bridge. Neither binding can receive both.
  if (hasTapCapture) {
    output.push(`capture-bind:tap="${WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME}"`)
  }
  if (hasTap) {
    output.push(`bind:tap="${WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME}"`)
  }
  if (hasEvent || tapOwner) {
    output.push(`data-sid="${slot}"`)
  }
  if (tapOwner) {
    output.push(`${TAP_OWNER_ATTRIBUTE}="${tapOwner}"`)
    // Untagged native/projected content inherits the closest binding's mark.
    // Marking the virtual slot also exposes its dataset as the retargeted origin.
    if (tapOwner === slot || tagKind === 'slot') {
      output.push(`mark:${WEAPP_REACT_TAP_OWNER_KEY}="${tapOwner}"`)
    }
  }
  return { attributes: output, tapOwner }
}

function isDynamicTextExpression(node: JSXExpressionContainer) {
  return !t.isJSXEmptyExpression(node.expression)
    && readStaticPrimitive(node.expression as Expression) === undefined
}

function compileStaticChildren(
  children: JSXElement['children'],
  context: StaticTemplateRenderContext,
  tapOwner: string | undefined,
): string {
  return children.map((child) => {
    if (t.isJSXText(child)) {
      return escapeWxmlText(normalizeJsxText(child.value))
    }
    if (t.isJSXElement(child)) {
      return compileStaticElement(child, context, tapOwner)
    }
    if (t.isJSXFragment(child)) {
      return compileStaticChildren(child.children, context, tapOwner)
    }
    if (t.isJSXExpressionContainer(child)) {
      if (t.isJSXEmptyExpression(child.expression)) {
        return ''
      }
      const value = readStaticPrimitive(child.expression as Expression)
      if (value !== undefined) {
        return escapeWxmlText(String(value))
      }
      throw new ReactStaticTemplateUnsupportedError('static template 的容器节点暂不支持动态结构表达式')
    }
    return ''
  }).join('')
}

function compileStaticElement(element: JSXElement, context: StaticTemplateRenderContext, ancestorTapOwner: string | undefined): string {
  const resolvedTag = readTagName(element.openingElement.name, context)
  const { tag } = resolvedTag
  const slot = `s${context.slotSeed++}`
  const bindingFields = new Set<string>()
  const slotRecord = {
    bindings: [] as string[],
    id: slot,
    tag,
  }
  context.slots.push(slotRecord)
  const { attributes, tapOwner } = compileAttributes(element, slot, bindingFields, resolvedTag.kind, ancestorTapOwner)
  const { children } = element
  const hasDynamicText = (tag === 'text' || tag === 'button')
    && children.some(child => t.isJSXExpressionContainer(child) && isDynamicTextExpression(child))

  let content: string
  if (hasDynamicText) {
    if (children.some(child => t.isJSXElement(child) || t.isJSXFragment(child))) {
      throw new ReactStaticTemplateUnsupportedError(`static template 的 <${tag}> 不支持动态文本与元素子节点混用`)
    }
    bindingFields.add('text')
    content = `{{slots.${slot}.text}}`
  }
  else {
    content = compileStaticChildren(children, context, tapOwner)
  }

  appendInternalAttribute(element, '__slot', slot)
  if (bindingFields.size > 0) {
    appendInternalAttribute(element, '__bindingFields', [...bindingFields].join(','))
  }
  slotRecord.bindings = [...bindingFields]

  const attributeSegment = attributes.length > 0 ? ` ${attributes.join(' ')}` : ''
  if (resolvedTag.kind === 'slot' && children.length > 0) {
    throw new ReactStaticTemplateUnsupportedError('static template 的 <Slot> 不支持子节点')
  }
  const template = element.openingElement.selfClosing
    ? `<${tag}${attributeSegment} />`
    : `<${tag}${attributeSegment}>${content}</${tag}>`
  // 原生组件必须从首次已提交的绑定快照挂载；以 slot 对象判断，保留 0/false/空字符串属性。
  return resolvedTag.kind === 'native' && bindingFields.size > 0
    ? `<block wx:if="{{slots.${slot}}}">${template}</block>`
    : template
}

export function renderStaticTemplate(root: JSXElement | JSXFragment, context: StaticTemplateRenderContext) {
  return t.isJSXElement(root)
    ? compileStaticElement(root, context, undefined)
    : compileStaticChildren(root.children, context, undefined)
}
