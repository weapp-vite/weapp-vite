import type { NodePath, Scope } from '@weapp-vite/ast/babelTraverse'
import type { File } from '@weapp-vite/ast/babelTypes'
import type { CompilerContext } from '../../context'
import type { ReactPageEvent } from './pageEvents'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse, traverse } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { normalizeSourceId } from '../../moduleGraph/traversal'

export type ReactEntryType = 'app' | 'page'

/** 与 `@weapp-vite/react` root 的渲染模式对应。 */
export type ReactRootRenderMode = 'static-bindings' | 'tree'

export const REACT_RUNTIME_MODULE_ID = '@weapp-vite/react'
const ENTRY_COMPONENT_NAME = '__weappViteReactEntry'
const REGISTER_FUNCTION_NAME = '__weappViteRegisterReactEntry'
const NATIVE_REGISTER_NAMES = new Set(['App', 'Component', 'Page'])

type DefaultExport
  /** 已有本地名称，直接引用。 */
  = | { kind: 'local', name: string }
    /** `export { default } from` 形式，需要补充本地导入。 */
    | { kind: 'reexport', imported: t.ExportSpecifier['local'], source: string }
    /** 匿名函数、类或表达式，需要命名后再导出。 */
    | { kind: 'expression', node: t.ExportDefaultDeclaration }

function readModuleName(node: t.Identifier | t.StringLiteral) {
  return t.isIdentifier(node) ? node.name : node.value
}

function findDefaultExport(ast: File): DefaultExport | undefined {
  for (const statement of ast.program.body) {
    if (t.isExportDefaultDeclaration(statement)) {
      const { declaration } = statement
      // 接口和函数重载签名没有运行时值。
      if (t.isTSInterfaceDeclaration(declaration) || t.isTSDeclareFunction(declaration)) {
        continue
      }
      if ((t.isFunctionDeclaration(declaration) || t.isClassDeclaration(declaration)) && declaration.id) {
        return { kind: 'local', name: declaration.id.name }
      }
      return { kind: 'expression', node: statement }
    }
    if (!t.isExportNamedDeclaration(statement) || statement.exportKind === 'type') {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (!t.isExportSpecifier(specifier) || specifier.exportKind === 'type' || readModuleName(specifier.exported) !== 'default') {
        continue
      }
      return statement.source
        ? { imported: specifier.local, kind: 'reexport', source: statement.source.value }
        : { kind: 'local', name: readModuleName(specifier.local) }
    }
  }
  return undefined
}

function unwrapTypeScriptExpression(node: t.Node): t.Node {
  return t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isTSNonNullExpression(node) || t.isTSTypeAssertion(node)
    ? unwrapTypeScriptExpression(node.expression)
    : node
}

/** `declare` 声明和类型导入编译后会消失，调用的仍是宿主的全局函数。 */
function hasRuntimeBinding(scope: Scope, name: string) {
  const binding = scope.getBinding(name)
  if (!binding) {
    return false
  }
  const { node, parent } = binding.path
  const ambient = t.isVariableDeclaration(parent) && parent.declare
  const typeImport = (t.isImportDeclaration(parent) && parent.importKind === 'type') || (t.isImportSpecifier(node) && node.importKind === 'type')
  return !ambient && !typeImport
}

/** 模块求值时会直接执行的原生注册视为手写入口；函数体内的调用和同名的本地绑定不算。 */
function callsNativeRegister(ast: File) {
  let called = false
  function visitCall(path: NodePath<t.CallExpression> | NodePath<t.OptionalCallExpression>) {
    const callee = unwrapTypeScriptExpression(path.node.callee)
    if (t.isIdentifier(callee) && NATIVE_REGISTER_NAMES.has(callee.name) && !hasRuntimeBinding(path.scope, callee.name)) {
      called = true
      path.stop()
    }
  }
  traverse(ast, {
    CallExpression: visitCall,
    OptionalCallExpression: visitCall,
    Function(path) {
      path.skip()
    },
  })
  return called
}

/** 判断源码是否为需要自动注册的 App 或页面入口；手写入口和普通模块返回 `undefined`。 */
export function resolveReactEntryType(ctx: CompilerContext, source: string, id: string): ReactEntryType | undefined {
  const cleanId = id.split('?', 1)[0]!
  const entryName = ctx.configService.relativeAbsoluteSrcRoot(cleanId).replace(/\.(?:jsx|tsx)$/, '')
  const entry = ctx.runtimeState?.build?.hmr?.entriesMap.get(entryName)
  if ((entry?.type !== 'app' && entry?.type !== 'page') || !entry.path || normalizeSourceId(entry.path) !== normalizeSourceId(cleanId)) {
    return undefined
  }
  const ast = parse(source, BABEL_TS_MODULE_PARSER_OPTIONS) as File
  return findDefaultExport(ast) && !callsNativeRegister(ast) ? entry.type : undefined
}

function createUniqueName(code: string, name: string): string {
  return code.includes(name) ? createUniqueName(code, `${name}_`) : name
}

/** 在入口模块末尾注册默认导出的组件，保留原有导出和源码行号。 */
export function injectReactEntryRegistration(
  code: string,
  entry: { type: 'app' } | { type: 'page', events: readonly ReactPageEvent[], renderMode: ReactRootRenderMode },
) {
  const component = findDefaultExport(parse(code, BABEL_TS_MODULE_PARSER_OPTIONS) as File)!
  const registerName = entry.type === 'app' ? 'registerReactApp' : 'registerReactPage'
  const localRegisterName = createUniqueName(code, REGISTER_FUNCTION_NAME)
  const appended = [`import { ${registerName} as ${localRegisterName} } from '${REACT_RUNTIME_MODULE_ID}'`]
  let body = code
  let name = createUniqueName(code, ENTRY_COMPONENT_NAME)
  if (component.kind === 'local') {
    name = component.name
  }
  else if (component.kind === 'reexport') {
    // 字符串形式的导出名需要保留引号和转义。
    const imported = code.slice(component.imported.start!, component.imported.end!)
    appended.push(`import { ${imported} as ${name} } from ${JSON.stringify(component.source)}`)
  }
  else {
    const { declaration, end, start } = component.node
    // 声明的位置不含外层括号和注释；其余部分只保留换行，使后续源码行号不变。
    const lineBreaks = (from: number, to: number) => code.slice(from, to).replace(/[^\n]/g, '')
    const expression = `(${lineBreaks(start!, declaration.start!)}${code.slice(declaration.start!, declaration.end!)}${lineBreaks(declaration.end!, end!)})`
    body = `${code.slice(0, start!)}const ${name} = ${expression};${code.slice(end!)}`
    appended.push(`export default ${name}`)
  }
  const args = [name]
  if (entry.type === 'page') {
    const events = entry.events.length > 0 ? `, events: ${JSON.stringify(entry.events)}` : ''
    args.push(`{ renderMode: '${entry.renderMode}'${events} }`)
  }
  return `${body}\n${appended.join('\n')}\n${localRegisterName}(${args.join(', ')})\n`
}
