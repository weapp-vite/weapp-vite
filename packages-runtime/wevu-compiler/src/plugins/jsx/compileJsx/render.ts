/* eslint-disable ts/no-use-before-define -- JSX 渲染器存在递归与互相调用的编译 helper，按阅读顺序组织更稳定。 */
import type {
  Expression,
  JSXElement,
  JSXExpressionContainer,
  JSXFragment,
  JSXSpreadChild,
  JSXText,
} from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext, JsxDynamicIslandReason } from './types'
import {
  WEVU_JSX_ISLAND_DATA_KEY,
  WEVU_JSX_ISLAND_TEMPLATE_NAME,
} from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import { isBuiltinComponent } from '../../../auto-import-components/builtin'
import { generate, traverse } from '../../../utils/babel'
import { hyphenate } from '../../../utils/text'
import {
  escapeText,
  normalizeInterpolationExpression,
  normalizeJsxText,
  popScope,
  pushScope,
  renderMustache,
  toJsxTagName,
  unwrapTsExpression,
} from './ast'
import { compileJsxAttributes, extractJsxKeyExpression, isStaticClassStyleExpression, readJsxAttributeExpression } from './attributes'
import { recordJsxBinding } from './bindingManifest'
import { addJsxDiagnostic } from './diagnostics'
import { collectJsxDirectives, recordDynamicJsxDirective } from './directives'
import { hostTag, isLocalComponent, needsIslandEvents, renderIslandTemplates } from './islandTemplate'
import { importedReference } from './moduleResolver'
import { compileJsxTeleport } from './teleport'

type JSXChild = JSXText | JSXExpressionContainer | JSXSpreadChild | JSXElement | JSXFragment

function registerDynamicIsland(exp: Expression, context: JsxCompileContext, reason: JsxDynamicIslandReason) {
  if (context.dynamicIslandMode === 'static') {
    context.warnings.push(`[JSX 编译] static 模式不允许 dynamic island（${reason}）。`)
    return ''
  }
  const id = `i${context.dynamicIslandSeed ?? 0}`
  context.dynamicIslandSeed = (context.dynamicIslandSeed ?? 0) + 1
  context.bindingManifest.features.jsxIslands = true
  recordJsxBinding(context, exp, 'text', WEVU_JSX_ISLAND_DATA_KEY)
  // 岛表达式在脚本而非 WXML 中执行。保留 this、可选链和作用域，不做模板表达式改写。
  const captures = new Set<string>()
  let hosts: Map<string, { alias: t.Identifier, elements: JSXElement[] }> | undefined
  const root = t.cloneNode(exp, true)
  const file = t.file(t.program([t.expressionStatement(root)]))
  traverse(file, {
    JSXElement(path) {
      const tag = path.node.openingElement.name
      if (!t.isJSXIdentifier(tag)) {
        return
      }
      const name = tag.name
      const imported = context.importedBindings?.get(name)
      if (!imported || (!context.hostComponents?.has(name) && !/\.vue(?:\?|$)/.test(imported.source))
        || path.scope.hasBinding(name) || isLocalComponent(name, context)) {
        return
      }
      // 按源码顺序登记；等引用收集结束后才替换标签，避免别名进入闭包元数据。
      hosts ??= new Map()
      let host = hosts.get(name)
      if (!host) {
        host = { alias: path.scope.getProgramParent().generateUidIdentifier(`Host${name}`), elements: [] }
        hosts.set(name, host)
      }
      host.elements.push(path.node)
    },
    JSXAttribute(path) {
      const name = path.node.name
      const directive = t.isJSXIdentifier(name) ? name.name : name.namespace.name
      if (directive.startsWith('v-') && !/^v-(?:if|else-if|else|for|show|text|model|models|slots|on|bind)(?:_|$)/.test(directive)) {
        addJsxDiagnostic(context, name, 'WV1003', `小程序动态节点不支持 JSX 自定义指令 ${directive}，请改用组件属性或事件。`)
        path.remove()
      }
    },
    ReferencedIdentifier(path) {
      if (path.scope.hasBinding(path.node.name)) {
        return
      }
      if (context.importedBindings?.has(path.node.name)) {
        return
      }
      captures.add(path.node.name)
    },
    ThisExpression() {
      captures.add('this')
    },
  })
  let script = root
  if (hosts) {
    const params: t.Identifier[] = []
    const args: t.StringLiteral[] = []
    for (const [name, { alias, elements }] of hosts) {
      params.push(alias)
      args.push(t.stringLiteral(hyphenate(name)))
      for (const element of elements) {
        element.openingElement.name = t.jsxIdentifier(alias.name)
        if (element.closingElement) {
          element.closingElement.name = t.jsxIdentifier(alias.name)
        }
      }
    }
    script = t.callExpression(t.arrowFunctionExpression(params, root), args)
  }
  const expression = generate(script, { compact: true, comments: false }).code
  const metadata = { id, expression, reason, captures: [...captures] }
  context.dynamicIslands?.push(metadata)
  ;(context.islandPlans ??= []).push({ root: exp, script, metadata })
  return `<template is="${WEVU_JSX_ISLAND_TEMPLATE_NAME}" data-wv-jsx-island="${id}" data="{{...${WEVU_JSX_ISLAND_DATA_KEY}.${id}}}" />`
}

