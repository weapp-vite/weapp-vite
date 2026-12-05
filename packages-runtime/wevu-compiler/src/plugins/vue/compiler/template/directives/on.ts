import type { DirectiveNode } from '@vue/compiler-core'
import type { TransformContext } from '../types'
import { NodeTypes } from '@vue/compiler-core'
import {
  WEVU_INLINE_HANDLER,
  WEVU_NOOP_HANDLER,
  WEVU_OWNER_HANDLER,
} from '@weapp-core/constants'
import { escapeWxmlAttribute } from '@weapp-core/shared'
import {
  INLINE_DATASET_KEY,
  INLINE_EVENT_DETAIL_KEY,
  INLINE_HANDLER_KEY,
  normalizeEventDatasetSuffix,
} from '../../../../../inlineDataset'

import { warn } from '../diagnostics'
import { normalizeWxmlExpressionWithContext, registerInlineExpression } from '../expression'
import { renderMustache } from '../mustache'

const SIMPLE_IDENTIFIER_RE = /^[A-Z_$][\w$]*$/i

const isSimpleHandler = (value: string) => SIMPLE_IDENTIFIER_RE.test(value)

function isScriptSetupHandlerBinding(value: string, context: TransformContext) {
  return isSimpleHandler(value) && Boolean(context.scriptSetupBindings?.[value])
}

function shouldUseDetailPayload(options?: { isComponent?: boolean }) {
  return options?.isComponent === true
}

function buildInlineScopeAttrs(scopeBindings: string[], context: TransformContext): string[] {
  return scopeBindings.map((binding, index) => {
    const escaped = escapeWxmlAttribute(binding)
    return `data-wv-s${index}="${renderMustache(escaped, context)}"`
  })
}

function buildInlineIndexAttrs(indexBindings: string[], context: TransformContext): string[] {
  return indexBindings.map((binding, index) => {
    const escaped = escapeWxmlAttribute(binding)
    return `data-wv-i${index}="${renderMustache(escaped, context)}"`
  })
}

function resolveEventPrefix(modifiers: DirectiveNode['modifiers']) {
  const hasCatch = modifiers.some(modifier => modifier.content === 'catch')
  const hasStop = modifiers.some(modifier => modifier.content === 'stop')
  const hasCapture = modifiers.some(modifier => modifier.content === 'capture')
  const hasMut = modifiers.some(modifier => modifier.content === 'mut')

  if ((hasCatch || hasStop) && hasCapture) {
    return 'capture-catch'
  }
  if (hasCatch || hasStop) {
    return 'catch'
  }
  if (hasMut) {
    return 'mut-bind'
  }
  if (hasCapture) {
    return 'capture-bind'
  }

  return 'bind'
}

export function rejectUnsupportedDynamicOnName(
  node: DirectiveNode,
  context: TransformContext,
): boolean {
  const { arg } = node
  if (arg?.type !== NodeTypes.SIMPLE_EXPRESSION || arg.isStatic) {
    return false
  }
  warn(context, '小程序模板暂不支持动态 v-on 参数名，已忽略该事件绑定。', node.loc)
  return true
}

