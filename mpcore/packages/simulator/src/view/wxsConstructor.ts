import type { SourceEdit, SyntaxNode } from '../runtime/moduleSyntax/ast'
import { parse } from '@babel/parser'
import { applySourceEdits, childNodes, createUniqueName, isSyntaxNode } from '../runtime/moduleSyntax/ast'

type MemberUse = 'read' | 'target' | 'call' | 'optional-call'

function memberUse(parent: SyntaxNode, key: string, use: MemberUse): MemberUse {
  if (parent.type === 'ParenthesizedExpression') {
    return use
  }
  if ((key === 'left' && (parent.type === 'AssignmentExpression' || parent.type === 'ForInStatement' || parent.type === 'ForOfStatement'))
    || (key === 'argument' && (parent.type === 'UpdateExpression' || (parent.type === 'UnaryExpression' && parent.operator === 'delete')))) {
    return 'target'
  }
  if (use === 'target' && (
    (parent.type === 'ArrayPattern' && key === 'elements')
    || (parent.type === 'ObjectPattern' && key === 'properties')
    || (parent.type === 'ObjectProperty' && key === 'value')
    || (parent.type === 'AssignmentPattern' && key === 'left')
    || (parent.type === 'RestElement' && key === 'argument')
  )) {
    return 'target'
  }
  if ((parent.type === 'CallExpression' && key === 'callee') || (parent.type === 'TaggedTemplateExpression' && key === 'tag')) {
    return 'call'
  }
  if (parent.type === 'OptionalCallExpression' && key === 'callee') {
    return parent.optional ? 'optional-call' : 'call'
  }
  return 'read'
}

/** 改写 WXS 的 constructor 读取，不修改原型或向模块注入宿主函数。 */
export function transformWxsConstructorReads(source: string) {
  if (!source.includes('[') && !source.includes('constructor') && !source.includes('\\')) {
    return source
  }
  const program = parse(source, {
    sourceType: 'commonjs',
    createParenthesizedExpressions: true,
  }).program
  const root = program as unknown as SyntaxNode
  const edits: SourceEdit[] = []
  let uniqueName: (() => string) | undefined
  let tagName: string | undefined
  let readName: string | undefined
  let hasComputedCall = false

  function rewriteMember(node: SyntaxNode, object: SyntaxNode, property: SyntaxNode, use: MemberUse) {
    let key = property
    while (key.type === 'ParenthesizedExpression' && isSyntaxNode(key.expression)) {
      key = key.expression
    }
    const staticTag = node.computed ? key.type === 'StringLiteral' && key.value === 'constructor' : key.name === 'constructor'
    if (!staticTag && (!node.computed || key.type === 'StringLiteral' || key.type === 'NumericLiteral' || key.type === 'BigIntLiteral' || key.type === 'BooleanLiteral' || key.type === 'NullLiteral')) {
      return
    }
    uniqueName ??= createUniqueName(root)
    tagName ??= uniqueName()
    if (staticTag) {
      edits.push(
        { start: node.start, end: node.start, content: ` ${tagName}(` },
        { start: object.end, end: node.end, content: ')' },
      )
    }
    else {
      readName ??= uniqueName()
      const call = use === 'call' || use === 'optional-call'
      hasComputedCall ||= call
      edits.push(
        { start: node.start, end: node.start, content: ` ${readName}(` },
        { start: object.end, end: property.start, content: ', (' },
        { start: property.end, end: node.end, content: call ? `), '${use}')` : '))' },
      )
    }
  }

  function visit(node: SyntaxNode, use: MemberUse) {
    for (const { key, node: child } of childNodes(node)) {
      const before = edits.length
      visit(child, memberUse(node, key, use))
      if (edits.length !== before && node.type === 'NewExpression' && key === 'callee') {
        // new 的目标仍是读取结果，不能把类型读取 helper 变成 new 的目标。
        edits.push({ start: child.start, end: child.start, content: ' (' }, { start: child.end, end: child.end, content: ')' })
      }
    }
    // 同一起点的成员链先处理内层，让外层 helper 最后插入在最前面。
    if (node.type === 'MemberExpression' && use !== 'target' && isSyntaxNode(node.object) && node.object.type !== 'Super' && isSyntaxNode(node.property)) {
      rewriteMember(node, node.object, node.property, use)
    }
  }
  visit(root, 'read')
  if (!tagName) {
    return source
  }
  if (readName) {
    // 仅在模块内捕获本 realm 的内建方法，不把它们传到 WXS 的数据或调用参数中。
    const apply = hasComputedCall ? ', (function () {}).call.bind((function () {}).apply)' : ''
    // 先读取成员（包括 getter），再求值调用参数；只给直接调用保留原接收者。
    const call = hasComputedCall
      ? `if (mode && !(mode === 'optional-call' && (member === null || member === void 0))) {
          return (...args) => apply(member, value, args);
        }`
      : ''
    const start = program.directives.at(-1)?.end ?? program.interpreter?.end ?? 0
    edits.push({
      start,
      end: start,
      content: `\nconst ${readName} = ((symbols${hasComputedCall ? ', apply' : ''}) => (value, key${hasComputedCall ? ', mode' : ''}) => {
        if (value === null || value === void 0) return value[key];
        if (key !== null && (typeof key === 'object' || typeof key === 'function')) {
          // 借助计算属性执行一次 ToPropertyKey；保留 Symbol，不重复触发自定义转换。
          const property = { __proto__: null, [key]: null };
          let normalized;
          for (const name in property) normalized = name;
          key = normalized === void 0 ? symbols(property)[0] : normalized;
        }
        const member = key === 'constructor' ? ${tagName}(value) : value[key];
        ${call}
        return member;
      })(({}).constructor.getOwnPropertySymbols${apply});\n`,
    })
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
