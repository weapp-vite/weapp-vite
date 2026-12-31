import * as t from '@weapp-vite/ast/babelTypes'
import { LRUCache } from 'lru-cache'
import { parse as babelParse, traverse } from '../../../../../utils/babel'
import { canonicalizeNumericLiteral, hasExtendedNumericLiteralSyntax, normalizeTopLevelBigInt } from './numeric'
import { generateExpression } from './parse'

type OptionalChainNode = t.OptionalMemberExpression | t.OptionalCallExpression

type OptionalChainOperation
  = | {
    type: 'member'
    optional: boolean
    computed: boolean
    property: t.Expression | t.PrivateName
  }
  | {
    type: 'call'
    optional: boolean
    args: (t.Expression | t.SpreadElement | t.ArgumentPlaceholder)[]
  }

function templateLiteralToConcat(node: t.TemplateLiteral): t.Expression {
  const segments: t.Expression[] = []

  node.quasis.forEach((quasi, index) => {
    const cooked = quasi.value.cooked ?? quasi.value.raw ?? ''
    if (cooked) {
      segments.push(t.stringLiteral(cooked))
    }
    if (index < node.expressions.length) {
      let inner = node.expressions[index] as t.Expression
      if (t.isTemplateLiteral(inner)) {
        inner = templateLiteralToConcat(inner)
      }
      segments.push(inner)
    }
  })

  if (segments.length === 0) {
    return t.stringLiteral('')
  }
  if (segments.length === 1) {
    return segments[0]
  }

  return segments.reduce((acc, cur) => t.binaryExpression('+', acc, cur))
}

function isOptionalChainNode(node: t.Node | null | undefined): node is OptionalChainNode {
  return Boolean(node && (t.isOptionalMemberExpression(node) || t.isOptionalCallExpression(node)))
}

function isOptionalChainContinuation(node: t.Node, parent: t.Node | null | undefined): boolean {
  if (!parent) {
    return false
  }
  if (t.isOptionalMemberExpression(parent)) {
    return parent.object === node
  }
  if (t.isOptionalCallExpression(parent)) {
    return parent.callee === node
  }
  return false
}

function collectOptionalChain(node: OptionalChainNode): { base: t.Expression, operations: OptionalChainOperation[] } | null {
  const operations: OptionalChainOperation[] = []
  let current: t.Node = node

  while (isOptionalChainNode(current)) {
    if (t.isOptionalMemberExpression(current)) {
      operations.push({
        type: 'member',
        optional: current.optional === true,
        computed: current.computed,
        property: t.cloneNode(current.property),
      })
      current = current.object
      continue
    }
    operations.push({
      type: 'call',
      optional: current.optional === true,
      args: current.arguments.map(arg => t.cloneNode(arg)),
    })
    current = current.callee
  }

  if (!t.isExpression(current)) {
    return null
  }

  return {
    base: t.cloneNode(current),
    operations: operations.reverse(),
  }
}

function applyOptionalChainOperation(base: t.Expression, operation: OptionalChainOperation): t.Expression {
  if (operation.type === 'member') {
    return t.memberExpression(
      base,
      t.cloneNode(operation.property),
      operation.computed,
    )
  }

  return t.callExpression(
    base,
    operation.args.map(arg => t.cloneNode(arg)),
  )
}

function lowerOptionalChain(node: OptionalChainNode): t.Expression {
  const chain = collectOptionalChain(node)
  if (!chain) {
    return t.cloneNode(node) as t.Expression
  }

  const segments: t.Expression[] = [chain.base]
  for (const operation of chain.operations) {
    const currentBase = t.cloneNode(segments[segments.length - 1]!) as t.Expression
    segments.push(applyOptionalChainOperation(currentBase, operation))
  }

  let lowered = t.cloneNode(segments[segments.length - 1]!) as t.Expression
  for (let index = chain.operations.length - 1; index >= 0; index--) {
    const operation = chain.operations[index]
    if (!operation.optional) {
      continue
    }
    lowered = t.conditionalExpression(
      t.binaryExpression('==', t.cloneNode(segments[index]), t.nullLiteral()),
      t.identifier('undefined'),
      lowered,
    )
  }

  return lowered
}

const TEMPLATE_INTERPOLATION_RE = /\$\{([^}]+)\}/g
const EMPTY_STRING_CONCAT_LEFT_RE = /'\s*\+\s*''/g
const EMPTY_STRING_CONCAT_RIGHT_RE = /''\s*\+\s*'/g
const LEADING_EMPTY_CONCAT_RE = /^\s*''\s*\+\s*/g
const TRAILING_EMPTY_CONCAT_RE = /\s*\+\s*''\s*$/g

function createVueSlotsGuard(property: t.MemberExpression['property'], computed: boolean): t.LogicalExpression {
  const access = t.memberExpression(
    t.identifier('vueSlots'),
    t.cloneNode(property),
    computed,
  )
  return t.logicalExpression('&&', t.identifier('vueSlots'), access)
}

