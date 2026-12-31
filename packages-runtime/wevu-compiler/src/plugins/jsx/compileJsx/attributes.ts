import type {
  Expression,
  JSXAttribute,
  JSXElement,
  JSXSpreadAttribute,
} from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext } from './types'
import { WEVU_INLINE_HANDLER } from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import {
  INLINE_DATASET_KEY,
  normalizeEventDatasetSuffix,
} from '../../../inlineDataset'
import { normalizeComponentHostName } from '../../../utils/text'
import {
  escapeAttr,
  normalizeInterpolationExpression,
  registerInlineExpression,
  renderMustache,
  unwrapTsExpression,
} from './ast'
import { recordJsxBinding } from './bindingManifest'
import { warnUnsupportedJsxModels } from './diagnostics'

const ON_EVENT_RE = /^on[A-Z]/
const CATCH_EVENT_RE = /^catch[A-Z]/
const CAPTURE_BIND_EVENT_RE = /^captureBind[A-Z]/
const CAPTURE_CATCH_EVENT_RE = /^captureCatch[A-Z]/
const MUT_BIND_EVENT_RE = /^mutBind[A-Z]/
const UPPERCASE_STYLE_RE = /[A-Z]/g

function isEventBinding(name: string) {
  return ON_EVENT_RE.test(name)
    || CATCH_EVENT_RE.test(name)
    || CAPTURE_BIND_EVENT_RE.test(name)
    || CAPTURE_CATCH_EVENT_RE.test(name)
    || MUT_BIND_EVENT_RE.test(name)
}

function lowerFirstEventName(name: string) {
  if (!name) {
    return name
  }
  return `${name.charAt(0).toLowerCase()}${name.slice(1)}`
}

function resolveMappedEventName(rawName: string, context: JsxCompileContext, isComponent: boolean) {
  const resolveEvent = (name: string) => {
    const eventName = lowerFirstEventName(name)
    return isComponent ? eventName : context.platform.mapEventName(eventName)
  }

  if (CAPTURE_BIND_EVENT_RE.test(rawName)) {
    return resolveEvent(rawName.slice('captureBind'.length))
  }
  if (CAPTURE_CATCH_EVENT_RE.test(rawName)) {
    return resolveEvent(rawName.slice('captureCatch'.length))
  }
  if (MUT_BIND_EVENT_RE.test(rawName)) {
    return resolveEvent(rawName.slice('mutBind'.length))
  }
  if (CATCH_EVENT_RE.test(rawName)) {
    return resolveEvent(rawName.slice('catch'.length))
  }

  return resolveEvent(rawName.slice('on'.length))
}

export function toEventBindingName(rawName: string, context: JsxCompileContext, isComponent: boolean, tagName?: string) {
  const eventName = resolveMappedEventName(rawName, context, isComponent)
  if (ON_EVENT_RE.test(rawName) && !isComponent) {
    const sourceEventName = lowerFirstEventName(rawName.slice('on'.length))
    const exactBinding = context.platform.eventBindingAlias?.(sourceEventName, tagName)
    if (exactBinding) {
      return exactBinding
    }
  }

  if (CAPTURE_BIND_EVENT_RE.test(rawName)) {
    return context.platform.eventBindingAttr(`capture-bind:${eventName}`)
  }
  if (CAPTURE_CATCH_EVENT_RE.test(rawName)) {
    return context.platform.eventBindingAttr(`capture-catch:${eventName}`)
  }
  if (MUT_BIND_EVENT_RE.test(rawName)) {
    return context.platform.eventBindingAttr(`mut-bind:${eventName}`)
  }
  if (CATCH_EVENT_RE.test(rawName)) {
    return context.platform.eventBindingAttr(`catch:${eventName}`)
  }

  return context.platform.eventBindingAttr(`bind:${eventName}`)
}

export function readJsxAttributeExpression(value: JSXAttribute['value']) {
  if (!value) {
    return t.booleanLiteral(true) as Expression
  }
  if (t.isStringLiteral(value)) {
    return value as Expression
  }
  if (!t.isJSXExpressionContainer(value)) {
    return null
  }
  if (t.isJSXEmptyExpression(value.expression)) {
    return null
  }
  return unwrapTsExpression(value.expression as Expression)
}

export function extractJsxKeyExpression(node: JSXElement, context?: JsxCompileContext): string | null {
  for (const attr of node.openingElement.attributes) {
    if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name)) {
      continue
    }
    if (attr.name.name !== 'key') {
      continue
    }
    const exp = readJsxAttributeExpression(attr.value)
    if (!exp) {
      return null
    }
    if (t.isStringLiteral(exp)) {
      return exp.value
    }
    return normalizeInterpolationExpression(exp, context)
  }
  return null
}