export function renderDynamicIslandSupportTemplate(context: JsxCompileContext) {
  return renderIslandTemplates(context)
}

function resolveImportedExpression(node: Expression, context: JsxCompileContext) {
  const ref = importedReference(node, context)
  if (!ref || !context.filename || !context.moduleResolver) {
    return undefined
  }
  const { localName, source, importedName, members } = ref
  const key = `${source}:${importedName}:${members.join('.')}`
  const resolved = ref.dynamic || context.resolvingExports?.has(key)
    ? undefined
    : context.moduleResolver.resolveImport(context.filename, source, importedName, members)
  return { localName, resolved, key }
}

function compileImportedExpression(node: Expression, context: JsxCompileContext): string | null {
  const imported = resolveImportedExpression(node, context)
  if (!imported) {
    return null
  }
  const { resolved, localName, key } = imported
  if (!resolved || resolved.factory) {
    context.warnings.push(`[JSX 编译] 无法静态展开跨文件 JSX 导出，已生成 dynamic island：${localName}`)
    return registerDynamicIsland(node, context, 'unsupported-import')
  }
  context.resolvingExports?.add(key)
  try {
    return compileRenderableExpression(resolved.expression, context)
  }
  finally {
    context.resolvingExports?.delete(key)
  }
}

function compileImportedFactoryCall(node: t.CallExpression, context: JsxCompileContext): string | null {
  const imported = t.isExpression(node.callee) && resolveImportedExpression(node.callee, context)
  if (!imported) {
    return null
  }
  const { resolved, localName, key } = imported
  const fallback = () => {
    context.warnings.push(`[JSX 编译] 无法静态展开 JSX 工厂 ${localName}，已生成 dynamic island。`)
    return registerDynamicIsland(node, context, 'unsupported-call')
  }
  if (!resolved?.factory || node.arguments.length !== resolved.params.length) {
    return fallback()
  }
  let expanded = resolved.expression
  if (t.isCallExpression(expanded)) {
    const argument = node.arguments[0]
    const callback = t.isExpression(argument) && unwrapTsExpression(argument)
    if (!callback || !t.isArrowFunctionExpression(callback) || callback.async || callback.params.length
      || (!t.isJSXElement(callback.body) && !t.isJSXFragment(callback.body))) {
      return fallback()
    }
    expanded = callback.body
  }
  else if (resolved.params.length) {
    const replacements = new Map<string, Expression>()
    for (const [index, param] of resolved.params.entries()) {
      const argument = node.arguments[index]
      if (!t.isExpression(argument)) {
        return fallback()
      }
      const value = unwrapTsExpression(argument)
      // 实参可能被多次引用或完全省略；有副作用的表达式必须在原调用位置执行一次。
      if (!t.isIdentifier(value) && !t.isStringLiteral(value) && !t.isNumericLiteral(value)
        && !t.isBooleanLiteral(value) && !t.isNullLiteral(value)
        && !(t.isMemberExpression(value) && !value.computed && t.isThisExpression(value.object))) {
        return fallback()
      }
      replacements.set(param, value)
    }
    expanded = t.cloneNode(expanded, true)
    traverse(t.file(t.program([t.expressionStatement(expanded)])), {
      ReferencedIdentifier(path) {
        const replacement = t.isIdentifier(path.node) && replacements.get(path.node.name)
        if (replacement) {
          path.replaceWith(t.cloneNode(replacement, true))
          // 替换后的标识符属于调用方，不能再次当作另一个形参。
          path.skip()
        }
      },
    })
  }
  context.resolvingExports?.add(key)
  try {
    return compileRenderableExpression(expanded, context)
  }
  finally {
    context.resolvingExports?.delete(key)
  }
}

