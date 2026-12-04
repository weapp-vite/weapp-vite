import type { DirectiveNode, ElementNode } from '@vue/compiler-core'
import type { ForParseResult, LocalSlotFallbackWrapperConfig, TransformContext, TransformNode } from '../types'
import type { ScopedSlotDeclaration } from './tag-slot'
import { NodeTypes } from '@vue/compiler-core'
import {
  WEVU_SLOT_NAMES_ATTR,
  WEVU_SLOT_OWNER_ID_ATTR,
  WEVU_SLOT_OWNER_ID_KEY,
  WEVU_SLOT_OWNER_ID_PROP,
  WEVU_SLOT_SCOPE_ATTR,
} from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import { recordBindingExpression } from '../bindingManifest'
import { resolveConditionalBranch } from '../conditions'
import { warn } from '../diagnostics'
import { omitUnsupportedDynamicDirectiveNames } from '../directives'
import { normalizeJsExpressionWithContext } from '../expression'
import { parseBabelExpression } from '../expression/parse'
import { normalizeRuntimeBindingReference, registerRuntimeBindingAst, registerRuntimeBindingExpression } from '../expression/runtimeBinding'
import { resolveTemplateTagName } from '../htmlTagMapping'
import { renderMustache } from '../mustache'
import { withNativeDeclarationScope } from '../nativeDeclaration'
import { collectElementAttributes, isBuiltinTag } from './attrs'
import { buildScopePropsExpression, findSlotDirective, getBindDirectiveExpression, isScopedSlotsDisabled } from './helpers'
import { transformNormalElement } from './tag-normal'
import {
  buildSlotDeclaration,
  createScopedSlotComponent,
  renderSlotFallback,
  resolveSlotKey,
  resolveSlotNameFromDirective,
  stringifySlotName,
} from './tag-slot'

type SlotContentRenderItem
  = | { type: 'declaration', declaration: ScopedSlotDeclaration }
    | { type: 'default-child', child: any }

function hasLegacySlotAttribute(children: any[]): boolean {
  return children.some((child) => {
    if (child.type !== NodeTypes.ELEMENT) {
      return false
    }
    return (child as ElementNode).props.some(prop => prop.type === NodeTypes.ATTRIBUTE && prop.name === 'slot')
  })
}

function isRenderableSlotChild(child: any): boolean {
  if (child.type === NodeTypes.COMMENT) {
    return false
  }
  if (child.type === NodeTypes.TEXT) {
    return child.content.trim().length > 0
  }
  return true
}

function hasDirectComponentSlotChild(children: any[], context: TransformContext): boolean {
  return children.some((child) => {
    if (child.type !== NodeTypes.ELEMENT) {
      return false
    }
    if (child.tag === 'component') {
      return true
    }
    if (child.tag === 'template') {
      return false
    }
    if (isBuiltinTag(resolveTemplateTagName(child.tag, context))) {
      return false
    }
    return /^[A-Z]/.test(child.tag)
  })
}

function isWevuComponentTag(node: ElementNode, context: TransformContext) {
  return context.wevuComponentTags ? context.wevuComponentTags.has(node.tag) : /^[A-Z]/.test(node.tag)
}

function hasDirectWevuComponentSlotChild(children: any[], context: TransformContext): boolean {
  return children.some((child) => {
    if (child.type !== NodeTypes.ELEMENT) {
      return false
    }
    const element = child as ElementNode
    if (element.tag === 'template' || isBuiltinTag(resolveTemplateTagName(element.tag, context))) {
      return false
    }
    return isWevuComponentTag(element, context)
  })
}

function hasExplicitWevuComponentSlotDescendant(children: any[], context: TransformContext): boolean {
  if (!context.wevuComponentTags?.size) {
    return false
  }
  return children.some((child): boolean => {
    if (child.type !== NodeTypes.ELEMENT) {
      return false
    }
    const element = child as ElementNode
    if (
      element.tag !== 'template'
      && !isBuiltinTag(resolveTemplateTagName(element.tag, context))
      && context.wevuComponentTags!.has(element.tag)
    ) {
      return true
    }
    return hasExplicitWevuComponentSlotDescendant(element.children, context)
  })
}

