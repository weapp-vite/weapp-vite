import type { Scope } from '@weapp-vite/ast/babelTraverse'
import type { ExpressionFacts } from './analysis'
import { oxcAstEngine } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { traverse } from '../../../../../utils/babel'

type Program = ReturnType<typeof oxcAstEngine.parseJsLike>
type Node = Extract<Program['body'][number], { type: 'ExpressionStatement' }>['expression']

let emptyScope: Scope | undefined

// 与 Babel 当前版本共享内建名称表。只有不引入任何局部绑定的表达式能走这条路径。
function isGlobal(name: string) {
  if (!emptyScope) {
    traverse(t.file(t.program([])), {
      Program(path) {
        emptyScope = path.scope
      },
    })
  }
  return emptyScope!.hasBinding(name)
}

/** 分析规范化表达式。成员根先于动态下标入表，遇到不支持的节点放弃全部中间结果。 */
export function analyzeOxcExpression(source: string): ExpressionFacts | undefined {
  const facts: ExpressionFacts = {
    dependencies: [],
    references: new Set(),
    calls: [],
    runtime: false,
    snapshot: false,
  }
  function read(node: Node): boolean {
    switch (node.type) {
      case 'ParenthesizedExpression':
        return read(node.expression)
      case 'Literal':
        return typeof node.value !== 'bigint' && (typeof node.value !== 'object' || node.value === null)
      case 'Identifier':
      case 'MemberExpression': {
        let current: Node = node
        const names: string[] = []
        const indices: Node[] = []
        while (current.type === 'MemberExpression') {
          if (current.optional || current.object.type === 'Super' || current.property.type === 'PrivateIdentifier') {
            return false
          }
          const key = current.property
          if (!current.computed && key.type === 'Identifier') {
            names.push(key.name)
          }
          else if (current.computed && key.type === 'Literal' && (typeof key.value === 'string' || typeof key.value === 'number')) {
            names.push(String(key.value))
          }
          else {
            indices.push(key)
          }
          current = current.object
        }
        if (current.type !== 'Identifier') {
          return false
        }
        const root = current.name
        if (!isGlobal(root)) {
          facts.references.add(root)
          facts.dependencies.push(indices.length
            ? { root, mode: 'top-level' }
            : { root, mode: 'exact-path', path: [root, ...names.reverse()].join('.') })
        }
        return indices.reverse().every(read)
      }
      case 'BinaryExpression':
        return node.left.type !== 'PrivateIdentifier' && read(node.left) && read(node.right)
      case 'LogicalExpression':
        return read(node.left) && read(node.right)
      case 'ConditionalExpression':
        return read(node.test) && read(node.consequent) && read(node.alternate)
      case 'UnaryExpression':
        facts.runtime ||= node.operator === 'typeof'
        return node.operator !== 'delete' && read(node.argument)
      case 'CallExpression':
        if (node.optional || node.callee.type !== 'Identifier') {
          return false
        }
        facts.calls.push(node.callee.name)
        return read(node.callee) && node.arguments.every(arg => arg.type !== 'SpreadElement' && read(arg))
      default:
        return false
    }
  }

  try {
    const program = oxcAstEngine.parseJsLike(`(${source})`, 'expression.js')
    const statement = program.body[0]
    if (program.body.length === 1 && statement?.type === 'ExpressionStatement' && read(statement.expression)) {
      return facts
    }
  }
  catch {
    // 非标准传输、语法错误或递归过深仍由原来的解析器处理。
  }
}
