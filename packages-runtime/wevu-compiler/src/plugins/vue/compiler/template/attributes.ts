import type { AttributeNode } from '@vue/compiler-core'
import type { ClassStyleBinding, TransformContext } from './types'
import { NodeTypes } from '@vue/compiler-core'
import { WEVU_CLASS_STYLE_RUNTIME_MODULE } from '@weapp-core/constants'
import { escapeWxmlAttribute } from '@weapp-core/shared'
import * as t from '@weapp-vite/ast/babelTypes'
import { generate } from '../../../../utils/babel'
import {
  normalizeClassBindingExpression,
  normalizeJsExpressionWithContext,
  normalizeStyleBindingExpression,
  normalizeWxmlExpressionWithContext,
} from './expression'
import { parseBabelExpression } from './expression/parse'
import { renderMustache } from './mustache'
import { usesNativeDeclarationContext } from './nativeDeclaration'

const BACKSLASH_RE = /\\/g
const SINGLE_QUOTE_RE = /'/g
const CR_RE = /\r/g
const LF_RE = /\n/g

function toWxmlStringLiteral(value: string) {
  const escaped = value
    .replace(BACKSLASH_RE, '\\\\')
    .replace(SINGLE_QUOTE_RE, '\\\'')
    .replace(CR_RE, '\\r')
    .replace(LF_RE, '\\n')
  return `'${escaped}'`
}

function cloneForStack(context: TransformContext) {
  return context.forStack.map(info => ({ ...info }))
}

function buildForIndexAccess(context: TransformContext): string {
  if (!context.forStack.length) {
    return ''
  }
  return context.forStack
    .map(info => `[${info.index ?? 'index'}]`)
    .join('')
}

function generateExpressionCode(exp: t.Expression) {
  const { code } = generate(exp, { compact: true })
  return code
}

const TRAILING_SEMICOLONS_RE = /;+\s*$/

function normalizeStyleFallbackValue(value: string) {
  return value.trim().replace(TRAILING_SEMICOLONS_RE, '')
}

function buildStyleErrorFallback(staticValue: string | undefined, shouldHideByDefault: boolean) {
  const segments: string[] = []
  if (staticValue?.trim()) {
    segments.push(normalizeStyleFallbackValue(staticValue))
  }
  if (shouldHideByDefault) {
    segments.push('display: none')
  }
  return segments.join(';')
}

function mergeJsExpressionParts(parts: t.Expression[]) {
  if (!parts.length) {
    return t.stringLiteral('')
  }
  if (parts.length === 1) {
    return parts[0]
  }
  return t.arrayExpression(parts)
}

function unwrapTsExpression(node: t.Expression): t.Expression {
  if (t.isTSAsExpression(node) || t.isTSNonNullExpression(node) || t.isTSTypeAssertion(node)) {
    return unwrapTsExpression(node.expression)
  }
  return node
}

