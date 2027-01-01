/* eslint-disable ts/no-use-before-define -- JSX 渲染器存在递归与互相调用的编译 helper，按阅读顺序组织更稳定。 */
import type {
  Expression,
  JSXElement,
  JSXExpressionContainer,
  JSXFragment,
  JSXSpreadChild,
  JSXText,
} from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext, JsxDynamicIslandReason, JsxModuleExport } from './types'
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
import { collectJsxDirectives, collectJsxIfChain, recordDynamicJsxDirective, validateJsxElseIf } from './directives'
import { hostTag, isLocalComponent, needsIslandEvents, renderIslandTemplates } from './islandTemplate'
import { importedReference } from './moduleResolver'
import { compileJsxTeleport, lowerIslandTeleport } from './teleport'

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
  let branch = 0
  let loweredTeleport = false
  traverse(file, {
    JSXElement(path) {
      const { name: tag, attributes } = path.node.openingElement
      if (t.isConditionalExpression(path.parent) && !attributes.some(attr => t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name, { name: 'key' }))) {
        // 只为独立渲染位置生成分支身份。不能给 map 返回值添加固定 key，否则每行会重名。
        const owner = path.findParent(parent => !parent.isConditionalExpression() && !parent.isLogicalExpression())
        if (owner?.isExpressionStatement() || (owner?.isJSXExpressionContainer() && !owner.parentPath.isJSXAttribute())) {
          attributes.unshift(t.jsxAttribute(t.jsxIdentifier('key'), t.stringLiteral(`__wv_if_${branch++}`)))
        }
      }
      if (!t.isJSXIdentifier(tag)) {
        return
      }
      const name = tag.name
      if (name === 'Teleport') {
        lowerIslandTeleport(path.node, context)
        loweredTeleport = true
        return
      }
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
      if (directive === 'v-else-if') {
        validateJsxElseIf(path.node, context)
      }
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
  // 模板需要实际的 root-portal 标签，但不能把脚本专用的宿主别名当作组件名。
  const templateRoot = loweredTeleport ? (hosts ? t.cloneNode(root, true) : root) : exp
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
  ;(context.islandPlans ??= []).push({ root: templateRoot, script, metadata })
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

function expandFactory(node: t.CallExpression, resolved: JsxModuleExport) {
  if (!resolved.factory || node.arguments.length !== resolved.params.length) {
    return
  }
  let expanded = resolved.expression
  if (t.isCallExpression(expanded)) {
    const argument = node.arguments[0]
    const callback = t.isExpression(argument) && unwrapTsExpression(argument)
    if (!callback || !t.isArrowFunctionExpression(callback) || callback.async || callback.params.length
      || (!t.isJSXElement(callback.body) && !t.isJSXFragment(callback.body))) {
      return
    }
    expanded = callback.body
  }
  else if (resolved.params.length) {
    const replacements = new Map<string, Expression>()
    for (const [index, param] of resolved.params.entries()) {
      const argument = node.arguments[index]
      if (!t.isExpression(argument)) {
        return
      }
      const value = unwrapTsExpression(argument)
      // 实参可能被多次引用或完全省略；有副作用的表达式必须在原调用位置执行一次。
      if (!t.isIdentifier(value) && !t.isStringLiteral(value) && !t.isNumericLiteral(value)
        && !t.isBooleanLiteral(value) && !t.isNullLiteral(value)
        && !(t.isMemberExpression(value) && !value.computed && t.isThisExpression(value.object))) {
        return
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
  return expanded
}

/** 守卫预判和模板输出使用相同的跨文件展开规则，避免把可静态展开的工厂误判为动态调用。 */
function visitImport<T>(
  node: Expression,
  context: JsxCompileContext,
  visit: (expression: Expression, context: JsxCompileContext) => T,
  fallback: (expression: Expression, context: JsxCompileContext, reason: JsxDynamicIslandReason) => T,
): T | null {
  if (!context.importedBindings?.size) {
    return null
  }
  const call = t.isCallExpression(node)
  const target = call ? node.callee : node
  const imported = t.isExpression(target) && resolveImportedExpression(target, context)
  if (!imported) {
    return null
  }
  const { resolved, localName, key } = imported
  const expanded = resolved && (call ? expandFactory(node, resolved) : !resolved.factory && resolved.expression)
  if (!expanded) {
    context.warnings.push(call
      ? `[JSX 编译] 无法静态展开 JSX 工厂 ${localName}，已生成 dynamic island。`
      : `[JSX 编译] 无法静态展开跨文件 JSX 导出，已生成 dynamic island：${localName}`)
    return fallback(node, context, call ? 'unsupported-call' : 'unsupported-import')
  }
  context.resolvingExports?.add(key)
  try {
    return visit(expanded, context)
  }
  finally {
    context.resolvingExports?.delete(key)
  }
}

function inspectCall(exp: t.CallExpression, context: JsxCompileContext) {
  const callee = exp.callee
  const callback = exp.arguments[0]
  const map = t.isMemberExpression(callee) && !callee.computed && t.isIdentifier(callee.property, { name: 'map' })
  if (!map || !(t.isArrowFunctionExpression(callback) || t.isFunctionExpression(callback))) {
    if (map) {
      context.warnings.push('仅支持 map(fn) 形式的列表渲染。')
    }
    context.warnings.push('无法证明 JSX 子节点函数调用返回静态文本，已生成 dynamic island。')
    return 'unsupported-call' as const
  }
  const { body, params } = callback
  if (t.isBlockStatement(body) && !body.body.length) {
    return
  }
  if (params.some(param => !t.isIdentifier(param)) || params.length > 2 || exp.arguments.length !== 1) {
    return 'closure' as const
  }
  let value: Expression | null | undefined
  if (t.isBlockStatement(body)) {
    const [statement] = body.body
    if (body.body.length !== 1 || !t.isReturnStatement(statement)) {
      return 'closure' as const
    }
    value = statement.argument
  }
  else {
    value = body
  }
  if (!value) {
    return
  }
  const bodyExp = unwrapTsExpression(value)
  const item = t.isIdentifier(params[0]) ? params[0].name : 'item'
  const index = t.isIdentifier(params[1]) ? params[1].name : undefined
  const addedScope = index ? [item, index] : [item]
  // 回调中的动态子树必须在原 map 内求值，不能把行变量捕获到页面级 computed。
  context.scopeStack.push(...addedScope)
  const dynamic = findDynamicIsland(bodyExp, context)
  context.scopeStack.length -= addedScope.length
  return dynamic ? 'closure' as const : { callee, bodyExp, item, index, addedScope }
}

function compileMapExpression(exp: t.CallExpression, context: JsxCompileContext): string {
  const list = inspectCall(exp, context)
  if (!list) {
    return ''
  }
  if (typeof list === 'string') {
    return registerDynamicIsland(exp, context, list)
  }
  const { callee, bodyExp, item, index, addedScope } = list
  recordJsxBinding(context, callee.object as Expression, 'for')
  const listExp = normalizeInterpolationExpression(callee.object as Expression, context)
  const renderTemplateMustache = (expression: string) => renderMustache(expression, context)
  pushScope(context, addedScope, listExp)
  const body = compileRenderableExpression(bodyExp, context)
  if (!body) {
    popScope(context, addedScope.length)
    return ''
  }

  let keyValue = context.platform.keyThisValue
  if (t.isJSXElement(bodyExp)) {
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

function findDynamicChildren(children: JSXChild[], context: JsxCompileContext): JsxDynamicIslandReason | undefined {
  for (const child of children) {
    if (t.isJSXSpreadChild(child)) {
      context.warnings.push('JSX spread child 无法映射为静态 WXML，已生成 dynamic island。')
      return 'spread-child'
    }
    const value = t.isJSXExpressionContainer(child) ? child.expression : child
    if (t.isExpression(value)) {
      const reason = findDynamicIsland(value, context)
      if (reason) {
        return reason
      }
    }
  }
}

/** 调用和写操作不能被提取为无条件计算绑定；函数体在真正调用时才执行。 */
function containsScriptOrJsx(node: t.Node) {
  return t.traverseFast(node, (child) => {
    if (t.isFunction(child)) {
      return t.traverseFast.skip
    }
    if (t.isCallExpression(child) || t.isOptionalCallExpression(child) || t.isNewExpression(child)
      || t.isAssignmentExpression(child) || t.isUpdateExpression(child) || t.isJSXElement(child) || t.isJSXFragment(child)) {
      return t.traverseFast.stop
    }
  })
}

function guardedContent(node: JSXElement, directives: ReadonlyMap<string, Expression>, context: JsxCompileContext): JsxDynamicIslandReason | undefined {
  if (!directives.has('v-text')) {
    const reason = findDynamicChildren(node.children, context)
    if (reason) {
      return reason
    }
  }
  for (const attr of node.openingElement.attributes) {
    if (t.isJSXSpreadAttribute(attr)) {
      if (containsScriptOrJsx(attr.argument)) {
        return 'closure'
      }
    }
    else if (t.isJSXExpressionContainer(attr.value) && t.isJSXIdentifier(attr.name)
      && !/^(?:on|catch|captureBind|captureCatch|mutBind)[A-Z]/.test(attr.name.name) && containsScriptOrJsx(attr.value.expression)) {
      return 'closure'
    }
  }
}

/** 只检查实际渲染的表达式，跳过事件处理器和已被 v-text 覆盖的子树。 */
function findDynamicIsland(expression: Expression, context: JsxCompileContext): JsxDynamicIslandReason | undefined {
  const node = unwrapTsExpression(expression)
  if (t.isJSXElement(node)) {
    const directives = collectJsxDirectives(node)
    return elementIslandReason(node, context, directives) ?? guardedContent(node, directives, context)
  }
  if (t.isJSXFragment(node)) {
    return findDynamicChildren(node.children, context)
  }
  if (t.isConditionalExpression(node)) {
    return findDynamicIsland(node.consequent, context) ?? findDynamicIsland(node.alternate, context)
      ?? (containsScriptOrJsx(node.test) ? 'closure' : undefined)
  }
  if (t.isLogicalExpression(node)) {
    return findDynamicIsland(node.right, context) ?? (containsScriptOrJsx(node.left) ? 'closure' : undefined)
  }
  if (t.isArrayExpression(node)) {
    for (const child of node.elements) {
      if (t.isSpreadElement(child)) {
        return 'spread-child'
      }
      if (t.isExpression(child)) {
        const reason = findDynamicIsland(child, context)
        if (reason) {
          return reason
        }
      }
    }
    return
  }
  if (t.isCallExpression(node) || t.isIdentifier(node) || t.isMemberExpression(node)) {
    const imported = visitImport(node, context, findDynamicIsland, (_, __, reason) => reason)
    if (imported !== null) {
      return imported
    }
    if (t.isCallExpression(node)) {
      const call = inspectCall(node, context)
      return typeof call === 'string' ? call : undefined
    }
  }
  return containsScriptOrJsx(node) ? 'closure' : undefined
}

function renderStaticConditional(exp: t.ConditionalExpression, context: JsxCompileContext): string {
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
  const reason = findDynamicIsland(exp, context)
  if (reason) {
    return registerDynamicIsland(exp, context, reason)
  }
  // 动态分支已保留在原生 ?? 中。静态 JSX、内联工厂和导入片段仍要输出模板，普通值继续使用插值。
  if (exp.operator === '??' && (containsScriptOrJsx(exp.right) || importedReference(exp.right, context))) {
    const test = t.binaryExpression('!=', exp.left, t.nullLiteral())
    return renderStaticConditional(t.conditionalExpression(test, exp.left, exp.right), context)
  }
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
    const reason = findDynamicIsland(node, context)
    return reason ? registerDynamicIsland(node, context, reason) : renderStaticConditional(node, context)
  }
  if (t.isLogicalExpression(node)) {
    return compileLogicalExpression(node, context)
  }
  if (t.isCallExpression(node) || t.isIdentifier(node) || t.isMemberExpression(node)) {
    const imported = visitImport(node, context, compileRenderableExpression, registerDynamicIsland)
    if (imported != null) {
      return imported
    }
    if (t.isCallExpression(node)) {
      return compileMapExpression(node, context)
    }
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
      const chain = child.openingElement.attributes.length && collectJsxIfChain(child, children, i, context)
      if (chain) {
        parts.push(compileRenderableExpression(chain.expression, context))
        i = chain.end
      }
      else {
        parts.push(compileJsxElement(child, context))
      }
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

function elementIslandReason(node: JSXElement, context: JsxCompileContext, directives: ReadonlyMap<string, Expression>): JsxDynamicIslandReason | undefined {
  const name = node.openingElement.name
  if (t.isJSXMemberExpression(name)) {
    context.warnings.push('JSX 成员标签（如 <Foo.Bar />）无法映射为小程序 WXML 组件标签，已生成 dynamic island。')
    return 'dynamic-component'
  }
  const rawTag = hostTag(toJsxTagName(name, context))
  if (isLocalComponent(rawTag, context) || needsIslandEvents(node, context.setupRender)) {
    return 'closure'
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
    return 'dynamic-spread'
  }
  if (rawTag === 'component') {
    context.warnings.push('JSX 动态 component 无法映射为静态 WXML，已生成 dynamic island。')
    return 'dynamic-component'
  }
  if (node.children.some(isRuntimeSlot)) {
    context.warnings.push('JSX slot 函数或对象 slots 无法映射为静态 WXML，已生成 dynamic island。')
    return 'closure'
  }
  if (hasDynamicClassStyle(node)) {
    context.warnings.push('动态 JSX class/style 数组或对象需要运行时合并，已生成 dynamic island。')
    return 'closure'
  }
  if (recordDynamicJsxDirective(directives, context)) {
    return 'closure'
  }
}

function compileJsxElement(node: JSXElement, context: JsxCompileContext): string {
  if (t.isJSXIdentifier(node.openingElement.name, { name: 'Teleport' })) {
    const disabled = node.openingElement.attributes.find(attr => t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name, { name: 'disabled' }))
    if (t.isJSXAttribute(disabled) && t.isJSXExpressionContainer(disabled.value)) {
      const value = disabled.value.expression
      if ((t.isExpression(value) && t.isFunction(unwrapTsExpression(value))) || containsScriptOrJsx(value)) {
        return registerDynamicIsland(node, context, 'closure')
      }
    }
    const directives = collectJsxDirectives(node)
    if (directives.has('v-if')) {
      const reason = guardedContent(node, directives, context)
      if (reason) {
        return registerDynamicIsland(node, context, reason)
      }
    }
    return compileJsxTeleport(node, context, compileJsxChildren, registerDynamicIsland)
  }
  const directives = collectJsxDirectives(node)
  const reason = elementIslandReason(node, context, directives)
    ?? (directives.has('v-if') && guardedContent(node, directives, context))
  if (reason) {
    return registerDynamicIsland(node, context, reason)
  }
  const rawTag = hostTag(toJsxTagName(node.openingElement.name, context))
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
