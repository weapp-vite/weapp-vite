import type { DirectiveNode, ElementNode } from '@vue/compiler-core'
import type { ForParseResult, TransformContext, TransformNode } from '../types'
import { NodeTypes } from '@vue/compiler-core'
import * as t from '@weapp-vite/ast/babelTypes'
import { normalizeNumericForSource } from '../../../numericFor'
import { recordBindingExpression } from '../bindingManifest'
import { resolveConditionalBranch, sharesSlotLoopScope, withBindingCondition } from '../conditions'
import { warn } from '../diagnostics'
import { transformBindDirective } from '../directives/bind'
import { createForKeyProjection, resolveNativeForKeyValue } from '../directives/forKey'
import { normalizeJsExpressionWithContext, normalizeWxmlExpressionWithContext } from '../expression'
import { normalizeRuntimeBindingReference, registerRuntimeBindingAst, shouldFallbackToRuntimeBinding } from '../expression/runtimeBinding'
import { setWxmlForCoordinates } from '../expression/scopedSlot'
import { resolveTemplateTagName } from '../htmlTagMapping'
import { renderMustache } from '../mustache'
import { normalizeNativeForAliases, usesNativeDeclarationContext, withNativeDeclarationScope } from '../nativeDeclaration'
import { collectElementAttributes } from './attrs'
import { registerForPatternProjection } from './forPatternProjection'
import { findSlotDirective, FOR_ITEM_ALIAS_PLACEHOLDER, getBindDirectiveExpression, parseForExpression, withForScope, withScope } from './helpers'
import { shouldTransformAsComponentWithSlots, transformComponentWithSlots } from './tag-component'
import { transformNormalElement } from './tag-normal'
import { transformSlotElement } from './tag-slot'

const REGEX_SPECIAL_CHARS_RE = /[.*+?^${}()|[\]\\]/g

function hasNestedLoop(node: ElementNode): boolean {
  return node.children.some(child => child.type === NodeTypes.ELEMENT
    && (child.props.some(prop => prop.type === NodeTypes.DIRECTIVE && prop.name === 'for') || hasNestedLoop(child)))
}

/** 已有的 key 和解构投影会处理数字，不重复分配中间列表。 */
function needsRangeBinding(
  source: t.Expression,
  info: ForParseResult,
  key: string,
  nativeKey: string | null,
  context: TransformContext,
) {
  if (info.itemPatternRequiresProjection || (key && !nativeKey)) {
    return false
  }
  if (t.isArrayExpression(source) || t.isObjectExpression(source) || t.isStringLiteral(source)) {
    return false
  }
  // 字段 key、简单解构和对象三元别名使用原生结构化数据路径。
  const fieldKey = nativeKey && nativeKey !== context.platform.keyThisValue && nativeKey !== info.index
  return t.isNumericLiteral(source) || t.isUnaryExpression(source) || !(fieldKey || info.itemAliases || info.key)
}

export function transformIfElement(node: ElementNode, context: TransformContext, transformNode: TransformNode): string {
  const renderTemplateMustache = (exp: string) => renderMustache(exp, context)
  const ifDirective = node.props.find(
    (prop): prop is DirectiveNode =>
      prop.type === NodeTypes.DIRECTIVE
      && (prop.name === 'if' || prop.name === 'else-if' || prop.name === 'else'),
  )

  if (!ifDirective) {
    /* istanbul ignore next */
    return transformNormalElement(node, context, transformNode)
  }

  const { conditionKind, condition, bindingCondition } = resolveConditionalBranch(ifDirective, context)
  const content = withBindingCondition(context, bindingCondition, () => {
    const elementWithoutIf = { ...node, props: node.props.filter(prop => prop !== ifDirective) }
    if (elementWithoutIf.props.some(prop => prop.type === NodeTypes.DIRECTIVE && prop.name === 'for')) {
      // eslint-disable-next-line ts/no-use-before-define
      return transformForElement(elementWithoutIf, context, transformNode)
    }
    if (elementWithoutIf.tag === 'template') {
      return elementWithoutIf.children.map(child => transformNode(child, context)).join('')
    }
    const slotDirective = findSlotDirective(elementWithoutIf)
    const hasSlotChildren = elementWithoutIf.children.some(
      child => child.type === NodeTypes.ELEMENT && child.tag === 'template' && findSlotDirective(child),
    )
    return elementWithoutIf.tag === 'slot'
      ? transformSlotElement(elementWithoutIf, context, transformNode)
      : slotDirective || hasSlotChildren
        ? transformComponentWithSlots(elementWithoutIf, context, transformNode)
        : transformNormalElement(elementWithoutIf, context, transformNode)
  })
  if (conditionKind === 'if' && condition) {
    return context.platform.wrapIf(condition, content, renderTemplateMustache)
  }
  if (conditionKind === 'else-if' && condition) {
    return context.platform.wrapElseIf(condition, content, renderTemplateMustache)
  }
  return conditionKind === 'else' ? context.platform.wrapElse(content) : content
}

