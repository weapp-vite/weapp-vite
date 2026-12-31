import type { File } from '@weapp-vite/ast/babelTypes'
import type { CompilerContext } from '../../context'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse, traverse } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { normalizeSourceId } from '../../moduleGraph/traversal'

export type ReactEntryType = 'app' | 'page'

/** 与 `@weapp-vite/react` root 的渲染模式对应。 */
export type ReactRootRenderMode = 'static-bindings' | 'tree'

const REACT_RUNTIME_MODULE_ID = '@weapp-vite/react'
const ENTRY_COMPONENT_NAME = '__weappViteReactEntry'
const REGISTER_FUNCTION_NAME = '__weappViteRegisterReactEntry'
const NATIVE_REGISTER_NAMES = new Set(['App', 'Component', 'Page'])

type DefaultExport
  /** 已有本地名称，直接引用。 */
  = | { kind: 'local', name: string }
    /** `export { default } from` 形式，需要补充本地导入。 */
    | { kind: 'reexport', imported: string, source: string }
    /** 匿名函数、类或表达式，需要命名后再导出。 */
    | { kind: 'expression', start: number, end: number }

function readModuleName(node: t.Identifier | t.StringLiteral) {
  return t.isIdentifier(node) ? node.name : node.value
}

function findDefaultExport(ast: File): DefaultExport | undefined {
  for (const statement of ast.program.body) {
    if (t.isExportDefaultDeclaration(statement)) {
      const { declaration } = statement
      if (t.isTSInterfaceDeclaration(declaration)) {
        continue
      }
      if ((t.isFunctionDeclaration(declaration) || t.isClassDeclaration(declaration)) && declaration.id) {
        return { kind: 'local', name: declaration.id.name }
      }
      return { end: statement.end!, kind: 'expression', start: statement.start! }
    }
    if (!t.isExportNamedDeclaration(statement) || statement.exportKind === 'type') {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (!t.isExportSpecifier(specifier) || specifier.exportKind === 'type' || readModuleName(specifier.exported) !== 'default') {
        continue
      }
      return statement.source
        ? { imported: readModuleName(specifier.local), kind: 'reexport', source: statement.source.value }
        : { kind: 'local', name: readModuleName(specifier.local) }
    }
  }
  return undefined
}

/** 入口已经手写原生注册时保留原有行为；同名的本地组件不算原生注册函数。 */
function callsNativeRegister(ast: File) {
  let called = false
  traverse(ast, {
    Program(path) {
      called = path.node.body.some(statement => t.isExpressionStatement(statement)
        && t.isCallExpression(statement.expression)
        && t.isIdentifier(statement.expression.callee)
        && NATIVE_REGISTER_NAMES.has(statement.expression.callee.name)
        && !path.scope.hasBinding(statement.expression.callee.name, true))
      path.stop()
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

/** 在入口模块末尾注册默认导出的组件，保留原有导出和源码行号。 */
export function injectReactEntryRegistration(
  code: string,
  entry: { type: 'app' } | { type: 'page', renderMode: ReactRootRenderMode },
) {
  const component = findDefaultExport(parse(code, BABEL_TS_MODULE_PARSER_OPTIONS) as File)!
  const registerName = entry.type === 'app' ? 'registerReactApp' : 'registerReactPage'
  const appended = [`import { ${registerName} as ${REGISTER_FUNCTION_NAME} } from '${REACT_RUNTIME_MODULE_ID}'`]
  let body = code
  let name = ENTRY_COMPONENT_NAME
  if (component.kind === 'local') {
    name = component.name
  }
  else if (component.kind === 'reexport') {
    appended.push(`import { ${component.imported} as ${name} } from ${JSON.stringify(component.source)}`)
  }
  else {
    const statement = code.slice(component.start, component.end).replace(/^export\s+default\b/, `const ${name} =`)
    body = `${code.slice(0, component.start)}${statement};${code.slice(component.end)}`
    appended.push(`export default ${name}`)
  }
  const args = entry.type === 'app' ? name : `${name}, { renderMode: '${entry.renderMode}' }`
  return `${body}\n${appended.join('\n')}\n${REGISTER_FUNCTION_NAME}(${args})\n`
}
