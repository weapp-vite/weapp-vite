import type { Expression, JSXChild, JSXElement, JSXElementName, JSXFragment, Node } from 'oxc-parser'
import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import type { JsxReplacement } from './vueJsxEmit'
import type { JsxCode, JsxEmitContext } from './vueJsxProps'
import { isHTMLTag, isSVGTag } from '@vue/shared'
import { decodeHTMLStrict } from 'entities'
import MagicString from 'magic-string'
import { parseSync } from 'oxc-parser'
import { ScopeTracker, walk } from 'oxc-walker'
import { isBuiltinComponent } from '../../auto-import-components/builtin'
import { resolveWevuInternalImportModuleId } from '../../constants'
import { composeSourceMaps } from '../../utils/sourcemap'
import { resolveJsxProps } from './resolveJsxProps'
import { emitJsx } from './vueJsxEmit'
import { compileJsxProps } from './vueJsxProps'

export interface VueJsxTransformOptions {
  enableObjectSlots?: boolean
  mergeProps?: boolean
  optimize?: boolean
  resolveType?: boolean
  transformOn?: boolean
}

const NEWLINE = /\r\n?|\n/
const TABS = /\t/g
const FRAGMENT = /^_?Fragment\d*$/

function jsxText(value: string) {
  const lines = value.split(NEWLINE)
  const text: string[] = []
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!.replace(TABS, ' ')
    if (i > 0) {
      line = line.trimStart()
    }
    if (i < lines.length - 1) {
      line = line.trimEnd()
    }
    if (line) {
      text.push(line)
    }
  }
  return decodeHTMLStrict(text.join(' '))
}

function resolveTag(name: JSXElementName | undefined, scope: ScopeTracker, ctx: JsxEmitContext) {
  if (!name || (name.type === 'JSXIdentifier' && name.name === 'Fragment' && !scope.isDeclared('Fragment'))) {
    return { tag: ctx.helper('Fragment'), component: false }
  }
  if (name.type === 'JSXNamespacedName') {
    throw new SyntaxError(`${ctx.filename}: JSX namespaced tags are not supported`)
  }
  const id = name.type === 'JSXMemberExpression' ? name.property.name : name.name
  if (name.type === 'JSXIdentifier' && (isBuiltinComponent(id) || isHTMLTag(id) || isSVGTag(id))) {
    return { tag: JSON.stringify(id), component: false }
  }
  const tag = name.type === 'JSXMemberExpression' || scope.isDeclared(id)
    ? name
    : `${ctx.helper('resolveComponent')}(${JSON.stringify(id)})`
  return { tag, component: id !== 'KeepAlive' && !FRAGMENT.test(id) }
}

function unwrapSlot(value: Expression) {
  while (value.type === 'ParenthesizedExpression' || value.type === 'TSAsExpression' || value.type === 'TSSatisfiesExpression' || value.type === 'TSNonNullExpression') {
    value = value.expression
  }
  return value
}

function compileChildren(children: JSXChild[], component: boolean, slots: JsxCode | undefined, text: Expression | string | undefined, ctx: JsxEmitContext, assigned?: string): JsxCode {
  const values: Array<Expression | string | JsxCode[]> = []
  if (text) {
    values.push(text)
  }
  else {
    for (const child of children) {
      if (child.type === 'JSXText') {
        const value = jsxText(child.value)
        if (value) {
          values.push(`${ctx.helper('createTextVNode')}(${JSON.stringify(value)})`)
        }
      }
      else if (child.type === 'JSXExpressionContainer') {
        if (child.expression.type !== 'JSXEmptyExpression') {
          values.push(child.expression)
        }
      }
      else if (child.type === 'JSXSpreadChild') {
        values.push(['...', child.expression])
      }
      else {
        values.push(child)
      }
    }
  }
  if (!values.length) {
    return slots ?? 'null'
  }
  const child = component && values.length === 1 && !slots ? values[0] : undefined
  const stable = ctx.options.optimize === false ? '' : ', _: 1'
  if (child && typeof child === 'object' && !Array.isArray(child)) {
    const expression = unwrapSlot(child)
    switch (expression.type) {
      case 'ObjectExpression': return stable ? ['{ ...', child, stable, ' }'] : child
      case 'ArrowFunctionExpression':
      case 'FunctionExpression': return ['{ default: ', child, ' }']
      case 'Identifier':
        if (ctx.options.enableObjectSlots !== false) {
          // 普通值在 slot 调用时读取；若当前赋值即将覆盖它，必须捕获赋值前的值。
          const fallback = expression.name === assigned ? '' : [', () => [', child, ']']
          return [`${ctx.helper('isSlot')}(`, child, fallback, ')']
        }
        break
      case 'MemberExpression':
        // 只有显式 slots 容器需要转发具名插槽。普通成员（含 getter）仍在 slot 调用时求值。
        if (expression.computed || expression.property.type !== 'Identifier' || !['slots', '$slots'].includes(expression.property.name)) {
          break
        }
        // fall through
      case 'CallExpression':
        if (ctx.options.enableObjectSlots !== false) {
          return [`${ctx.helper('isSlot')}(`, child, ')']
        }
    }
  }
  const list: JsxCode[] = ['[']
  let capture: Expression | undefined
  for (const value of values) {
    if (list.length > 1) {
      list.push(', ')
    }
    if (component && assigned && typeof value === 'object' && !Array.isArray(value)) {
      const expression = unwrapSlot(value)
      if (expression.type === 'Identifier' && expression.name === assigned) {
        capture = value
        list.push(ctx.slotParam)
        continue
      }
    }
    list.push(value)
  }
  list.push(']')
  if (!component) {
    return list
  }
  const fallback: JsxCode = capture ? [`((${ctx.slotParam}) => () => `, list, ')(', capture, ')'] : ['() => ', list]
  return ['{ default: ', fallback, slots ? [', ...', slots] : '', stable, ' }']
}