export function transformOnDirective(
  node: DirectiveNode,
  context: TransformContext,
  options?: {
    isComponent?: boolean
    tagName?: string
  },
): string | null {
  const { exp, arg } = node
  if (!arg) {
    if (exp?.type === NodeTypes.SIMPLE_EXPRESSION && exp.content.trim()) {
      warn(context, '小程序暂不支持对象形式 v-on，已忽略该对象监听；请改用显式事件绑定。', node.loc)
    }
    else {
      warn(context, 'v-on 缺少对象监听表达式。', node.loc, 'template', 'WV2001')
    }
    return null
  }
  if (rejectUnsupportedDynamicOnName(node, context)) {
    return null
  }
  const argValue = arg.type === NodeTypes.SIMPLE_EXPRESSION ? arg.content : ''
  const mappedEvent = options?.isComponent === true
    ? argValue
    : context.platform.mapEventName(argValue)
  const eventPrefix = resolveEventPrefix(node.modifiers)
  const bindAttr = eventPrefix === 'bind' && options?.isComponent !== true
    ? context.platform.eventBindingAlias?.(argValue, options?.tagName)
    ?? context.platform.eventBindingAttr(`${eventPrefix}:${mappedEvent}`)
    : context.platform.eventBindingAttr(`${eventPrefix}:${mappedEvent}`)
  const rawExpValue = exp?.type === NodeTypes.SIMPLE_EXPRESSION ? exp.content.trim() : ''
  if (!rawExpValue) {
    // 空处理函数会禁用绑定；需要拦截事件时绑定一个真实方法。
    return eventPrefix === 'catch' || eventPrefix === 'capture-catch'
      ? `${bindAttr}="${WEVU_NOOP_HANDLER}"`
      : null
  }

  const eventSuffix = normalizeEventDatasetSuffix(mappedEvent)
  const useDetailPayload = shouldUseDetailPayload(options)
  const shouldBridgeSimpleHandler = useDetailPayload || isScriptSetupHandlerBinding(rawExpValue, context)
  const inlineSource = shouldBridgeSimpleHandler && isSimpleHandler(rawExpValue)
    ? `${rawExpValue}($event)`
    : rawExpValue
  const isInlineExpression = !isSimpleHandler(inlineSource)
  const inlineExpression = isInlineExpression ? registerInlineExpression(inlineSource, context) : null
  const detailAttr = useDetailPayload ? `data-${INLINE_EVENT_DETAIL_KEY}-${eventSuffix}="1"` : ''
  if (context.rewriteScopedSlot) {
    if (inlineExpression) {
      const scopeAttrs = buildInlineScopeAttrs(inlineExpression.scopeBindings, context)
      const indexAttrs = buildInlineIndexAttrs(inlineExpression.indexBindings, context)
      return [
        detailAttr,
        `data-${INLINE_DATASET_KEY}-${eventSuffix}="${inlineExpression.id}"`,
        ...scopeAttrs,
        ...indexAttrs,
        `${bindAttr}="${WEVU_OWNER_HANDLER}"`,
      ].filter(Boolean).join(' ')
    }
    if (!isInlineExpression) {
      return [detailAttr, `data-${INLINE_HANDLER_KEY}-${eventSuffix}="${rawExpValue}"`, `${bindAttr}="${WEVU_OWNER_HANDLER}"`].filter(Boolean).join(' ')
    }
    warn(context, '作用域插槽的事件处理解析失败，请使用简单的方法引用。', node.loc, 'expression')
    return [detailAttr, `${bindAttr}="${WEVU_OWNER_HANDLER}"`].filter(Boolean).join(' ')
  }
  const expValue = normalizeWxmlExpressionWithContext(rawExpValue, context)
  if (inlineExpression) {
    const scopeAttrs = buildInlineScopeAttrs(inlineExpression.scopeBindings, context)
    const indexAttrs = buildInlineIndexAttrs(inlineExpression.indexBindings, context)
    return [
      detailAttr,
      `data-${INLINE_DATASET_KEY}-${eventSuffix}="${inlineExpression.id}"`,
      ...scopeAttrs,
      ...indexAttrs,
      `${bindAttr}="${WEVU_INLINE_HANDLER}"`,
    ].filter(Boolean).join(' ')
  }
  if (isInlineExpression) {
    const escaped = escapeWxmlAttribute(inlineSource)
    return [detailAttr, `data-wv-inline-${eventSuffix}="${escaped}"`, `${bindAttr}="${WEVU_INLINE_HANDLER}"`].filter(Boolean).join(' ')
  }
  return [detailAttr, `${bindAttr}="${expValue}"`].filter(Boolean).join(' ')
}