export function transformForElement(
  node: ElementNode,
  context: TransformContext,
  transformNode: TransformNode,
  renderProjection?: (loopAttrs: string[]) => string,
): string {
  const renderTemplateMustache = (exp: string) => renderMustache(exp, context)
  const forDirective = node.props.find(
    (prop): prop is DirectiveNode =>
      prop.type === NodeTypes.DIRECTIVE && prop.name === 'for',
  ) as DirectiveNode | undefined

  if (!forDirective) {
    return transformNormalElement(node, context, transformNode)
  }
  if (!forDirective.exp) {
    warn(context, 'v-for 表达式缺少循环项别名与列表。', forDirective.loc, 'template', 'WV2001')
    return ''
  }

  const expValue = forDirective.exp.type === NodeTypes.SIMPLE_EXPRESSION ? forDirective.exp.content : ''
  const forInfo = parseForExpression(expValue)
  const parseError = forInfo.error ?? forInfo.itemPatternError
  if (parseError) {
    warn(context, parseError, forDirective.exp.loc, 'template', 'WV2001')
    return ''
  }
  if (forInfo.item === FOR_ITEM_ALIAS_PLACEHOLDER) {
    const generatedItem = `__wv_item_${context.forIndexSeed++}`
    forInfo.item = generatedItem
    if (forInfo.itemAliases) {
      const escaped = FOR_ITEM_ALIAS_PLACEHOLDER.replace(REGEX_SPECIAL_CHARS_RE, '\\$&')
      const placeholderRE = new RegExp(`\\b${escaped}\\b`, 'g')
      forInfo.itemAliases = Object.fromEntries(
        Object.entries(forInfo.itemAliases).map(([alias, expression]) => {
          return [alias, expression.replace(placeholderRE, generatedItem)]
        }),
      )
    }
  }
  const keyDirective = node.props.find((prop): prop is DirectiveNode => {
    return prop.type === NodeTypes.DIRECTIVE
      && prop.name === 'bind'
      && prop.arg?.type === NodeTypes.SIMPLE_EXPRESSION
      && prop.arg.content === 'key'
  })
  const rawKeyExp = keyDirective ? getBindDirectiveExpression(keyDirective).trim() : ''
  const nativeKeyValue = rawKeyExp ? resolveNativeForKeyValue(rawKeyExp, forInfo, context.platform.keyThisValue) : null
  const sharesSlotScope = sharesSlotLoopScope(node)
  if (!forInfo.index && (sharesSlotScope || context.classStyleRuntime === 'js' || usesNativeDeclarationContext(context) || (rawKeyExp && !nativeKeyValue) || hasNestedLoop(node))) {
    forInfo.index = `__wv_index_${context.forIndexSeed++}`
  }
  const rawListExp = forInfo.listExp?.trim() ?? ''
  const runtime = context.rewriteScopedSlot || shouldFallbackToRuntimeBinding(rawListExp, context.templateSafeCallNames, context)
  let listExpAst = normalizeJsExpressionWithContext(rawListExp, context, {
    hint: 'v-for 列表',
    runtimePropAccess: runtime ? 'helper' : 'default',
    unrefMemberAccess: true,
  })
  if (!listExpAst) {
    warn(context, 'v-for 列表表达式无法解析。', forDirective.exp.loc, 'template', 'WV2001')
    return ''
  }
  const scopedSlotSourceAst = context.rewriteScopedSlot ? listExpAst : undefined
  let listExp = normalizeWxmlExpressionWithContext(rawListExp, context)
  let rangeBinding: string | undefined
  if (runtime || needsRangeBinding(listExpAst, forInfo, rawKeyExp, nativeKeyValue, context)) {
    const rangeOnly = !runtime && !t.isNumericLiteral(listExpAst) && !t.isUnaryExpression(listExpAst)
    const binding = registerRuntimeBindingAst(rawListExp, normalizeNumericForSource(listExpAst, { rangeOnly }), context)
    const reference = normalizeRuntimeBindingReference(binding, context)
    if (!reference) {
      warn(context, 'v-for 列表绑定无法解析。', forDirective.exp.loc, 'template', 'WV2001')
      return ''
    }
    if (rangeOnly) {
      // 非数字仍直接使用原始数据，避免把整个数组或对象再次发送到视图层。
      rangeBinding = binding
      listExp = `${binding} || (${listExp})`
      listExpAst = t.logicalExpression('||', reference, listExpAst)
    }
    else {
      listExp = binding
      listExpAst = reference
    }
  }
  // 投影计算遍历原始项，不能沿用模板中祖先项的投影包装访问。
  const rawListExpAst = !runtime && context.forStack.some(info => info.itemAccess)
    ? normalizeJsExpressionWithContext(rawListExp, {
        ...context,
        forStack: context.forStack.map(info => ({ ...info, itemAccess: undefined })),
      }, { hint: 'v-for 原始列表' })
    : listExpAst
  if (forInfo.itemPatternRequiresProjection) {
    const projected = registerForPatternProjection(forInfo, listExp, listExpAst, context)
    if (!projected) {
      warn(context, 'v-for 别名模式无法生成等价的逻辑层投影。', forDirective.exp.loc, 'template', 'WV2001')
      return ''
    }
    listExp = projected.listExp
    listExpAst = projected.listExpAst
  }
  const sourceKey = forInfo.key
  const sourceOrdinal = forInfo.index
  normalizeNativeForAliases(forInfo, context, sharesSlotScope)
  const scopedForInfo: ForParseResult = {
    ...forInfo,
    rangeBinding,
    listExp,
    rawListExp,
    listExpAst,
    scopedSlotSourceAst,
    rawListExpAst: rawListExpAst ?? undefined,
  }
  const scopeNames = [
    forInfo.item,
    forInfo.index,
    forInfo.key,
    ...Object.keys(forInfo.itemAliases ?? {}),
  ].filter(Boolean) as string[]

  return withForScope(context, scopedForInfo, () => withScope(context, scopeNames, () => {
    const otherProps = node.props.filter(prop => prop !== forDirective)
    const elementWithoutFor: ElementNode = { ...node, props: otherProps }
    const emitResolvedKey = sharesSlotScope || usesNativeDeclarationContext(context)
    const keyProjection = keyDirective
      ? createForKeyProjection(keyDirective, scopedForInfo, context, nativeKeyValue)
      : null
    const projectedOutputPath = keyProjection?.listExp ?? (
      !rangeBinding && listExp.startsWith('__wv_bind_') ? listExp : undefined
    )
    recordBindingExpression(context, {
      kind: 'for',
      expression: rawKeyExp ? `(${rawListExp}, ${rawKeyExp})` : rawListExp ?? '',
      outputPath: projectedOutputPath?.split('[')[0],
      sourceLocation: forDirective.exp?.loc,
    })
    if (rangeBinding) {
      recordBindingExpression(context, {
        kind: 'for',
        expression: rawListExp,
        outputPath: rangeBinding.split('[')[0],
        sourceLocation: forDirective.exp?.loc,
      })
    }
    if (keyProjection) {
      scopedForInfo.itemAccess = keyProjection.itemAccess
      const projectionContext: TransformContext = {
        ...context,
        forStack: context.forStack.slice(0, -1),
        scopeStack: context.scopeStack.slice(0, -1),
      }
      const projectedListExpAst = normalizeRuntimeBindingReference(keyProjection.listExp, projectionContext)
      scopedForInfo.projectedListExp = keyProjection.listExp
      scopedForInfo.projectedListExpAst = projectedListExpAst ?? scopedForInfo.projectedListExpAst
      const currentForInfo = context.forStack[context.forStack.length - 1]
      if (currentForInfo) {
        currentForInfo.itemAccess = keyProjection.itemAccess
        currentForInfo.projectedListExp = scopedForInfo.projectedListExp
        currentForInfo.projectedListExpAst = scopedForInfo.projectedListExpAst
      }
    }
    const effectiveKey = keyProjection?.keyField ?? (rawKeyExp ? nativeKeyValue ?? context.platform.keyThisValue : undefined)
    scopedForInfo.effectiveNativeKey = effectiveKey === undefined
      ? { kind: 'position' }
      : effectiveKey === context.platform.keyThisValue
        ? { kind: 'self' }
        : { kind: 'field', field: effectiveKey }
    const currentForInfo = context.forStack[context.forStack.length - 1]
    if (currentForInfo) {
      currentForInfo.effectiveNativeKey = scopedForInfo.effectiveNativeKey
      if (sharesSlotScope && sourceKey && sourceOrdinal && forInfo.index) {
        // WXML 只有一个原生下标：对象循环中它是 key，Vue 的第三个参数则是数字序号。
        const ordinal = registerRuntimeBindingAst(sourceOrdinal, t.identifier(forInfo.index), context)
        setWxmlForCoordinates(currentForInfo, sourceKey, sourceOrdinal, ordinal)
        recordBindingExpression(context, { kind: 'for', expression: sourceOrdinal, outputPath: ordinal.split('[')[0] })
      }
    }
    const renderElement: ElementNode = keyProjection || (emitResolvedKey && keyDirective)
      ? {
          ...elementWithoutFor,
          props: otherProps.filter(prop => prop !== keyDirective),
        }
      : elementWithoutFor
    const templateListExp = keyProjection?.listExp ?? listExp
    const extraAttrs: string[] = templateListExp
      ? context.platform.forAttrs(templateListExp, renderTemplateMustache, forInfo.item, forInfo.index)
      : []
    if (keyProjection) {
      extraAttrs.push(keyProjection.keyAttr)
    }
    else if (emitResolvedKey && rawKeyExp && effectiveKey) {
      extraAttrs.push(context.platform.keyAttr(effectiveKey))
      if (!nativeKeyValue && keyDirective) {
        warn(context, `v-for :key "${rawKeyExp}" 无法生成运行时 key 投影，已降级为 ${context.platform.keyAttr(effectiveKey)}。`
        + '建议使用稳定的基础类型 key。', keyDirective.loc)
      }
    }

    if (renderProjection || renderElement.tag === 'slot') {
      const slotKeyDirective = keyProjection || emitResolvedKey ? undefined : keyDirective
      const keyAttr = slotKeyDirective
        ? transformBindDirective(slotKeyDirective, context, scopedForInfo)
        : null
      if (keyAttr) {
        extraAttrs.push(keyAttr)
      }
      if (renderProjection) {
        return renderProjection(extraAttrs)
      }
      const slotElementWithoutForKey: ElementNode = {
        ...renderElement,
        props: renderElement.props.filter(prop => prop !== slotKeyDirective),
      }
      const content = transformSlotElement(slotElementWithoutForKey, context, transformNode)
      const attrString = extraAttrs.length ? ` ${extraAttrs.join(' ')}` : ''
      return attrString ? `<block${attrString}>${content}</block>` : content
    }

    const resolvedTag = resolveTemplateTagName(renderElement.tag, context)
    if (shouldTransformAsComponentWithSlots(renderElement, context, resolvedTag)) {
      return transformComponentWithSlots(renderElement, context, transformNode, {
        extraAttrs,
        forInfo: scopedForInfo,
      })
    }

    const { attrs, vTextExp, declaration } = collectElementAttributes(renderElement, context, {
      forInfo: scopedForInfo,
      extraAttrs,
      resolvedTag,
    })

    let children = ''
    if (renderElement.children.length > 0) {
      children = withNativeDeclarationScope(context, declaration, () => renderElement.children
        .map(child => transformNode(child, context))
        .join(''))
    }
    if (vTextExp !== undefined) {
      children = renderMustache(vTextExp, context)
    }

    const tag = resolvedTag
    const attrString = attrs.length ? ` ${attrs.join(' ')}` : ''

    return children
      ? `<${tag}${attrString}>${children}</${tag}>`
      : `<${tag}${attrString} />`
  }))
}