function hasMiniProgramComponentSlotDescendant(children: any[], context: TransformContext): boolean {
  const componentTags = context.miniProgramComponentTags
  if (!componentTags?.size) {
    return false
  }
  return children.some((child) => {
    if (child.type !== NodeTypes.ELEMENT) {
      return false
    }
    const element = child as ElementNode
    if (componentTags.has(element.tag)) {
      return true
    }
    return hasMiniProgramComponentSlotDescendant(element.children, context)
  })
}

function hasNativeComponentSlotDescendant(children: any[], context: TransformContext): boolean {
  return children.some((child) => {
    if (child.type !== NodeTypes.ELEMENT) {
      return false
    }
    const element = child as ElementNode
    const resolvedTag = resolveTemplateTagName(element.tag, context)
    if (!isBuiltinTag(resolvedTag) && element.tag.includes('-') && !isWevuComponentTag(element, context)) {
      return true
    }
    return hasNativeComponentSlotDescendant(element.children, context)
  })
}

function hasForwardedSlotOutlet(children: any[]): boolean {
  return children.some((child) => {
    if (child.type !== NodeTypes.ELEMENT) {
      return false
    }
    const element = child as ElementNode
    return element.tag === 'slot' || hasForwardedSlotOutlet(element.children)
  })
}

function shouldAugmentPlainSlot(
  decl: ScopedSlotDeclaration,
  context: TransformContext,
  ownerNode: ElementNode,
  hasScopedSlotPropsSibling: boolean,
) {
  if (context.scopedSlotsRequireProps || decl.forTemplate) {
    return false
  }
  if (hasForwardedSlotOutlet(decl.children)) {
    return false
  }
  if (context.rewriteScopedSlot && !isWevuComponentTag(ownerNode, context)) {
    return false
  }
  if (context.rewriteScopedSlot) {
    if (context.scopedSlotsCompiler === 'augmented' && !decl.implicitDefault) {
      return true
    }
    return context.scopedSlotsCompiler === 'augmented'
      ? hasMiniProgramComponentSlotDescendant(decl.children, context)
      || hasExplicitWevuComponentSlotDescendant(decl.children, context)
      : hasExplicitWevuComponentSlotDescendant(decl.children, context)
        || (hasScopedSlotPropsSibling && hasDirectComponentSlotChild(decl.children, context))
  }
  if (context.scopedSlotsCompiler === 'augmented') {
    if (!decl.implicitDefault) {
      return true
    }
    return hasMiniProgramComponentSlotDescendant(decl.children, context)
      || hasExplicitWevuComponentSlotDescendant(decl.children, context)
      || (!isWevuComponentTag(ownerNode, context) && hasNativeComponentSlotDescendant(decl.children, context))
  }
  if (!isWevuComponentTag(ownerNode, context)) {
    return false
  }
  return hasScopedSlotPropsSibling
    || hasDirectWevuComponentSlotChild(decl.children, context)
    || hasExplicitWevuComponentSlotDescendant(decl.children, context)
}

function resolveTemplateSlotCondition(node: ElementNode, context: TransformContext): {
  conditionKind?: 'if' | 'else-if' | 'else'
  condition?: string
  bindingCondition?: string
} {
  const directive = node.props.find(
    (prop): prop is DirectiveNode =>
      prop.type === NodeTypes.DIRECTIVE
      && (prop.name === 'if' || prop.name === 'else-if' || prop.name === 'else')
      && (prop.name === 'else' || prop.exp?.type === NodeTypes.SIMPLE_EXPRESSION),
  )
  if (!directive) {
    return {}
  }
  return resolveConditionalBranch(directive, context)
}

function resolveInlineStaticSlotName(name: string): string | null {
  if (!name.startsWith('\'') || !name.endsWith('\'')) {
    return null
  }
  const normalizedName = name.slice(1, -1)
  return /^[A-Z_$][\w$]*$/i.test(normalizedName) ? normalizedName : null
}