function compileMapExpression(exp: t.CallExpression, context: JsxCompileContext): string | null {
  const callee = exp.callee
  if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.property, { name: 'map' })) {
    return null
  }

  const callback = exp.arguments[0]
  if (!callback || !(t.isArrowFunctionExpression(callback) || t.isFunctionExpression(callback))) {
    context.warnings.push('仅支持 map(fn) 形式的列表渲染。')
    return null
  }

  if (t.isBlockStatement(callback.body) && !callback.body.body.length) {
    return ''
  }
  // 带局部闭包的循环必须整体执行，否则动态岛的计算属性读不到回调参数。
  if (callback.params.some(param => !t.isIdentifier(param))
    || (t.isBlockStatement(callback.body) && (callback.body.body.length !== 1 || !t.isReturnStatement(callback.body.body[0])))
    || needsRuntimeList(callback.body, context)) {
    return registerDynamicIsland(exp, context, 'closure')
  }
  recordJsxBinding(context, callee.object as Expression, 'for')
  const listExp = normalizeInterpolationExpression(callee.object as Expression, context)
  const renderTemplateMustache = (expression: string) => renderMustache(expression, context)
  const itemParam = callback.params[0]
  const indexParam = callback.params[1]
  const item = t.isIdentifier(itemParam) ? itemParam.name : 'item'
  const index = t.isIdentifier(indexParam) ? indexParam.name : undefined

  const addedScope = [item, index].filter((name): name is string => !!name)
  pushScope(context, addedScope, listExp)

  let bodyExp: Expression | null = null
  if (t.isBlockStatement(callback.body)) {
    for (const statement of callback.body.body) {
      if (t.isReturnStatement(statement) && statement.argument) {
        bodyExp = unwrapTsExpression(statement.argument as Expression)
        break
      }
    }
  }
  else {
    bodyExp = unwrapTsExpression(callback.body as Expression)
  }

  const body = bodyExp ? compileRenderableExpression(bodyExp, context) : ''
  if (!body) {
    popScope(context, addedScope.length)
    return ''
  }

  let keyValue = context.platform.keyThisValue
  if (bodyExp && t.isJSXElement(bodyExp)) {
    const extracted = extractJsxKeyExpression(bodyExp, context)
    if (extracted) {
      keyValue = extracted
    }
    else if (index) {
      keyValue = index
    }
  }
  else if (index) {
    keyValue = index
  }

  popScope(context, addedScope.length)
  const attrs = [
    ...context.platform.forAttrs(listExp, renderTemplateMustache, item, index),
    context.platform.keyAttr(keyValue),
  ]

  return `<block ${attrs.join(' ')}>${body}</block>`
}