function lowerElement(node: JSXElement | JSXFragment, parent: Node | null, scope: ScopeTracker, ctx: JsxEmitContext): JsxCode {
  const opening = node.type === 'JSXElement' ? node.openingElement : undefined
  const { tag, component } = resolveTag(opening?.name, scope, ctx)
  const { props, directives, condition, slots, text, flags } = compileJsxProps(opening, component, ctx)
  const assigned = parent?.type === 'AssignmentExpression' && parent.left.type === 'Identifier' ? parent.left.name : undefined
  const children = compileChildren(node.children, component, slots, text, ctx, assigned)
  let code: JsxCode = [`${ctx.helper('createVNode')}(`, tag, ', ', props, ', ', children, flags, ')']
  if (directives.length) {
    code = [`${ctx.helper('withDirectives')}(`, code, ', [', directives, '])']
  }
  if (condition) {
    code = ['((', condition, ') ? ', code, ' : null)']
  }
  return parent?.type === 'NewExpression' && parent.callee === node ? ['(', code, ')'] : code
}

/** 只转换静态模板提取后剩余的 JSX；保留 TS 和用户表达式，交给后续脚本阶段处理。 */
export function transformVueJsxScript(source: string, filename: string, sourceMaps = true, options: VueJsxTransformOptions = {}) {
  // 类型推导可能在 v-slots 等会被移动的表达式中插入选项，必须先完成并重新确定 JSX 区间。
  let propsMap: EncodedSourceMapLike | undefined
  if (options.resolveType) {
    const typed = new MagicString(source)
    resolveJsxProps(source, filename, typed)
    if (typed.hasChanged()) {
      source = typed.toString()
      if (sourceMaps) {
        propsMap = typed.generateMap({ hires: true, source: filename, includeContent: true })
      }
    }
  }
  if (!source.includes('<')) {
    const map = sourceMaps ? propsMap ?? new MagicString(source).generateMap({ hires: true, source: filename, includeContent: true }) : null
    return { code: source, map }
  }
  // TSX 语法禁止无括号的 JSX 成员访问等表达式；纯 JSX 可以完整解析时才接受第二次解析。
  let parsed = parseSync(filename, source, { lang: 'tsx', sourceType: 'module' })
  const error = parsed.errors[0]
  if (error) {
    parsed = parseSync(filename, source, { lang: 'jsx', sourceType: 'module' })
    if (parsed.errors.length) {
      throw new SyntaxError(`${filename}: ${error.message}`)
    }
  }
  const names = new Set<string>()
  const scope = new ScopeTracker({ preserveExitedScopes: true })
  // 先收集整个词法作用域，支持后声明的组件，并避免生成的导入被局部变量遮蔽。
  walk(parsed.program, {
    scopeTracker: scope,
    enter(node) {
      if (node.type === 'Identifier' || node.type === 'JSXIdentifier') {
        names.add(node.name)
      }
    },
  })
  scope.freeze()
  function freeName(name: string) {
    while (names.has(name)) {
      name = `_${name}`
    }
    return name
  }
  const helpers = new Map<string, string>()
  function helper(name: string) {
    const existing = helpers.get(name)
    if (existing) {
      return existing
    }
    const local = freeName(`_${name}`)
    helpers.set(name, local)
    return local
  }
  const ctx = { filename, options, helper, eventParam: freeName('$event'), slotParam: freeName('_slotValue') }
  const replacements: JsxReplacement[] = []
  walk(parsed.program, {
    scopeTracker: scope,
    leave(node, parent) {
      if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
        let first = replacements.length
        while (first && replacements[first - 1]!.start >= node.start) {
          first--
        }
        const children = replacements.splice(first)
        const code = lowerElement(node, parent, scope, ctx)
        replacements.push({ start: node.start, end: node.end, children, code })
      }
    },
  })
  const slot = helpers.get('isSlot')
  const imports: string[] = []
  let preamble = ''
  if (slot) {
    preamble += `function ${slot}(s, fallback) { if (typeof s === 'function') return { default: s }; return Object.prototype.toString.call(s) === '[object Object]' && !${helper('isVNode')}(s) ? s : { default: fallback || (() => [s]) } }\n`
  }
  for (const [name, local] of helpers) {
    if (name === 'transformOn') {
      preamble += `import { transformOn as ${local} } from '${resolveWevuInternalImportModuleId(name)}';\n`
    }
    else if (name !== 'isSlot') {
      imports.push(`${name} as ${local}`)
    }
  }
  if (imports.length) {
    preamble += `import { ${imports.join(', ')} } from 'vue';\n`
  }
  let insertAt = parsed.program.hashbang?.end ?? 0
  for (const statement of parsed.program.body) {
    if (statement.type !== 'ExpressionStatement' || statement.directive == null) {
      break
    }
    insertAt = statement.end
  }
  const { code, map } = emitJsx(source, filename, sourceMaps, replacements, insertAt && preamble ? `\n${preamble}` : preamble, insertAt)
  return { code, map: composeSourceMaps(map, propsMap) }
}