function shouldPreferJsClassStyleRuntime(exp: string): boolean {
  const ast = parseBabelExpression(exp)
  if (!ast) {
    // 表达式无法解析时，为保证行为正确与可调试性，优先走 JS 运行时。
    return true
  }

  type VisitMode = 'root' | 'objectValue' | 'objectKey' | 'runtimeBranch' | 'runtimeArrayElement'

  const visit = (node: t.Expression, mode: VisitMode = 'root'): boolean => {
    const current = unwrapTsExpression(node)
    if (
      t.isIdentifier(current)
      || t.isMemberExpression(current)
      || t.isOptionalMemberExpression(current)
      || t.isCallExpression(current)
      || t.isOptionalCallExpression(current)
      || t.isThisExpression(current)
      || t.isSuper(current)
      || t.isAwaitExpression(current)
      || t.isYieldExpression(current)
      || t.isNewExpression(current)
    ) {
      if (mode === 'objectValue' || mode === 'objectKey') {
        return t.isCallExpression(current)
          || t.isOptionalCallExpression(current)
          || t.isNewExpression(current)
          || t.isAwaitExpression(current)
          || t.isYieldExpression(current)
      }
      return true
    }
    if (
      t.isStringLiteral(current)
      || t.isNumericLiteral(current)
      || t.isBooleanLiteral(current)
      || t.isNullLiteral(current)
      || t.isBigIntLiteral(current)
      || t.isRegExpLiteral(current)
    ) {
      return false
    }
    if (t.isTemplateLiteral(current)) {
      return current.expressions.some(exp => visit(exp as t.Expression, mode))
    }
    if (t.isArrayExpression(current)) {
      for (const element of current.elements) {
        if (!element || t.isSpreadElement(element)) {
          return true
        }
        const elementMode = mode === 'runtimeBranch'
          || mode === 'runtimeArrayElement'
          || mode === 'objectValue'
          ? 'runtimeArrayElement'
          : 'root'
        if (visit(element as t.Expression, elementMode)) {
          return true
        }
      }
      return false
    }
    if (t.isObjectExpression(current)) {
      if (mode === 'runtimeBranch' || mode === 'runtimeArrayElement' || mode === 'objectValue') {
        return true
      }
      for (const property of current.properties) {
        if (t.isSpreadElement(property) || !t.isObjectProperty(property)) {
          return true
        }
        if (property.computed) {
          if (!t.isExpression(property.key) || visit(property.key, 'objectKey')) {
            return true
          }
        }
        if (!t.isExpression(property.value) || visit(property.value, 'objectValue')) {
          return true
        }
      }
      return false
    }
    if (t.isConditionalExpression(current)) {
      return visit(current.test, mode)
        || visit(current.consequent, 'runtimeBranch')
        || visit(current.alternate, 'runtimeBranch')
    }
    if (t.isLogicalExpression(current) || t.isBinaryExpression(current)) {
      if (t.isPrivateName(current.left) || t.isPrivateName(current.right)) {
        return true
      }
      return visit(current.left as t.Expression, 'runtimeBranch')
        || visit(current.right as t.Expression, 'runtimeBranch')
    }
    if (t.isUnaryExpression(current)) {
      return visit(current.argument, mode)
    }
    return true
  }

  return visit(ast)
}

function createClassStyleBinding(
  context: TransformContext,
  type: ClassStyleBinding['type'],
  exp: string,
  expAst?: ClassStyleBinding['expAst'],
  errorFallback?: string,
): ClassStyleBinding {
  const sameTypeCount = context.classStyleBindings.filter(binding => binding.type === type).length
  const name = type === 'class'
    ? `__wv_cls_${sameTypeCount}`
    : type === 'style'
      ? `__wv_style_${sameTypeCount}`
      : `__wv_bind_${sameTypeCount}`
  const binding: ClassStyleBinding = {
    name,
    type,
    exp,
    expAst,
    forStack: cloneForStack(context),
    conditions: context.bindingConditions?.slice(),
  }
  if (errorFallback !== undefined) {
    binding.errorFallback = errorFallback
  }
  return binding
}

export function renderClassAttribute(
  staticClass: string | undefined,
  dynamicClassExp: string | undefined,
  context: TransformContext,
): string | undefined {
  const staticValue = staticClass?.trim()
  if (!dynamicClassExp) {
    return staticValue ? `class="${staticValue}"` : undefined
  }

  const parts = []
  if (staticValue) {
    parts.push(toWxmlStringLiteral(staticValue))
  }
  // wxs 模式并不代表“所有表达式都走 wxs”。
  // 当表达式包含复杂/动态访问（如标识符、成员访问、调用等）时，
  // 为避免小程序模板表达式能力差异带来的不一致，这里回退到 js 运行时。
  const useWxsRuntime = context.classStyleRuntime === 'wxs' && !shouldPreferJsClassStyleRuntime(dynamicClassExp)
  if (useWxsRuntime) {
    const normalizedParts = normalizeClassBindingExpression(dynamicClassExp, context)
    for (const part of normalizedParts) {
      parts.push(`(${part})`)
    }
    const mergedExp = parts.length > 1 ? `[${parts.join(',')}]` : parts[0]

    context.classStyleWxs = true
    return `class="${renderMustache(`${WEVU_CLASS_STYLE_RUNTIME_MODULE}.cls(${mergedExp})`, context)}"`
  }

  const jsParts: t.Expression[] = []
  if (staticValue) {
    jsParts.push(t.stringLiteral(staticValue))
  }
  const dynamicAst = normalizeJsExpressionWithContext(dynamicClassExp, context, {
    hint: 'class 绑定',
    runtimePropAccess: 'helper',
  })
  if (dynamicAst) {
    jsParts.push(dynamicAst)
  }
  const expAst = mergeJsExpressionParts(jsParts)
  const exp = generateExpressionCode(expAst)
  const binding = createClassStyleBinding(context, 'class', exp, expAst, staticValue ?? '')
  context.classStyleBindings.push(binding)
  const indexAccess = buildForIndexAccess(context)
  return `class="${renderMustache(`${binding.name}${indexAccess}`, context)}"`
}