function pushSlotNamesAttr(
  attrs: string[],
  slotNames: Array<{ name: string, condition?: string }>,
  context: TransformContext,
  options?: { forInfo?: ForParseResult, loopNameGroups?: string[] },
) {
  const groups = options?.loopNameGroups
  if (!slotNames.length && !groups?.length) {
    return
  }
  const seen = new Set<string>()
  const entries = new Map<string, { conditions: string[], unconditional: boolean }>()
  for (const item of slotNames) {
    const dedupeKey = `${item.name}:${item.condition ?? ''}`
    if (seen.has(dedupeKey)) {
      continue
    }
    seen.add(dedupeKey)
    const entry = entries.get(item.name) ?? { conditions: [], unconditional: false }
    if (item.condition) {
      if (!entry.unconditional) {
        entry.conditions.push(item.condition)
      }
    }
    else {
      entry.conditions.length = 0
      entry.unconditional = true
    }
    entries.set(item.name, entry)
  }
  const properties: string[] = []
  const inlineProperties: string[] = []
  let canInlineStatic = !options?.forInfo && !groups?.length
  for (const [name, entry] of entries) {
    const value = entry.conditions.length
      ? entry.conditions.map(condition => `(${condition})`).join('||')
      : 'true'
    const inlineName = resolveInlineStaticSlotName(name)
    if (value !== 'true' || !inlineName) {
      canInlineStatic = false
    }
    properties.push(`[${name}]:${value}`)
    inlineProperties.push(`${inlineName}:${value}`)
  }
  if (canInlineStatic) {
    const inlineSlots = `{${inlineProperties.join(',')}}`
    const mustache = context.mustacheInterpolation === 'spaced'
      ? renderMustache(inlineSlots, context)
      : `{{ ${inlineSlots} }}`
    attrs.push(`${WEVU_SLOT_NAMES_ATTR}="${mustache}"`)
    return
  }
  const propertiesExpression = `{${properties.join(',')}}`
  let expression = propertiesExpression
  let slotNamesRef: string | null
  if (groups?.length) {
    // 名称绑定按外层宿主分组；数组和对象循环均只贡献该次迭代实际产生的名称。
    const base = normalizeJsExpressionWithContext(`{__proto__:null,${properties.join(',')}}`, context, { runtimePropAccess: 'helper', unrefMemberAccess: true })
    if (!base) {
      return
    }
    const merge = parseBabelExpression(`(slots,...groups) => {
      for (const group of groups) {
        for (const key in group) {
          if (Object.prototype.hasOwnProperty.call(group,key)) slots[group[key]] = true
        }
      }
      return slots
    }`)!
    const refs = groups.map(ref => normalizeRuntimeBindingReference(ref, context)!)
    expression = `(${[propertiesExpression, ...groups].join(',')})`
    slotNamesRef = registerRuntimeBindingAst(expression, t.callExpression(merge, [base, ...refs]), context)
  }
  else {
    slotNamesRef = registerRuntimeBindingExpression(expression, context, { hint: 'vue-slots 元数据' })
  }
  if (slotNamesRef) {
    recordBindingExpression(context, {
      kind: 'component-prop',
      expression,
      outputPath: slotNamesRef.split('[')[0],
    })
    attrs.push(`${WEVU_SLOT_NAMES_ATTR}="${renderMustache(slotNamesRef, context)}"`)
  }
}

function collectPlainSlotNames(
  owner: ElementNode,
  declarations: ScopedSlotDeclaration[],
  names: Array<{ name: string, condition?: string }>,
  context: TransformContext,
) {
  if (owner.tag !== 'component' && !isWevuComponentTag(owner, context)) {
    return
  }
  let loopNameGroups: string[] | undefined
  for (const decl of declarations) {
    if (decl.forTemplate) {
      loopNameGroups ??= []
    }
    else {
      names.push({ name: stringifySlotName(decl.name), condition: decl.bindingCondition })
    }
  }
  return loopNameGroups
}

function normalizeBooleanAttributeValue(value: string | undefined) {
  if (value === undefined || value === '') {
    return true
  }
  if (value === 'true') {
    return true
  }
  if (value === 'false') {
    return false
  }
  return undefined
}

function isSlotFallbackWrapperName(name: string, baseName: string, slotName: string | undefined) {
  return name === baseName || (
    slotName !== undefined
    && (name === `${baseName}-${slotName}` || name === `${baseName}:${slotName}`)
  )
}

function isSlotFallbackWrapperAttr(name: string, baseName: string, slotName: string | undefined, attrName?: string) {
  if (!attrName) {
    return isSlotFallbackWrapperName(name, baseName, slotName)
  }
  return name === `${baseName}-${attrName}` || (
    slotName !== undefined
    && (name === `${baseName}-${slotName}-${attrName}` || name === `${baseName}:${slotName}:${attrName}`)
  )
}