function compileEventAttribute(
  name: string,
  value: JSXAttribute['value'],
  context: JsxCompileContext,
  isComponent: boolean,
  tagName?: string,
): string[] {
  const bindAttr = toEventBindingName(name, context, isComponent, tagName)
  const eventName = resolveMappedEventName(name, context, isComponent)
  const eventSuffix = normalizeEventDatasetSuffix(eventName)
  const exp = readJsxAttributeExpression(value)
  if (!exp) {
    return []
  }

  if (t.isStringLiteral(exp) && exp.value) {
    return [`${bindAttr}="${escapeAttr(exp.value)}"`]
  }

  if (t.isIdentifier(exp)) {
    return [`${bindAttr}="${escapeAttr(exp.name)}"`]
  }

  if (
    t.isMemberExpression(exp)
    && !exp.computed
    && t.isThisExpression(exp.object)
    && t.isIdentifier(exp.property)
  ) {
    return [`${bindAttr}="${escapeAttr(exp.property.name)}"`]
  }

  context.bindingManifest.features.inlineEvents = true
  const inline = registerInlineExpression(exp, context)
  const attrs = [`data-${INLINE_DATASET_KEY}-${eventSuffix}="${inline.id}"`, `${bindAttr}="${WEVU_INLINE_HANDLER}"`]
  inline.scopeKeys.forEach((scopeKey, index) => {
    attrs.push(`data-wv-s${index}="${renderMustache(scopeKey, context)}"`)
  })
  return attrs
}

function compileNormalAttribute(
  name: string,
  value: JSXAttribute['value'],
  context: JsxCompileContext,
  isComponent: boolean,
): string | null {
  const normalizedName = name === 'className' ? 'class' : isComponent ? normalizeComponentHostName(name) : name
  const exp = readJsxAttributeExpression(value)
  if (!exp) {
    return null
  }

  if (t.isStringLiteral(exp)) {
    return `${normalizedName}="${escapeAttr(exp.value)}"`
  }

  if (t.isBooleanLiteral(exp)) {
    return `${normalizedName}="${renderMustache(String(exp.value), context)}"`
  }

  if (normalizedName === 'class') {
    // eslint-disable-next-line ts/no-use-before-define
    const value = resolveStaticClass(exp)
    if (value != null) {
      return `class="${escapeAttr(value)}"`
    }
  }
  if (normalizedName === 'style') {
    // eslint-disable-next-line ts/no-use-before-define
    const value = resolveStaticStyle(exp)
    if (value != null) {
      return `style="${escapeAttr(value)}"`
    }
  }

  const kind = normalizedName === 'class'
    ? 'class'
    : normalizedName === 'style'
      ? 'style'
      : isComponent
        ? 'component-prop'
        : 'attribute'
  recordJsxBinding(context, exp, kind)
  if (isComponent && (t.isArrowFunctionExpression(exp) || t.isFunctionExpression(exp))) {
    context.bindingManifest.features.functionProps = true
  }
  const normalizedExp = normalizeInterpolationExpression(exp, context)
  return `${normalizedName}="${renderMustache(normalizedExp, context)}"`
}

function compileNamedAttribute(
  name: string,
  value: JSXAttribute['value'],
  context: JsxCompileContext,
  isComponent: boolean,
  tagName?: string,
): string[] {
  if (name === 'key') {
    return []
  }
  if (name === 'v-html') {
    context.warnings.push('小程序不支持 JSX v-html，请使用 rich-text 组件替代。')
    return []
  }
  if (name === 'v-if' || name === 'v-show' || name === 'v-text' || name === 'v-for') {
    return []
  }
  if (name === 'v-slots' || name === 'v-model') {
    context.warnings.push(`JSX ${name} 需要 Wevu runtime 语义，已生成确定性诊断。`)
    return []
  }
  if (name.startsWith('v-')) {
    context.warnings.push(`小程序不支持 JSX 自定义指令 ${name}，已移除该指令。`)
    return []
  }
  if (name === 'innerHTML' || name.startsWith('domProps')) {
    context.warnings.push(`小程序不支持 JSX DOM property ${name}，已移除该属性。`)
    return []
  }
  if (isEventBinding(name)) {
    return compileEventAttribute(name, value, context, isComponent, tagName)
  }
  const normalAttr = compileNormalAttribute(name, value, context, isComponent)
  return normalAttr ? [normalAttr] : []
}

