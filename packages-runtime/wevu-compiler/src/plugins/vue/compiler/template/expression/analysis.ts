import type { AstEngineName } from '@weapp-vite/ast'
import type { WevuBindingUpdateMode } from '../../../../../types/bindingManifest'
import * as t from '@weapp-vite/ast/babelTypes'
import { LRUCache } from 'lru-cache'
import { traverse } from '../../../../../utils/babel'
import { analyzeOxcExpression } from './oxc'
import { parseBabelExpressionFile } from './parse'

export interface BindingDependency {
  root: string
  path?: string
  mode: Exclude<WevuBindingUpdateMode, 'snapshot-fallback'>
}

function getStaticPropertyName(node: t.MemberExpression | t.OptionalMemberExpression): string | null {
  if (!node.computed && t.isIdentifier(node.property)) {
    return node.property.name
  }
  if (node.computed && (t.isStringLiteral(node.property) || t.isNumericLiteral(node.property))) {
    return String(node.property.value)
  }
  return null
}

function resolveMemberDependency(node: t.Expression): BindingDependency | null {
  const segments: string[] = []
  let current = node
  let dynamic = false
  while (t.isMemberExpression(current) || t.isOptionalMemberExpression(current)) {
    const property = getStaticPropertyName(current)
    if (property === null) {
      dynamic = true
    }
    else {
      segments.unshift(property)
    }
    if (!t.isExpression(current.object)) {
      return null
    }
    current = current.object
  }
  if (!t.isIdentifier(current)) {
    return null
  }
  if (dynamic) {
    return { root: current.name, mode: 'top-level' }
  }
  const path = [current.name, ...segments].join('.')
  return { root: current.name, path, mode: 'exact-path' }
}

export interface ExpressionFacts {
  dependencies: BindingDependency[]
  calls: string[]
  snapshot: boolean
  runtime: boolean
  references: Set<string>
}

// 只留与模板作用域无关的值，局部别名、安全调用和 props 冲突每次重新判定。
const babelCache = new LRUCache<string, ExpressionFacts>({ max: 1024 })
const oxcCache = new LRUCache<string, ExpressionFacts>({ max: 1024 })

export function analyzeExpression(normalized: string, engine?: AstEngineName): ExpressionFacts | null {
  const cache = engine === 'oxc' ? oxcCache : babelCache
  const cached = cache.get(normalized)
  if (cached) {
    return cached
  }
  if (engine === 'oxc' && normalized.length <= 2048) {
    const result = analyzeOxcExpression(normalized)
    if (result) {
      cache.set(normalized, result)
      return result
    }
  }
  const parsed = parseBabelExpressionFile(normalized)
  if (!parsed) {
    return null
  }
  const facts: ExpressionFacts = {
    dependencies: [],
    calls: [],
    references: new Set(),
    snapshot: false,
    runtime: false,
  }
  traverse(parsed.ast, {
    Identifier(path) {
      if (!path.isReferencedIdentifier() || path.scope.hasBinding(path.node.name)) {
        return
      }
      facts.references.add(path.node.name)
      const parent = path.parentPath
      if (
        (parent.isMemberExpression() || parent.isOptionalMemberExpression())
        && parent.node.object === path.node
      ) {
        let outer = parent
        while (
          (outer.parentPath.isMemberExpression() || outer.parentPath.isOptionalMemberExpression())
          && outer.parentPath.node.object === outer.node
        ) {
          outer = outer.parentPath as typeof parent
        }
        const dependency = resolveMemberDependency(outer.node as t.Expression)
        if (dependency) {
          facts.dependencies.push(dependency)
        }
        return
      }
      if (
        (parent.isMemberExpression() || parent.isOptionalMemberExpression())
        && parent.node.property === path.node
        && !parent.node.computed
      ) {
        return
      }
      facts.dependencies.push({ root: path.node.name, path: path.node.name, mode: 'exact-path' })
    },
    CallExpression(path) {
      if (t.isIdentifier(path.node.callee)) {
        facts.calls.push(path.node.callee.name)
      }
      else {
        facts.snapshot = true
        facts.runtime = true
      }
    },
    OptionalCallExpression() {
      facts.snapshot = true
      facts.runtime = true
    },
    'NewExpression|Function|SpreadElement': function () {
      facts.snapshot = true
    },
    UnaryExpression(path) {
      facts.runtime ||= path.node.operator === 'typeof'
    },
    BigIntLiteral() {
      facts.runtime = true
    },
  })

  if (normalized.length <= 2048) {
    cache.set(normalized, facts)
  }
  return facts
}
