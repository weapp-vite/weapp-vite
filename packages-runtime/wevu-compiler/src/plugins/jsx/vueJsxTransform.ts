import type { JSXChild, JSXElement, JSXElementName, JSXFragment, Span } from 'oxc-parser'
import type { EncodedSourceMapLike } from '../../utils/sourcemap'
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

function compileChildren(children: JSXChild[], component: boolean, slots: JsxCode | undefined, text: JsxCode | undefined, ctx: JsxEmitContext): JsxCode {
  const values: JsxCode[] = []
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
  const list: JsxCode[] = ['[']
  for (const value of values) {
    if (list.length > 1) {
      list.push(', ')
    }
    list.push(value)
  }
  list.push(']')
  if (!component) {
    return list
  }
  const child = values.length === 1 && !slots ? values[0] : undefined
  const stable = ctx.options.optimize === false ? '' : ', _: 1'
  if (child && typeof child === 'object' && !Array.isArray(child) && 'type' in child) {
    switch (child.type) {
      case 'ObjectExpression': return stable ? ['{ ...', child, stable, ' }'] : child
      case 'ArrowFunctionExpression':
      case 'FunctionExpression': return ['{ default: ', child, ' }']
      case 'Identifier':
      case 'MemberExpression':
      case 'CallExpression':
        if (ctx.options.enableObjectSlots !== false) {
          return [`${ctx.helper('isSlot')}(`, child, ')']
        }
    }
  }
  return ['{ default: () => ', list, slots ? [', ...', slots] : '', stable, ' }']
}

/** 保留原始表达式区间及其映射；仅复制因指令移位或复用而不能原位保留的片段。 */
function emit(output: MagicString, range: Span, code: JsxCode) {
  let cursor = range.start
  let pending = ''
  const edits: Array<[number, number, string]> = []
  function append(part: JsxCode) {
    if (typeof part === 'string') {
      pending += part
    }
    else if (Array.isArray(part)) {
      for (const item of part) {
        append(item)
      }
    }
    else if (part.start < cursor) {
      pending += output.slice(part.start, part.end)
    }
    else {
      edits.push([cursor, part.start, pending])
      cursor = part.end
      pending = ''
    }
  }
  append(code)
  edits.push([cursor, range.end, pending])
  for (const [start, end, value] of edits) {
    if (start === end) {
      output.appendLeft(start, value)
    }
    else {
      output.overwrite(start, end, value)
    }
  }
}

function lowerElement(node: JSXElement | JSXFragment, scope: ScopeTracker, ctx: JsxEmitContext, output: MagicString) {
  const opening = node.type === 'JSXElement' ? node.openingElement : undefined
  const { tag, component } = resolveTag(opening?.name, scope, ctx)
  const { props, directives, condition, slots, text, flags } = compileJsxProps(opening, component, ctx)
  const children = compileChildren(node.children, component, slots, text, ctx)
  let code: JsxCode = [`${ctx.helper('createVNode')}(`, tag, ', ', props, ', ', children, flags, ')']
  if (directives.length) {
    code = [`${ctx.helper('withDirectives')}(`, code, ', [', directives, '])']
  }
  if (condition) {
    code = ['((', condition, ') ? ', code, ' : null)']
  }
  emit(output, node, code)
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
    return { code: source, map: propsMap ?? null }
  }
  const parsed = parseSync(filename, source, { lang: 'tsx', sourceType: 'module' })
  const error = parsed.errors[0]
  if (error) {
    throw new SyntaxError(`${filename}: ${error.message}`)
  }
  const output = new MagicString(source)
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
  const ctx = { filename, options, helper, eventParam: freeName('$event') }
  walk(parsed.program, {
    scopeTracker: scope,
    leave(node) {
      if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
        lowerElement(node, scope, ctx, output)
      }
    },
  })
  const slot = helpers.get('isSlot')
  const imports: string[] = []
  let preamble = ''
  if (slot) {
    preamble += `function ${slot}(s) { if (typeof s === 'function') return { default: s }; return Object.prototype.toString.call(s) === '[object Object]' && !${helper('isVNode')}(s) ? s : { default: () => [s] } }\n`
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
  if (preamble) {
    const hashbang = parsed.program.hashbang
    output.appendLeft(hashbang ? hashbang.end + 1 : 0, preamble)
  }
  const map: EncodedSourceMapLike | null = sourceMaps ? output.generateMap({ hires: true, source: filename, includeContent: true }) : null
  return { code: output.toString(), map: composeSourceMaps(map, propsMap) }
}