export function compileJsxAttributes(
  attributes: Array<JSXAttribute | JSXSpreadAttribute>,
  context: JsxCompileContext,
  options?: { isComponent?: boolean, tagName?: string },
): string[] {
  const isComponent = options?.isComponent === true
  const output: string[] = []
  for (const attr of attributes) {
    if (t.isJSXSpreadAttribute(attr)) {
      const argument = unwrapTsExpression(attr.argument as Expression)
      if (t.isObjectExpression(argument)) {
        for (const property of argument.properties) {
          if (t.isObjectProperty(property) && !property.computed && (t.isIdentifier(property.key) || t.isStringLiteral(property.key))) {
            const value = property.value
            if (t.isExpression(value)) {
              const name = t.isIdentifier(property.key) ? property.key.name : property.key.value
              output.push(...compileNamedAttribute(name, t.jsxExpressionContainer(value), context, isComponent, options?.tagName))
            }
          }
          else {
            context.warnings.push('JSX spread attributes 包含无法静态展开的属性，已保留为 dynamic island。')
          }
        }
      }
      else {
        context.warnings.push('动态 JSX spread attributes 无法映射为静态 WXML，已生成确定性诊断。')
      }
      continue
    }
    if (t.isJSXNamespacedName(attr.name)) {
      const namespace = attr.name.namespace.name
      const name = attr.name.name.name
      if (namespace.startsWith('v-')) {
        context.warnings.push(`小程序不支持 JSX 自定义指令 ${namespace}:${name}，已移除该指令。`)
      }
      else {
        context.warnings.push(`小程序不支持 JSX 命名属性 ${namespace}:${name}，已移除该属性。`)
      }
      continue
    }
    if (!t.isJSXIdentifier(attr.name)) {
      context.warnings.push('小程序不支持 JSX 动态属性名，已移除该属性。')
      continue
    }

    const name = attr.name.name
    if (name === 'v-models') {
      // 当前脚本已在模板提取前诊断；跨文件静态展开的 JSX 不在该语法树中。
      if (attr.name.loc?.filename !== context.filename) {
        warnUnsupportedJsxModels(context, attr.name)
      }
      continue
    }
    output.push(...compileNamedAttribute(name, attr.value, context, isComponent, options?.tagName))
  }
  return output
}

function staticObjectKey(node: t.ObjectProperty['key']) {
  if (t.isIdentifier(node)) {
    return node.name
  }
  if (t.isStringLiteral(node)) {
    return node.value
  }
  return undefined
}

function resolveStaticClass(exp: Expression): string | undefined {
  if (t.isStringLiteral(exp) || t.isNumericLiteral(exp)) {
    return String(exp.value)
  }
  if (t.isArrayExpression(exp)) {
    const values = exp.elements.map((element) => {
      if (!element || !t.isExpression(element)) {
        return ''
      }
      return resolveStaticClass(element)
    })
    return values.some(value => value == null) ? undefined : values.filter(Boolean).join(' ')
  }
  if (t.isObjectExpression(exp)) {
    const values: string[] = []
    for (const property of exp.properties) {
      if (!t.isObjectProperty(property) || property.computed || !t.isBooleanLiteral(property.value)) {
        return undefined
      }
      const key = staticObjectKey(property.key)
      if (key == null) {
        return undefined
      }
      if (property.value.value) {
        values.push(key)
      }
    }
    return values.join(' ')
  }
  return undefined
}

function resolveStaticStyle(exp: Expression): string | undefined {
  if (t.isStringLiteral(exp)) {
    return exp.value
  }
  if (t.isArrayExpression(exp)) {
    const values = exp.elements.map((element) => {
      if (!element || !t.isExpression(element)) {
        return ''
      }
      return resolveStaticStyle(element)
    })
    return values.some(value => value == null) ? undefined : values.filter(Boolean).join(';')
  }
  if (!t.isObjectExpression(exp)) {
    return undefined
  }
  const values: string[] = []
  for (const property of exp.properties) {
    if (!t.isObjectProperty(property) || property.computed) {
      return undefined
    }
    const key = staticObjectKey(property.key)?.replace(UPPERCASE_STYLE_RE, char => `-${char.toLowerCase()}`)
    if (!key || (!t.isStringLiteral(property.value) && !t.isNumericLiteral(property.value))) {
      return undefined
    }
    values.push(`${key}:${property.value.value}`)
  }
  return values.join(';')
}

export function isStaticClassStyleExpression(exp: Expression) {
  return resolveStaticClass(exp) != null || resolveStaticStyle(exp) != null
}
