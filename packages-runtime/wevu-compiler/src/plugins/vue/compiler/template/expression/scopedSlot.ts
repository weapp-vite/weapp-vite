import type { NodePath } from '@weapp-vite/ast/babelTraverse'
import type { ForParseResult, TransformContext } from '../types'
import {
  WEVU_CLASS_STYLE_RUNTIME_MODULE,
  WEVU_SLOT_OWNER_KEY,
  WEVU_SLOT_PROPS_DATA_KEY,
  WEVU_SLOT_PROPS_KEY,
} from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import { traverse } from '../../../../../utils/babel'
import { hasOwn } from '../../../../../utils/object'
import { rewriteForItemAccess } from './forItemAccess'
import { generateExpression, parseBabelExpression, parseBabelExpressionFile } from './parse'
import { normalizeWxmlExpression } from './wxml'

const SCOPED_SLOT_GLOBALS = new Set([
  'Math',
  'Number',
  'Date',
  'Array',
  'Object',
  'Boolean',
  'String',
  'RegExp',
  'Map',
  'Set',
  'JSON',
  'Intl',
  'console',
  'Infinity',
  'undefined',
  'NaN',
  'isFinite',
  'isNaN',
  'parseFloat',
  'parseInt',
  'decodeURI',
  'decodeURIComponent',
  'encodeURI',
  'encodeURIComponent',
  'require',
  'arguments',
  'vueSlots',
  WEVU_SLOT_OWNER_KEY,
  WEVU_SLOT_PROPS_KEY,
  WEVU_SLOT_PROPS_DATA_KEY,
  WEVU_CLASS_STYLE_RUNTIME_MODULE,
])

export function collectScopedSlotLocals(context: TransformContext): Set<string> {
  const locals = new Set<string>()
  for (const scope of context.scopeStack) {
    for (const name of scope) {
      locals.add(name)
    }
  }
  return locals
}

export function collectSlotPropMapping(context: TransformContext): Record<string, string> {
  const mapping: Record<string, string> = {}
  for (const entry of context.slotPropStack) {
    Object.assign(mapping, entry)
  }
  return mapping
}

const wxmlForCoordinates = new WeakMap<ForParseResult, Record<string, t.Expression>>()

export function setWxmlForCoordinates(scope: ForParseResult, key: string, ordinal: string, ordinalRef: string) {
  wxmlForCoordinates.set(scope, { [key]: t.identifier(scope.index!), [ordinal]: parseBabelExpression(ordinalRef)! })
}

function collectForAliasMapping(context: TransformContext): Record<string, string | t.Expression> {
  const mapping: Record<string, string | t.Expression> = Object.create(null)
  for (const forInfo of context.forStack) {
    Object.assign(mapping, forInfo.itemAliases, wxmlForCoordinates.get(forInfo))
  }
  return mapping
}

function replaceIdentifierWithExpression(path: NodePath<t.Identifier>, replacement: t.Expression) {
  const parent = path.parentPath
  if (parent.isObjectProperty() && parent.node.shorthand && parent.node.key === path.node) {
    parent.node.shorthand = false
    parent.node.value = replacement
    return
  }
  path.replaceWith(replacement)
}

function replaceForAlias(path: NodePath<t.Identifier>, alias: string | t.Expression | undefined) {
  const expression = typeof alias === 'string' ? parseBabelExpression(alias) : alias
  if (!expression) {
    return false
  }
  replaceIdentifierWithExpression(path, t.cloneNode(expression, true))
  // 原生坐标是最终输出的下标；解构别名中的用户表达式仍需继续解析作用域。
  if (typeof alias !== 'string') {
    path.skip()
  }
  return true
}

const IDENTIFIER_RE = /^[A-Z_$][\w$]*$/i

function rewriteScopedSlotExpression(exp: string, context: TransformContext): string {
  const normalized = normalizeWxmlExpression(exp)
  const parsed = parseBabelExpressionFile(normalized)
  if (!parsed) {
    return normalized
  }
  const { ast } = parsed
  const locals = collectScopedSlotLocals(context)
  const slotProps = collectSlotPropMapping(context)
  const forAliases = collectForAliasMapping(context)
  const createMemberAccess = (target: string, prop: string) => {
    if (!prop) {
      return t.identifier(target)
    }
    if (IDENTIFIER_RE.test(prop)) {
      return t.memberExpression(t.identifier(target), t.identifier(prop))
    }
    return t.memberExpression(t.identifier(target), t.stringLiteral(prop), true)
  }

  traverse(ast, {
    Identifier(path) {
      if (!path.isReferencedIdentifier()) {
        return
      }
      const name = path.node.name
      if (path.scope.getBinding(name)) {
        return
      }
      if (replaceForAlias(path, forAliases[name])) {
        return
      }
      if (locals.has(name)) {
        return
      }
      if (SCOPED_SLOT_GLOBALS.has(name)) {
        return
      }
      if (hasOwn(slotProps, name)) {
        const member = createMemberAccess(WEVU_SLOT_PROPS_DATA_KEY, slotProps[name])
        replaceIdentifierWithExpression(path, member)
        return
      }
      const member = createMemberAccess(WEVU_SLOT_OWNER_KEY, name)
      replaceIdentifierWithExpression(path, member)
    },
  })

  rewriteForItemAccess(ast, context)

  const stmt = ast.program.body[0]
  const updatedExpression = (stmt && 'expression' in stmt) ? (stmt as any).expression as t.Expression : null
  return updatedExpression ? generateExpression(updatedExpression) : normalized
}

function rewriteForAliasExpression(exp: string, context: TransformContext): string {
  const normalized = normalizeWxmlExpression(exp)
  const forAliases = collectForAliasMapping(context)
  if (!Object.keys(forAliases).length && !context.forStack.some(forInfo => forInfo.itemAccess)) {
    return normalized
  }
  const parsed = parseBabelExpressionFile(normalized)
  if (!parsed) {
    return normalized
  }
  const { ast } = parsed

  traverse(ast, {
    Identifier(path) {
      if (!path.isReferencedIdentifier()) {
        return
      }
      const name = path.node.name
      if (path.scope.getBinding(name)) {
        return
      }
      replaceForAlias(path, forAliases[name])
    },
  })

  rewriteForItemAccess(ast, context)

  const stmt = ast.program.body[0]
  const updatedExpression = (stmt && 'expression' in stmt) ? (stmt as any).expression as t.Expression : null
  return updatedExpression ? generateExpression(updatedExpression) : normalized
}

export function normalizeWxmlExpressionWithContext(exp: string, context?: TransformContext): string {
  if (!context) {
    return normalizeWxmlExpression(exp)
  }
  if (!context.rewriteScopedSlot) {
    return rewriteForAliasExpression(exp, context)
  }
  return rewriteScopedSlotExpression(exp, context)
}