export function renderStyleAttribute(
  staticStyle: string | undefined,
  dynamicStyleExp: string | undefined,
  vShowExp: string | undefined,
  context: TransformContext,
): string | undefined {
  const staticValue = staticStyle?.trim()
  const hasDynamic = Boolean(dynamicStyleExp || vShowExp)
  if (!hasDynamic) {
    return staticValue ? `style="${staticValue}"` : undefined
  }

  const parts: string[] = []
  if (staticValue) {
    parts.push(toWxmlStringLiteral(staticValue))
  }
  // style 与 class 使用同一套“表达式级回退”规则：
  // - 简单字面量/纯数组对象结构可走 wxs；
  // - 一旦表达式动态性较强，则回退到 js 运行时计算。
  const useWxsRuntime = context.classStyleRuntime === 'wxs'
    && (!dynamicStyleExp || !shouldPreferJsClassStyleRuntime(dynamicStyleExp))
  if (useWxsRuntime) {
    if (dynamicStyleExp) {
      const normalizedParts = normalizeStyleBindingExpression(dynamicStyleExp, context)
      for (const part of normalizedParts) {
        parts.push(`(${part})`)
      }
    }
    if (vShowExp) {
      const normalizedShow = normalizeWxmlExpressionWithContext(vShowExp, context)
      parts.push(`(${normalizedShow}) ? '' : 'display: none'`)
    }
    const mergedExp = parts.length > 1 ? `[${parts.join(',')}]` : (parts[0] || '\'\'')

    context.classStyleWxs = true
    return `style="${renderMustache(`${WEVU_CLASS_STYLE_RUNTIME_MODULE}.style(${mergedExp})`, context)}"`
  }

  const jsParts: t.Expression[] = []
  if (staticValue) {
    jsParts.push(t.stringLiteral(staticValue))
  }
  if (dynamicStyleExp) {
    const dynamicAst = normalizeJsExpressionWithContext(dynamicStyleExp, context, {
      hint: 'style 绑定',
      runtimePropAccess: 'helper',
    })
    if (dynamicAst) {
      jsParts.push(dynamicAst)
    }
  }
  if (vShowExp) {
    const showAst = normalizeJsExpressionWithContext(vShowExp, context, {
      hint: 'v-show',
      runtimePropAccess: 'helper',
    })
    if (showAst) {
      jsParts.push(t.conditionalExpression(
        showAst,
        t.stringLiteral(''),
        t.stringLiteral('display: none'),
      ))
    }
  }
  const expAst = mergeJsExpressionParts(jsParts)
  const exp = generateExpressionCode(expAst)
  const binding = createClassStyleBinding(
    context,
    'style',
    exp,
    expAst,
    buildStyleErrorFallback(staticValue, Boolean(vShowExp)),
  )
  context.classStyleBindings.push(binding)
  const indexAccess = buildForIndexAccess(context)
  return `style="${renderMustache(`${binding.name}${indexAccess}`, context)}"`
}

/** 在已建立的循环体作用域内重写原生属性，循环列表仍由节点入口按外层作用域处理。 */
export function normalizeNativeAttributeValue(value: string, context: TransformContext): string {
  if (!usesNativeDeclarationContext(context)
    || !value.includes('{{')
    || !context.forStack.some(info => info.itemAliases || info.itemAccess)) {
    return value
  }
  return value.replace(/\{\{([\s\S]+?)\}\}/g, (_match, expression: string) => {
    return renderMustache(normalizeWxmlExpressionWithContext(expression, context), context)
  })
}

export function transformAttribute(node: AttributeNode, context: TransformContext, nameOverride?: string): string {
  const { value } = node
  const name = nameOverride ?? node.name
  if (!value) {
    return name
  }

  // 处理静态属性
  if (value.type === NodeTypes.TEXT) {
    const content = node.name === context.platform.directives.forAttr
      ? value.content
      : normalizeNativeAttributeValue(value.content, context)
    return `${name}="${escapeWxmlAttribute(content)}"`
  }

  return `${name}=""`
}