function needsRuntimeList(body: t.Node, context: JsxCompileContext) {
  return t.traverseFast(body, (child) => {
    if (t.isJSXSpreadChild(child) || t.isJSXSpreadAttribute(child) || t.isJSXMemberExpression(child)) {
      return t.traverseFast.stop
    }
    if (t.isCallExpression(child) && !(t.isMemberExpression(child.callee) && t.isIdentifier(child.callee.property, { name: 'map' }))
      && (child === body || context.importedBindings?.has(t.isIdentifier(child.callee) ? child.callee.name : ''))) {
      return t.traverseFast.stop
    }
    if (t.isJSXElement(child)) {
      const name = child.openingElement.name
      const directives = collectJsxDirectives(child)
      if ((t.isJSXIdentifier(name) && (name.name === 'component' || isLocalComponent(name.name, context)))
        || needsIslandEvents(child, context.setupRender) || directives.has('v-model') || directives.has('v-for') || directives.has('v-slots')
        || child.children.some(isRuntimeSlot) || hasDynamicClassStyle(child)) {
        return t.traverseFast.stop
      }
    }
  })
}

function compileConditionalExpression(exp: t.ConditionalExpression, context: JsxCompileContext): string {
  const renderTemplateMustache = (expression: string) => renderMustache(expression, context)
  recordJsxBinding(context, exp.test, 'if')
  const test = normalizeInterpolationExpression(exp.test, context)
  const consequent = compileRenderableExpression(exp.consequent, context)
  const alternate = compileRenderableExpression(exp.alternate, context)

  if (!alternate) {
    return context.platform.wrapIf(test, consequent, renderTemplateMustache)
  }

  return `${context.platform.wrapIf(test, consequent, renderTemplateMustache)}${context.platform.wrapElse(alternate)}`
}

function compileLogicalExpression(exp: t.LogicalExpression, context: JsxCompileContext): string {
  const renderTemplateMustache = (expression: string) => renderMustache(expression, context)
  recordJsxBinding(context, exp.left, 'if')
  if (exp.operator === '&&') {
    const test = normalizeInterpolationExpression(exp.left, context)
    const content = compileRenderableExpression(exp.right, context)
    return context.platform.wrapIf(test, content, renderTemplateMustache)
  }
  if (exp.operator === '||') {
    const negated = t.unaryExpression('!', t.parenthesizedExpression(t.cloneNode(exp.left, true)))
    const test = normalizeInterpolationExpression(negated, context)
    const content = compileRenderableExpression(exp.right, context)
    return context.platform.wrapIf(test, content, renderTemplateMustache)
  }
  return renderMustache(normalizeInterpolationExpression(exp, context), context)
}

export function compileRenderableExpression(exp: Expression, context: JsxCompileContext): string {
  const node = unwrapTsExpression(exp)
  if (t.isJSXElement(node)) {
    return compileJsxElement(node, context)
  }
  if (t.isJSXFragment(node)) {
    return compileJsxFragment(node, context)
  }
  if (t.isConditionalExpression(node)) {
    return compileConditionalExpression(node, context)
  }
  if (t.isLogicalExpression(node)) {
    return compileLogicalExpression(node, context)
  }
  if (t.isCallExpression(node)) {
    const importedFactory = compileImportedFactoryCall(node, context)
    if (importedFactory != null) {
      return importedFactory
    }
    const mapped = compileMapExpression(node, context)
    if (mapped != null) {
      return mapped
    }
    context.warnings.push('无法证明 JSX 子节点函数调用返回静态文本，已生成 dynamic island。')
    return registerDynamicIsland(node, context, 'unsupported-call')
  }
  if (t.isArrayExpression(node)) {
    return node.elements
      .map((element) => {
        if (!element || !t.isExpression(element)) {
          return ''
        }
        return compileRenderableExpression(element, context)
      })
      .join('')
  }
  if (t.isIdentifier(node) || t.isMemberExpression(node)) {
    const imported = compileImportedExpression(node, context)
    if (imported != null) {
      return imported
    }
  }
  if (t.isNullLiteral(node) || t.isBooleanLiteral(node)) {
    return ''
  }

  recordJsxBinding(context, node, 'text')
  return renderMustache(normalizeInterpolationExpression(node, context), context)
}

