import type { File } from '@weapp-vite/ast/babelTypes'
import { getRenderPropertyFromComponentOptions, resolveRenderExpressionFromComponentOptions } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse } from '../../../utils/babel'
import { unwrapTypeLikeExpression } from '../../vue/transform/scriptComponent'
import { resolveJsxFunctionOptions } from '../resolveJsxProps'
import { functionReturn, resolveSetupRender } from './setupBindings'

type EntryFunction = t.FunctionDeclaration | t.FunctionExpression | t.ArrowFunctionExpression

function hasJsx(value: t.Expression | undefined | null) {
  return t.traverseFast(value, (node) => {
    if (t.isJSXElement(node) || t.isJSXFragment(node)) {
      return t.traverseFast.stop
    }
  })
}

function inferredOptions(ast: File, fn: EntryFunction, source?: string, filename?: string) {
  if (!source || !filename || fn.start == null || !fn.params.some((param) => {
    const binding = t.isAssignmentPattern(param) ? param.left : param
    return 'typeAnnotation' in binding && binding.typeAnnotation
  })) {
    return
  }
  const text = resolveJsxFunctionOptions(source, filename, fn.start, ast)
  if (text) {
    const parsed = babelParse(`(${text})`, BABEL_TS_MODULE_PARSER_OPTIONS).program.body[0]
    if (t.isExpressionStatement(parsed) && t.isObjectExpression(parsed.expression)) {
      return t.removePropertiesDeep(parsed.expression)
    }
  }
}

function createFunctionOptions(ast: File, fn: EntryFunction, options?: t.Expression, source?: string, filename?: string) {
  const returned = functionReturn(fn.body)
  if (!returned || fn.async || fn.generator) {
    return
  }
  const value = returned.value
  const closure = t.isArrowFunctionExpression(value) || t.isFunctionExpression(value)
  if (!hasJsx(closure ? functionReturn(value.body)?.value : value)) {
    return
  }
  // 具名函数仍可能被同文件调用或导出。只复制将要改写的返回路径，保留原始位置。
  const render = closure ? value : t.arrowFunctionExpression([], value)
  const body = t.isBlockStatement(fn.body)
    ? { ...fn.body, body: fn.body.body.map(statement => statement === returned.statement ? { ...statement, argument: render } : statement) }
    : t.blockStatement([t.returnStatement(render)])
  const setup = t.objectMethod('method', t.identifier('setup'), fn.params, body)
  const extra = options ?? inferredOptions(ast, fn, source, filename)
  const properties = t.isObjectExpression(extra) ? extra.properties : extra ? [t.spreadElement(extra)] : []
  return t.objectExpression([...properties, setup])
}

