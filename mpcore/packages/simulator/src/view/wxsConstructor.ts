import type { SourceEdit, SyntaxNode } from '../runtime/moduleSyntax/ast'
import { parse } from '@babel/parser'
import { applySourceEdits, childNodes, createUniqueName, isSyntaxNode } from '../runtime/moduleSyntax/ast'

/** 仅改写 WXS 静态 constructor 读取，不修改原型或向模块注入宿主函数。 */
export function transformWxsConstructorReads(source: string) {
  if (!source.includes('constructor') && !source.includes('\\')) {
    return source
  }
  const root = parse(source, {
    sourceType: 'commonjs',
    createParenthesizedExpressions: true,
  }).program as unknown as SyntaxNode
  const edits: SourceEdit[] = []
  let tagName: string | undefined

  function visit(node: SyntaxNode, target: boolean) {
    if (node.type === 'MemberExpression' && !target && isSyntaxNode(node.object) && node.object.type !== 'Super' && isSyntaxNode(node.property)) {
      let key = node.property
      while (key.type === 'ParenthesizedExpression' && isSyntaxNode(key.expression)) {
        key = key.expression
      }
      if (node.computed ? key.type === 'StringLiteral' && key.value === 'constructor' : key.name === 'constructor') {
        tagName ??= createUniqueName(root)()
        edits.push(
          { start: node.start, end: node.start, content: ` ${tagName}(` },
          { start: node.object.end, end: node.end, content: ')' },
        )
      }
    }
    for (const { key, node: child } of childNodes(node)) {
      const writeTarget = (key === 'left' && (node.type === 'AssignmentExpression' || node.type === 'ForInStatement' || node.type === 'ForOfStatement'))
        || (key === 'argument' && (node.type === 'UpdateExpression' || (node.type === 'UnaryExpression' && node.operator === 'delete')))
        || (target && node.type === 'ParenthesizedExpression')
      // 解构赋值的左侧是模式，不是读取；保留模拟器已有的 JS 扩展语法。
      if (!writeTarget || (child.type !== 'ObjectPattern' && child.type !== 'ArrayPattern')) {
        const before = edits.length
        visit(child, writeTarget)
        if (edits.length !== before && node.type === 'NewExpression' && key === 'callee') {
          // new 的目标仍是读取结果，不能把类型读取 helper 变成 new 的目标。
          edits.push({ start: child.start, end: child.start, content: ' (' }, { start: child.end, end: child.end, content: ')' })
        }
      }
    }
  }
  visit(root, false)
  if (!tagName) {
    return source
  }
  // 在当前模块的 JS realm 内分类；instanceof 无法识别从视图层或 getDate/getRegExp 传入的值。
  return `${applySourceEdits(source, edits)}\nfunction ${tagName}(value) {
    if (value === null || value === void 0) return value.constructor;
    switch (typeof value) {
      case 'string': return 'String';
      case 'number': return 'Number';
      case 'boolean': return 'Boolean';
      case 'function': return 'Function';
    }
    switch (({}).toString.call(value)) {
      case '[object Array]': return 'Array';
      case '[object Date]': return 'Date';
      case '[object RegExp]': return 'RegExp';
      default: return 'Object';
    }
  }`
}