const normalizedExpressions = new LRUCache<string, string>({ max: 1024, maxSize: 256 * 1024, sizeCalculation: (value, key) => 1 + value.length + key.length })

export function normalizeWxmlExpression(exp: string): string {
  const hasTypeScriptSyntax = (
    /\s(?:as|satisfies)\s/.test(exp)
    || /[\w$)\]]!(?=[.[\s,);:?]|$)/.test(exp)
    || /^\s*<[^>]+>/.test(exp)
  )
  const needsVueSlotsRewrite = exp.includes('$slots')
  const needsThisRewrite = /\bthis\./.test(exp)
  const needsNumericLiteralRewrite = hasExtendedNumericLiteralSyntax(exp)
  if (!exp.includes('`') && !exp.includes('??') && !exp.includes('?.') && !hasTypeScriptSyntax && !needsVueSlotsRewrite && !needsThisRewrite && !needsNumericLiteralRewrite) {
    return exp
  }

  const cached = normalizedExpressions.get(exp)
  if (cached !== undefined) {
    return cached
  }

  try {
    const ast = babelParse(`(${exp})`, {
      sourceType: 'module',
      plugins: ['typescript'],
    })
    const stmt = ast.program.body[0]
    if (!stmt || !('expression' in stmt)) {
      return exp
    }

    const expressionStatement = stmt as { expression: t.Expression }
    expressionStatement.expression = normalizeTopLevelBigInt(expressionStatement.expression)

    const visitor: Parameters<typeof traverse>[1] = {
      MemberExpression: {
        exit(path) {
          const node = path.node
          if (needsVueSlotsRewrite && t.isIdentifier(node.object, { name: '$slots' })) {
            path.replaceWith(createVueSlotsGuard(node.property, node.computed))
            path.skip()
            return
          }
          if (!t.isThisExpression(node.object) || node.computed || !t.isIdentifier(node.property)) {
            return
          }
          path.replaceWith(t.identifier(node.property.name))
          path.skip()
        },
      },
      TSAsExpression(path) {
        path.replaceWith(path.node.expression)
      },
      TSNonNullExpression(path) {
        path.replaceWith(path.node.expression)
      },
      TSTypeAssertion(path) {
        path.replaceWith(path.node.expression)
      },
      NumericLiteral(path) {
        canonicalizeNumericLiteral(path.node)
      },
      OptionalMemberExpression: {
        exit(path) {
          const node = path.node
          if (needsVueSlotsRewrite && t.isIdentifier(node.object, { name: '$slots' })) {
            path.replaceWith(createVueSlotsGuard(node.property, node.computed))
            path.skip()
            return
          }
          if (isOptionalChainContinuation(node, path.parentPath.node)) {
            return
          }
          path.replaceWith(lowerOptionalChain(node))
          path.skip()
        },
      },
      OptionalCallExpression: {
        exit(path) {
          if (isOptionalChainContinuation(path.node, path.parentPath.node)) {
            return
          }
          path.replaceWith(lowerOptionalChain(path.node))
          path.skip()
        },
      },
      LogicalExpression: {
        exit(path) {
          if (path.node.operator !== '??') {
            return
          }
          const left = path.node.left
          const right = path.node.right
          const test = t.binaryExpression('!=', t.cloneNode(left), t.nullLiteral())
          path.replaceWith(t.conditionalExpression(test, t.cloneNode(left), t.cloneNode(right)))
          path.skip()
        },
      },
      TemplateLiteral(path) {
        if (t.isTaggedTemplateExpression(path.parent)) {
          return
        }
        path.replaceWith(templateLiteralToConcat(path.node))
      },
    }

    if (needsVueSlotsRewrite) {
      visitor.Identifier = {
        exit(path) {
          if (!path.isReferencedIdentifier() || path.node.name !== '$slots') {
            return
          }
          const parent = path.parentPath.node
          if (
            (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent))
            && parent.object === path.node
          ) {
            return
          }
          path.replaceWith(t.identifier('vueSlots'))
          path.skip()
        },
      }
    }

    traverse(ast, visitor)
    const normalized = (stmt as any).expression as t.Expression
    const result = generateExpression(normalized)
    normalizedExpressions.set(exp, result)
    return result
  }
  catch {
    if (exp.startsWith('`') && exp.endsWith('`')) {
      const inner = exp.slice(1, -1)
      let rewritten = `'${inner.replace(TEMPLATE_INTERPOLATION_RE, '\' + ($1) + \'')}'`
      rewritten = rewritten.replace(EMPTY_STRING_CONCAT_LEFT_RE, '\'').replace(EMPTY_STRING_CONCAT_RIGHT_RE, '\'')
      rewritten = rewritten.replace(LEADING_EMPTY_CONCAT_RE, '').replace(TRAILING_EMPTY_CONCAT_RE, '')
      return rewritten
    }

    return exp
  }
}