function compileExpressionContainer(node: JSXExpressionContainer, context: JsxCompileContext): string {
  const exp = node.expression
  if (t.isJSXEmptyExpression(exp)) {
    return ''
  }
  return compileRenderableExpression(exp as Expression, context)
}

function hasAdjacentExplicitSpace(children: JSXChild[], index: number, step: -1 | 1) {
  for (let i = index + step; i >= 0 && i < children.length; i += step) {
    const child = children[i]
    if (t.isJSXText(child) && !child.value.trim()) {
      continue
    }
    if (!t.isJSXExpressionContainer(child)) {
      return false
    }
    if (t.isJSXEmptyExpression(child.expression)) {
      continue
    }
    const exp = unwrapTsExpression(child.expression)
    const value = t.isStringLiteral(exp)
      ? exp.value
      : t.isTemplateLiteral(exp) && !exp.expressions.length ? exp.quasis[0]?.value.cooked : undefined
    return Boolean(value && !value.trim())
  }
  return false
}

function compileJsxChildren(children: JSXChild[], context: JsxCompileContext): string {
  const parts: string[] = []
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (t.isJSXText(child)) {
      let normalized = normalizeJsxText(child.value)
      if (!normalized || normalized === ' ') {
        continue
      }
      // 换行通常充当分隔符；相邻的 {' '} 已提供分隔时，只去掉换行缩进，保留同行空格。
      if (normalized.startsWith(' ') && /^[ \t]*[\r\n]/.test(child.value) && hasAdjacentExplicitSpace(children, i, -1)) {
        normalized = normalized.slice(1)
      }
      if (normalized.endsWith(' ') && /[\r\n][ \t]*$/.test(child.value) && hasAdjacentExplicitSpace(children, i, 1)) {
        normalized = normalized.slice(0, -1)
      }
      parts.push(escapeText(normalized))
      continue
    }
    if (t.isJSXExpressionContainer(child)) {
      const chunk = compileExpressionContainer(child, context)
      if (chunk) {
        parts.push(chunk)
      }
      continue
    }
    if (t.isJSXElement(child)) {
      parts.push(compileJsxElement(child, context))
      continue
    }
    if (t.isJSXFragment(child)) {
      parts.push(compileJsxFragment(child, context))
      continue
    }
    if (t.isJSXSpreadChild(child)) {
      parts.push(registerDynamicIsland(child.expression as Expression, context, 'spread-child'))
      context.warnings.push('JSX spread child 无法映射为静态 WXML，已生成 dynamic island。')
    }
  }
  return parts.join('')
}

function compileJsxFragment(node: JSXFragment, context: JsxCompileContext): string {
  return compileJsxChildren(node.children, context)
}

function isRuntimeSlot(child: JSXChild) {
  if (!t.isJSXExpressionContainer(child) || t.isJSXEmptyExpression(child.expression)) {
    return false
  }
  const value = unwrapTsExpression(child.expression)
  return t.isObjectExpression(value) || t.isFunctionExpression(value) || t.isArrowFunctionExpression(value)
}

function hasDynamicClassStyle(node: JSXElement) {
  return node.openingElement.attributes.some((attribute) => {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name)) {
      return false
    }
    if (attribute.name.name !== 'class' && attribute.name.name !== 'className' && attribute.name.name !== 'style') {
      return false
    }
    const expression = readJsxAttributeExpression(attribute.value)
    return !!expression
      && (t.isArrayExpression(expression) || t.isObjectExpression(expression))
      && !isStaticClassStyleExpression(expression)
  })
}