function resolveLocalSlotFallbackWrapperConfig(node: ElementNode, context: TransformContext, slotName?: string) {
  const wrapper: LocalSlotFallbackWrapperConfig = {}
  let hasConfig = false

  for (const prop of node.props) {
    if (prop.type === NodeTypes.ATTRIBUTE) {
      if (isSlotFallbackWrapperAttr(prop.name, 'slot-wrapper', slotName)) {
        const tag = prop.value?.type === NodeTypes.TEXT ? prop.value.content.trim() : ''
        if (tag) {
          wrapper.tag = tag
          hasConfig = true
        }
        else {
          warn(context, 'slot-wrapper 需要提供非空标签名，已忽略该配置。', prop.loc)
        }
      }
      else if (isSlotFallbackWrapperAttr(prop.name, 'slot-single-root-no-wrapper', slotName)) {
        const value = normalizeBooleanAttributeValue(prop.value?.type === NodeTypes.TEXT ? prop.value.content.trim() : undefined)
        if (value === undefined) {
          warn(context, 'slot-single-root-no-wrapper 仅支持 true / false 静态值，已忽略该配置。', prop.loc)
        }
        else {
          wrapper.singleRootNoWrapper = value
          hasConfig = true
        }
      }
      else if (isSlotFallbackWrapperAttr(prop.name, 'slot-wrapper', slotName, 'class')) {
        const value = prop.value?.type === NodeTypes.TEXT ? prop.value.content.trim() : ''
        if (value) {
          wrapper.staticClass = value
          hasConfig = true
        }
      }
      else if (isSlotFallbackWrapperAttr(prop.name, 'slot-wrapper', slotName, 'style')) {
        const value = prop.value?.type === NodeTypes.TEXT ? prop.value.content.trim() : ''
        if (value) {
          wrapper.staticStyle = value
          hasConfig = true
        }
      }
    }
    else if (prop.type === NodeTypes.DIRECTIVE && prop.name === 'bind' && prop.arg?.type === NodeTypes.SIMPLE_EXPRESSION) {
      if (isSlotFallbackWrapperAttr(prop.arg.content, 'slot-wrapper', slotName, 'class')) {
        const exp = getBindDirectiveExpression(prop)
        if (exp) {
          wrapper.dynamicClassExp = exp
          hasConfig = true
        }
      }
      else if (isSlotFallbackWrapperAttr(prop.arg.content, 'slot-wrapper', slotName, 'style')) {
        const exp = getBindDirectiveExpression(prop)
        if (exp) {
          wrapper.dynamicStyleExp = exp
          hasConfig = true
        }
      }
    }
  }

  return hasConfig ? wrapper : undefined
}

function mergeLocalSlotFallbackWrapperConfig(
  base: LocalSlotFallbackWrapperConfig | undefined,
  override: LocalSlotFallbackWrapperConfig | undefined,
) {
  if (!base) {
    return override
  }
  if (!override) {
    return base
  }
  return {
    ...base,
    ...override,
  }
}

function buildTemplateSlotDeclaration(child: ElementNode, owner: ElementNode, slot: DirectiveNode, context: TransformContext) {
  const name = resolveSlotNameFromDirective(slot)
  const declaration = buildSlotDeclaration(name, slot.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? slot.exp.content : undefined, child.children, context, {
    ...resolveTemplateSlotCondition(child, context),
    location: slot.loc,
    wrapper: mergeLocalSlotFallbackWrapperConfig(
      resolveLocalSlotFallbackWrapperConfig(owner, context, name.type === 'static' ? name.value : undefined),
      resolveLocalSlotFallbackWrapperConfig(child, context),
    ),
  })
  if (child.props.some(prop => prop.type === NodeTypes.DIRECTIVE && prop.name === 'for')) {
    declaration.forTemplate = child
  }
  return declaration
}

function renderPlainSlotContentInSourceOrder(
  renderItems: SlotContentRenderItem[],
  plainSlotDeclarations: ScopedSlotDeclaration[],
  implicitDefaultDeclaration: ScopedSlotDeclaration | undefined,
  options: NonNullable<Parameters<typeof renderSlotFallback>[3]>,
  context: TransformContext,
  transformNode: TransformNode,
) {
  const plainSlots = new Set(plainSlotDeclarations)
  const shouldRenderImplicitDefault = implicitDefaultDeclaration
    ? plainSlots.has(implicitDefaultDeclaration)
    : false

  return renderItems
    .map((item) => {
      if (item.type === 'declaration') {
        return plainSlots.has(item.declaration)
          ? renderSlotFallback(item.declaration, context, transformNode, options)
          : ''
      }
      return shouldRenderImplicitDefault || (!implicitDefaultDeclaration && item.child.type === NodeTypes.COMMENT)
        ? transformNode(item.child, context)
        : ''
    })
    .join('')
}