/** 只跟随模块级默认导出；具名 JSX 工具、嵌套同名声明和其它组件不是宿主入口。 */
export function normalizeJsxEntry(ast: File, source?: string, filename?: string): boolean {
  if (source != null && !source.includes('<')) {
    return false
  }
  const body = ast.program.body
  const bindings = new Map<string, t.FunctionDeclaration | t.VariableDeclarator>()
  const aliases = new Set(['defineComponent', '_defineComponent'])
  const namespaces = new Set<string>()
  let direct: t.ExportDefaultDeclaration | undefined
  let named: t.ExportNamedDeclaration | undefined
  let specifier: t.ExportSpecifier | undefined
  for (const statement of body) {
    if (t.isExportDefaultDeclaration(statement)) {
      direct = statement
    }
    if (t.isExportNamedDeclaration(statement) && !statement.source && statement.exportKind !== 'type') {
      for (const item of statement.specifiers) {
        if (t.isExportSpecifier(item) && item.exportKind !== 'type' && (t.isIdentifier(item.exported, { name: 'default' }) || t.isStringLiteral(item.exported, { value: 'default' }))) {
          named = statement
          specifier = item
        }
      }
    }
    if (t.isImportDeclaration(statement) && statement.importKind !== 'type') {
      const vue = statement.source.value === 'vue' || statement.source.value === 'wevu'
      for (const item of statement.specifiers) {
        if (t.isImportSpecifier(item) && item.importKind === 'type') {
          continue
        }
        aliases.delete(item.local.name)
        if (vue && t.isImportSpecifier(item) && t.isIdentifier(item.imported, { name: 'defineComponent' })) {
          aliases.add(item.local.name)
        }
        else if (vue && t.isImportNamespaceSpecifier(item)) {
          namespaces.add(item.local.name)
        }
      }
    }
    const declaration = t.isExportNamedDeclaration(statement) ? statement.declaration : statement
    if ((t.isFunctionDeclaration(declaration) || t.isClassDeclaration(declaration)) && declaration.id) {
      aliases.delete(declaration.id.name)
      if (t.isFunctionDeclaration(declaration)) {
        bindings.set(declaration.id.name, declaration)
      }
    }
    if (t.isVariableDeclaration(declaration)) {
      for (const item of declaration.declarations) {
        if (t.isIdentifier(item.id)) {
          aliases.delete(item.id.name)
          bindings.set(item.id.name, item)
        }
      }
    }
  }

  const exported = direct?.declaration ?? specifier?.local
  if (!exported || (!t.isFunctionDeclaration(exported) && !t.isExpression(exported))) {
    return false
  }
  function resolve(node: t.Expression | t.FunctionDeclaration) {
    if (t.isFunctionDeclaration(node)) {
      return node
    }
    const value = unwrapTypeLikeExpression(node)
    if (!t.isIdentifier(value)) {
      return value
    }
    const binding = bindings.get(value.name)
    return t.isVariableDeclarator(binding) && binding.init ? unwrapTypeLikeExpression(binding.init) : binding
  }
  const entry = resolve(exported)
  const call = t.isCallExpression(entry) ? entry : undefined
  if (call) {
    const callee = call.callee
    const known = (t.isIdentifier(callee) && aliases.has(callee.name))
      || (t.isMemberExpression(callee) && !callee.computed && t.isIdentifier(callee.object) && namespaces.has(callee.object.name) && t.isIdentifier(callee.property, { name: 'defineComponent' }))
    if (!known || !t.isExpression(call.arguments[0])) {
      return false
    }
  }
  const value = call && t.isExpression(call.arguments[0]) ? resolve(call.arguments[0]) : entry
  let options: t.ObjectExpression | undefined
  if (t.isArrowFunctionExpression(value) || t.isFunctionExpression(value) || t.isFunctionDeclaration(value)) {
    const extra = call?.arguments[1]
    options = createFunctionOptions(ast, value, t.isExpression(extra) ? unwrapTypeLikeExpression(extra) : undefined, call ? undefined : source, filename)
  }
  else if (t.isObjectExpression(value)) {
    const render = getRenderPropertyFromComponentOptions(value)
    const wrapped = t.isObjectProperty(render) && t.isExpression(render.value) ? unwrapTypeLikeExpression(render.value) : undefined
    const expression = wrapped && (t.isFunctionExpression(wrapped) || t.isArrowFunctionExpression(wrapped))
      ? functionReturn(wrapped.body)?.value
      : resolveRenderExpressionFromComponentOptions(value) ?? resolveSetupRender(value)?.expression
    if (!hasJsx(expression)) {
      return false
    }
    if (wrapped && t.isObjectProperty(render)) {
      render.value = wrapped
    }
    options = value
  }
  if (!options) {
    return false
  }

  let result: t.Expression = options
  const local = t.isExpression(exported) ? unwrapTypeLikeExpression(exported) : undefined
  if (t.isIdentifier(local) && (call || t.isObjectExpression(entry))) {
    const binding = bindings.get(local.name)
    if (t.isVariableDeclarator(binding)) {
      binding.init = options
      result = local
    }
  }
  if (direct) {
    if (t.isFunctionDeclaration(exported) && exported.id) {
      const id = exported.id
      const referenced = t.traverseFast(ast, (node) => {
        if (node !== id && (t.isIdentifier(node, { name: id.name }) || t.isJSXIdentifier(node, { name: id.name }))) {
          return t.traverseFast.stop
        }
      })
      if (referenced) {
        body.splice(body.indexOf(direct), 0, exported)
      }
    }
    direct.declaration = result
  }
  else if (named && specifier) {
    named.specifiers.splice(named.specifiers.indexOf(specifier), 1)
    if (!named.specifiers.length) {
      body.splice(body.indexOf(named), 1)
    }
    // export { X as default } 可位于 const X 之前，不能在原处生成会提前读取 X 的语句。
    body.push(t.exportDefaultDeclaration(result))
  }
  return true
}