function compileJsxElement(node: JSXElement, context: JsxCompileContext): string {
  if (t.isJSXMemberExpression(node.openingElement.name)) {
    context.warnings.push('JSX 成员标签（如 <Foo.Bar />）无法映射为小程序 WXML 组件标签，已生成 dynamic island。')
    return registerDynamicIsland(node as unknown as Expression, context, 'dynamic-component')
  }
  const rawTag = hostTag(toJsxTagName(node.openingElement.name, context))
  if (rawTag === 'Teleport') {
    return compileJsxTeleport(node, context, compileJsxChildren, registerDynamicIsland)
  }
  if (isLocalComponent(rawTag, context) || needsIslandEvents(node, context.setupRender)) {
    return registerDynamicIsland(node, context, 'closure')
  }
  const dynamicSpread = node.openingElement.attributes.find((attr) => {
    if (!t.isJSXSpreadAttribute(attr)) {
      return false
    }
    const argument = unwrapTsExpression(attr.argument as Expression)
    return !t.isObjectExpression(argument) || argument.properties.some(property => (
      !t.isObjectProperty(property)
      || property.computed
      || (!t.isIdentifier(property.key) && !t.isStringLiteral(property.key))
      || !t.isExpression(property.value)
    ))
  })
  if (dynamicSpread && t.isJSXSpreadAttribute(dynamicSpread)) {
    context.warnings.push('动态 JSX spread attributes 无法映射为静态 WXML，已生成 dynamic island。')
    return registerDynamicIsland(node as unknown as Expression, context, 'dynamic-spread')
  }
  if (rawTag === 'component') {
    context.warnings.push('JSX 动态 component 无法映射为静态 WXML，已生成 dynamic island。')
    return registerDynamicIsland(node as unknown as Expression, context, 'dynamic-component')
  }
  if (rawTag === 'Transition') {
    context.warnings.push('JSX <Transition> 需要 Web 动画运行时，当前仅渲染子节点。')
    return compileJsxChildren(node.children, context)
  }
  if (rawTag === 'KeepAlive') {
    context.warnings.push('JSX <KeepAlive> 需要运行时缓存管理，当前仅保留标记并渲染子节点。')
    return `<block data-keep-alive="true">${compileJsxChildren(node.children, context)}</block>`
  }
  const isComponent = !isBuiltinComponent(rawTag)
  const tag = isComponent ? hyphenate(rawTag) : rawTag
  if (node.children.some(isRuntimeSlot)) {
    context.warnings.push('JSX slot 函数或对象 slots 无法映射为静态 WXML，已生成 dynamic island。')
    return registerDynamicIsland(node as unknown as Expression, context, 'closure')
  }
  if (hasDynamicClassStyle(node)) {
    context.warnings.push('动态 JSX class/style 数组或对象需要运行时合并，已生成 dynamic island。')
    return registerDynamicIsland(node as unknown as Expression, context, 'closure')
  }
  const directives = collectJsxDirectives(node)
  if (recordDynamicJsxDirective(directives, context)) {
    return registerDynamicIsland(node as unknown as Expression, context, 'closure')
  }
  const attrs = compileJsxAttributes(node.openingElement.attributes, context, { isComponent, tagName: tag })
  const showExpression = directives.get('v-show')
  if (showExpression) {
    recordJsxBinding(context, showExpression, 'style')
    attrs.push(`hidden="${renderMustache(`!(${normalizeInterpolationExpression(showExpression, context)})`, context)}"`)
  }
  const attrsSegment = attrs.length ? ` ${attrs.join(' ')}` : ''
  const textExpression = directives.get('v-text')
  if (textExpression) {
    recordJsxBinding(context, textExpression, 'text')
  }
  const content = textExpression
    ? renderMustache(normalizeInterpolationExpression(textExpression, context), context)
    : compileJsxChildren(node.children, context)
  const element = node.openingElement.selfClosing && !textExpression
    ? `<${tag}${attrsSegment} />`
    : `<${tag}${attrsSegment}>${content}</${tag}>`
  const ifExpression = directives.get('v-if')
  if (ifExpression) {
    recordJsxBinding(context, ifExpression, 'if')
    return context.platform.wrapIf(
      normalizeInterpolationExpression(ifExpression, context),
      element,
      expression => renderMustache(expression, context),
    )
  }
  return element
}