export function shouldTransformAsComponentWithSlots(
  node: ElementNode,
  context: TransformContext,
  resolvedTag = resolveTemplateTagName(node.tag, context),
) {
  const slotDirective = findSlotDirective(node)
  const templateSlotChildren = node.children.filter(
    child => child.type === NodeTypes.ELEMENT && child.tag === 'template' && findSlotDirective(child as ElementNode),
  )
  const shouldUseAugmentedDefaultSlot = node.children.length > 0 && !context.scopedSlotsRequireProps && !isBuiltinTag(resolvedTag)
  const shouldUseSlotPresenceMetadata = node.children.length > 0 && isWevuComponentTag(node, context)
  return slotDirective || templateSlotChildren.length > 0 || shouldUseAugmentedDefaultSlot || shouldUseSlotPresenceMetadata
}

export function transformComponentWithSlots(
  node: ElementNode,
  context: TransformContext,
  transformNode: TransformNode,
  options?: { extraAttrs?: string[], forInfo?: ForParseResult },
): string {
  if (isScopedSlotsDisabled(context)) {
    // eslint-disable-next-line ts/no-use-before-define
    return transformComponentWithSlotsFallback(node, context, transformNode, options)
  }
  const extraAttrs = options?.extraAttrs ?? []
  const slotDeclarations: ScopedSlotDeclaration[] = []
  const slotDirective = findSlotDirective(node)
  const ownerWrapper = resolveLocalSlotFallbackWrapperConfig(node, context)

  const nonTemplateChildren: any[] = []
  const renderItems: SlotContentRenderItem[] = []
  for (const child of node.children) {
    const compatibleChild = child.type === NodeTypes.ELEMENT
      ? omitUnsupportedDynamicDirectiveNames(child as ElementNode, context)
      : child
    if (compatibleChild.type === NodeTypes.ELEMENT && compatibleChild.tag === 'template') {
      const templateSlot = findSlotDirective(compatibleChild as ElementNode)
      if (templateSlot) {
        const declaration = buildTemplateSlotDeclaration(compatibleChild, node, templateSlot, context)
        slotDeclarations.push(declaration)
        renderItems.push({ type: 'declaration', declaration })
        continue
      }
    }
    nonTemplateChildren.push(compatibleChild)
    if (isRenderableSlotChild(compatibleChild) || (context.preserveComments && compatibleChild.type === NodeTypes.COMMENT)) {
      renderItems.push({ type: 'default-child', child: compatibleChild })
    }
  }

  const defaultSlotChildren = nonTemplateChildren.filter(isRenderableSlotChild)
  const defaultSlotContent = context.preserveComments ? nonTemplateChildren : defaultSlotChildren
  let implicitDefaultDeclaration: ScopedSlotDeclaration | undefined

  if (slotDirective) {
    if (slotDeclarations.length) {
      warn(context, '组件上的 v-slot 与 <template v-slot> 不能同时使用；仅使用组件上的 v-slot。', slotDirective.loc)
    }
    slotDeclarations.length = 0
    slotDeclarations.push(
      buildSlotDeclaration(
        resolveSlotNameFromDirective(slotDirective),
        slotDirective.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? slotDirective.exp.content : undefined,
        node.children,
        context,
        { wrapper: ownerWrapper, location: slotDirective.loc },
      ),
    )
  }
  else if (slotDeclarations.length && defaultSlotChildren.length) {
    const hasDefault = slotDeclarations.some(decl => decl.name.type === 'default' || (decl.name.type === 'static' && decl.name.value === 'default'))
    if (hasDefault) {
      warn(context, '存在显式的 v-slot:default，默认插槽内容将被忽略。', node.loc)
    }
    else {
      implicitDefaultDeclaration = buildSlotDeclaration({ type: 'default' }, undefined, defaultSlotContent, context, { implicitDefault: true })
      slotDeclarations.push(implicitDefaultDeclaration)
    }
  }
  else if (!slotDeclarations.length && defaultSlotChildren.length && !context.scopedSlotsRequireProps && !hasLegacySlotAttribute(defaultSlotChildren)) {
    implicitDefaultDeclaration = buildSlotDeclaration({ type: 'default' }, undefined, defaultSlotContent, context, { implicitDefault: true })
    slotDeclarations.push(implicitDefaultDeclaration)
  }

  if (!slotDeclarations.length) {
    const { attrs, vTextExp, declaration } = collectElementAttributes(node, context, {
      skipSlotDirective: true,
      forInfo: options?.forInfo,
      isComponent: true,
    })
    let children = withNativeDeclarationScope(context, declaration, () => node.children
      .map(child => transformNode(child, context))
      .join(''))
    if (vTextExp !== undefined) {
      children = renderMustache(vTextExp, context)
    }
    if (children && defaultSlotChildren.length && !hasLegacySlotAttribute(defaultSlotChildren) && isWevuComponentTag(node, context)) {
      pushSlotNamesAttr(attrs, [{ name: '\'default\'' }], context, { forInfo: options?.forInfo })
    }
    const mergedAttrs = [...extraAttrs, ...attrs]
    const attrString = mergedAttrs.length ? ` ${mergedAttrs.join(' ')}` : ''
    const tag = resolveTemplateTagName(node.tag, context)
    return children
      ? `<${tag}${attrString}>${children}</${tag}>`
      : `<${tag}${attrString} />`
  }

  const scopedSlotDeclarations: ScopedSlotDeclaration[] = []
  const plainSlotDeclarations: ScopedSlotDeclaration[] = []
  const hasScopedSlotProps = slotDeclarations.some(decl => Object.keys(decl.props).length > 0)
  for (const decl of slotDeclarations) {
    const hasSlotProps = Object.keys(decl.props).length > 0
    if (hasSlotProps || shouldAugmentPlainSlot(decl, context, node, hasScopedSlotProps)) {
      scopedSlotDeclarations.push(decl)
    }
    else {
      plainSlotDeclarations.push(decl)
    }
  }

  const slotNames: Array<{ name: string, condition?: string }> = []
  const slotGenericAttrs: string[] = []
  const ownerComponentName = context.componentNameMap?.[node.tag]
  for (const decl of scopedSlotDeclarations) {
    const slotKey = resolveSlotKey(context, decl.name)
    const { componentName } = createScopedSlotComponent(context, slotKey, decl.props, decl.children, transformNode, {
      hostComponentName: resolveTemplateTagName(node.tag, context),
      bindingCondition: decl.bindingCondition,
    })
    slotNames.push({ name: stringifySlotName(decl.name), condition: decl.bindingCondition })
    slotGenericAttrs.push(`generic:scoped-slots-${slotKey}="${componentName}"`)
  }
  const loopNameGroups = collectPlainSlotNames(node, plainSlotDeclarations, slotNames, context)

  const { attrs, declaration } = collectElementAttributes(node, context, {
    skipSlotDirective: true,
    forInfo: options?.forInfo,
    isComponent: true,
  })
  const mergedAttrs = [...extraAttrs, ...attrs, ...slotGenericAttrs]
  if (!loopNameGroups) {
    pushSlotNamesAttr(mergedAttrs, slotNames, context, { forInfo: options?.forInfo })
  }
  if (scopedSlotDeclarations.length) {
    const scopePropsExp = buildScopePropsExpression(context)
    if (scopePropsExp) {
      mergedAttrs.push(`${WEVU_SLOT_SCOPE_ATTR}="${renderMustache(scopePropsExp, context)}"`)
      recordBindingExpression(context, {
        kind: 'component-prop',
        expression: scopePropsExp,
      })
    }
    const ownerIdExp = context.rewriteScopedSlot
      ? `${WEVU_SLOT_OWNER_ID_PROP} || ${WEVU_SLOT_OWNER_ID_KEY} || ''`
      : `${WEVU_SLOT_OWNER_ID_KEY} || ''`
    mergedAttrs.push(`${WEVU_SLOT_OWNER_ID_ATTR}="${renderMustache(ownerIdExp, context)}"`)
    recordBindingExpression(context, {
      kind: 'component-prop',
      expression: ownerIdExp,
    })
  }

  const tag = resolveTemplateTagName(node.tag, context)
  const plainSlotContent = withNativeDeclarationScope(context, declaration, () => slotDirective
    ? plainSlotDeclarations
        .map(decl => renderSlotFallback(decl, context, transformNode, {
          component: node.tag,
          componentName: ownerComponentName,
          wrapper: ownerWrapper,
        }))
        .join('')
    : renderPlainSlotContentInSourceOrder(
        renderItems,
        plainSlotDeclarations,
        implicitDefaultDeclaration,
        { component: node.tag, componentName: ownerComponentName, wrapper: ownerWrapper, loopNameGroups },
        context,
        transformNode,
      ))
  if (loopNameGroups) {
    pushSlotNamesAttr(mergedAttrs, slotNames, context, { forInfo: options?.forInfo, loopNameGroups })
  }
  const attrString = mergedAttrs.length ? ` ${mergedAttrs.join(' ')}` : ''
  return plainSlotContent
    ? `<${tag}${attrString}>${plainSlotContent}</${tag}>`
    : `<${tag}${attrString} />`
}

export function transformComponentWithSlotsFallback(
  node: ElementNode,
  context: TransformContext,
  transformNode: TransformNode,
  options?: { extraAttrs?: string[], forInfo?: ForParseResult },
): string {
  const extraAttrs = options?.extraAttrs ?? []
  const slotDeclarations: ScopedSlotDeclaration[] = []
  const slotDirective = findSlotDirective(node)
  const ownerWrapper = resolveLocalSlotFallbackWrapperConfig(node, context)
  const nonTemplateChildren: any[] = []
  const renderItems: SlotContentRenderItem[] = []

  for (const child of node.children) {
    const compatibleChild = child.type === NodeTypes.ELEMENT
      ? omitUnsupportedDynamicDirectiveNames(child as ElementNode, context)
      : child
    if (compatibleChild.type === NodeTypes.ELEMENT && compatibleChild.tag === 'template') {
      const templateSlot = findSlotDirective(compatibleChild as ElementNode)
      if (templateSlot) {
        const declaration = buildTemplateSlotDeclaration(compatibleChild, node, templateSlot, context)
        slotDeclarations.push(declaration)
        renderItems.push({ type: 'declaration', declaration })
        continue
      }
    }
    nonTemplateChildren.push(compatibleChild)
    if (isRenderableSlotChild(compatibleChild) || (context.preserveComments && compatibleChild.type === NodeTypes.COMMENT)) {
      renderItems.push({ type: 'default-child', child: compatibleChild })
    }
  }

  const defaultSlotChildren = nonTemplateChildren.filter(isRenderableSlotChild)
  const defaultSlotContent = context.preserveComments ? nonTemplateChildren : defaultSlotChildren
  let implicitDefaultDeclaration: ScopedSlotDeclaration | undefined

  if (slotDirective) {
    if (slotDeclarations.length) {
      warn(context, '组件上的 v-slot 与 <template v-slot> 不能同时使用；仅使用组件上的 v-slot。', slotDirective.loc)
    }
    slotDeclarations.length = 0
    slotDeclarations.push(
      buildSlotDeclaration(
        resolveSlotNameFromDirective(slotDirective),
        slotDirective.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? slotDirective.exp.content : undefined,
        node.children,
        context,
        { wrapper: ownerWrapper, location: slotDirective.loc },
      ),
    )
  }
  else if (slotDeclarations.length && defaultSlotChildren.length) {
    const hasDefault = slotDeclarations.some(decl => decl.name.type === 'default' || (decl.name.type === 'static' && decl.name.value === 'default'))
    if (hasDefault) {
      warn(context, '存在显式的 v-slot:default，默认插槽内容将被忽略。', node.loc)
    }
    else {
      implicitDefaultDeclaration = buildSlotDeclaration({ type: 'default' }, undefined, defaultSlotContent, context)
      slotDeclarations.push(implicitDefaultDeclaration)
    }
  }

  if (!slotDeclarations.length) {
    const { attrs, vTextExp, declaration } = collectElementAttributes(node, context, {
      skipSlotDirective: true,
      forInfo: options?.forInfo,
      isComponent: true,
    })
    let children = withNativeDeclarationScope(context, declaration, () => node.children
      .map(child => transformNode(child, context))
      .join(''))
    if (vTextExp !== undefined) {
      children = renderMustache(vTextExp, context)
    }
    if (children && defaultSlotChildren.length && !hasLegacySlotAttribute(defaultSlotChildren) && isWevuComponentTag(node, context)) {
      pushSlotNamesAttr(attrs, [{ name: '\'default\'' }], context, { forInfo: options?.forInfo })
    }
    const mergedAttrs = [...extraAttrs, ...attrs]
    const attrString = mergedAttrs.length ? ` ${mergedAttrs.join(' ')}` : ''
    const tag = resolveTemplateTagName(node.tag, context)
    return children
      ? `<${tag}${attrString}>${children}</${tag}>`
      : `<${tag}${attrString} />`
  }

  if (slotDeclarations.some(decl => Object.keys(decl.props).length)) {
    warn(context, '已禁用作用域插槽参数，插槽绑定将被忽略。', node.loc)
  }

  const { attrs, declaration } = collectElementAttributes(node, context, {
    skipSlotDirective: true,
    forInfo: options?.forInfo,
    isComponent: true,
  })
  const slotNames: Array<{ name: string, condition?: string }> = []
  const loopNameGroups = collectPlainSlotNames(node, slotDeclarations, slotNames, context)
  const renderedSlots = withNativeDeclarationScope(context, declaration, () => slotDirective
    ? slotDeclarations
        .map(decl => renderSlotFallback(decl, context, transformNode, {
          component: node.tag,
          componentName: context.componentNameMap?.[node.tag],
          wrapper: ownerWrapper,
        }))
        .join('')
    : renderPlainSlotContentInSourceOrder(
        renderItems,
        slotDeclarations,
        implicitDefaultDeclaration,
        { component: node.tag, componentName: context.componentNameMap?.[node.tag], wrapper: ownerWrapper, loopNameGroups },
        context,
        transformNode,
      ))

  const mergedAttrs = [...extraAttrs, ...attrs]
  pushSlotNamesAttr(mergedAttrs, slotNames, context, { forInfo: options?.forInfo, loopNameGroups })
  const attrString = mergedAttrs.length ? ` ${mergedAttrs.join(' ')}` : ''
  const tag = resolveTemplateTagName(node.tag, context)
  return renderedSlots
    ? `<${tag}${attrString}>${renderedSlots}</${tag}>`
    : `<${tag}${attrString} />`
}

export function transformComponentElement(node: ElementNode, context: TransformContext, transformNode: TransformNode): string {
  // :is 或 v-bind:is
  let isDirective: DirectiveNode | undefined
  for (const prop of node.props) {
    if (prop.type === NodeTypes.DIRECTIVE) {
      if ((prop.name === 'bind' && prop.arg?.type === NodeTypes.SIMPLE_EXPRESSION && prop.arg.content === 'is')) {
        isDirective = prop
        break
      }
    }
  }

  if (!isDirective) {
    warn(context, '<component> 未提供 :is 绑定，将按普通元素处理。', node.loc)
    return transformNormalElement(node, context, transformNode)
  }

  const componentVar = getBindDirectiveExpression(isDirective)
  if (!componentVar) {
    warn(context, '<component> 未提供 :is 绑定，将按普通元素处理。', isDirective.loc)
    return transformNormalElement(node, context, transformNode)
  }
  recordBindingExpression(context, {
    kind: 'component-prop',
    expression: componentVar,
    sourceLocation: isDirective.exp?.loc,
  })

  const otherProps = node.props.filter(prop => prop !== isDirective)

  const slotDirective = findSlotDirective(node)
  const templateSlotChildren = node.children.filter(
    child => child.type === NodeTypes.ELEMENT && child.tag === 'template' && findSlotDirective(child as ElementNode),
  )
  const shouldUseAugmentedDefaultSlot = node.children.length > 0 && !context.scopedSlotsRequireProps
  if (slotDirective || templateSlotChildren.length > 0 || shouldUseAugmentedDefaultSlot) {
    const slotNode = { ...node, props: otherProps } as ElementNode
    return transformComponentWithSlots(slotNode, context, transformNode, { extraAttrs: [`data-is="${renderMustache(componentVar, context)}"`] })
  }

  const componentNode = { ...node, props: otherProps } as ElementNode
  const { attrs, vTextExp } = collectElementAttributes(componentNode, context, {
    isComponent: true,
    resolvedTag: 'component',
  })
  let children = node.children
    .map(child => transformNode(child, context))
    .join('')
  if (vTextExp !== undefined) {
    children = renderMustache(vTextExp, context)
  }

  const attrString = attrs.length ? ` ${attrs.join(' ')}` : ''

  warn(context, '动态组件使用 data-is 属性，可能需要小程序运行时支持。', node.loc)

  return `<component data-is="${renderMustache(componentVar, context)}"${attrString}>${children}</component>`
}
