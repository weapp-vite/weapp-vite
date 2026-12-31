import type { NodePath } from '@weapp-vite/ast/babelTraverse'
import type { File } from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext, JsxModuleExport, JsxModuleResolver } from './types'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { unwrapTypeScriptExpression } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse, traverse } from '../../../utils/babel'

const EXTENSIONS = ['', '.tsx', '.jsx', '.ts', '.js'] as const
const SCRIPT_FILE = /\.[cm]?[jt]sx?$/i

type Value = t.Expression | t.FunctionDeclaration
interface Reference { name: string, source?: string }
type Binding = Value | Reference
interface Module {
  locals: Map<string, Binding>
  exports: Map<string, Binding>
  stars: string[]
  bindings: Set<string>
}
interface ImportedReference {
  localName: string
  members: string[]
  source: string
  importedName: string
  dynamic?: boolean
}

function unwrap(node: t.Expression) {
  let value = unwrapTypeScriptExpression(node)
  while (t.isTSSatisfiesExpression(value)) {
    value = unwrapTypeScriptExpression(value.expression)
  }
  return value
}

function referenceOf(expression: t.Expression) {
  let node = unwrap(expression)
  const members: string[] = []
  while (t.isMemberExpression(node) && t.isExpression(node.object)) {
    if (!node.computed && t.isIdentifier(node.property)) {
      members.unshift(node.property.name)
    }
    else if (node.computed && t.isStringLiteral(node.property)) {
      members.unshift(node.property.value)
    }
    else {
      return undefined
    }
    node = unwrap(node.object)
  }
  return t.isIdentifier(node) ? { localName: node.name, members } : undefined
}

export function importedReference(expression: t.Expression, context: JsxCompileContext): ImportedReference | undefined {
  const reference = referenceOf(expression)
  if (reference) {
    const binding = context.importedBindings?.get(reference.localName)
    return binding && !context.scopeStack.includes(reference.localName) ? { ...binding, ...reference } : undefined
  }
  // 动态索引无法选择静态导出，必须保留原成员访问，不能把模块名当作页面数据。
  let root = unwrap(expression)
  while (t.isMemberExpression(root) && t.isExpression(root.object)) {
    root = unwrap(root.object)
  }
  if (t.isIdentifier(root) && !context.scopeStack.includes(root.name)) {
    const binding = context.importedBindings?.get(root.name)
    return binding && { ...binding, localName: root.name, members: [], dynamic: true }
  }
}

function isMissingFile(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error
    && ['ENOENT', 'ENOTDIR', 'EISDIR'].includes(String(error.code)))
}

function exportName(node: t.Identifier | t.StringLiteral) {
  return t.isIdentifier(node) ? node.name : node.value
}

/** 导出表只保存绑定关系；全部声明收集完毕后才跟踪本地别名和跨模块转发。 */
function collectExports(ast: File) {
  const locals = new Map<string, Binding>()
  const exports = new Map<string, Binding>()
  const stars: string[] = []
  const bindings = new Set<string>()
  for (const statement of ast.program.body) {
    for (const name of Object.keys(t.getOuterBindingIdentifiers(statement))) {
      bindings.add(name)
    }
    if (t.isImportDeclaration(statement) && statement.importKind !== 'type') {
      for (const specifier of statement.specifiers) {
        if (t.isImportSpecifier(specifier) && specifier.importKind === 'type') {
          continue
        }
        const name = t.isImportSpecifier(specifier) ? exportName(specifier.imported) : t.isImportDefaultSpecifier(specifier) ? 'default' : '*'
        locals.set(specifier.local.name, { source: statement.source.value, name })
      }
      continue
    }
    if (t.isExportAllDeclaration(statement) && statement.exportKind !== 'type') {
      stars.push(statement.source.value)
      continue
    }
    const named = t.isExportNamedDeclaration(statement)
    const isDefault = t.isExportDefaultDeclaration(statement)
    const declaration = named || isDefault ? statement.declaration : statement
    if (isDefault && (t.isExpression(declaration) || t.isFunctionDeclaration(declaration))) {
      exports.set('default', declaration)
    }
    if (named && statement.exportKind !== 'type') {
      for (const specifier of statement.specifiers) {
        if (t.isExportSpecifier(specifier) && specifier.exportKind !== 'type') {
          exports.set(exportName(specifier.exported), { name: exportName(specifier.local), source: statement.source?.value })
        }
        else if (t.isExportNamespaceSpecifier(specifier)) {
          exports.set(exportName(specifier.exported), { name: '*', source: statement.source?.value })
        }
      }
    }
    if (t.isVariableDeclaration(declaration)) {
      for (const item of declaration.declarations) {
        if (declaration.kind === 'const' && t.isIdentifier(item.id) && item.init) {
          locals.set(item.id.name, item.init)
          if (named) {
            exports.set(item.id.name, { name: item.id.name })
          }
        }
      }
    }
    else if (t.isFunctionDeclaration(declaration) && declaration.id) {
      locals.set(declaration.id.name, declaration)
      if (named) {
        exports.set(declaration.id.name, declaration)
      }
    }
  }
  return { locals, exports, stars, bindings }
}

function followBinding(module: Module, name: string, members: string[]) {
  let binding = module.exports.get(name)
  const seen = new Set<string>()
  while (binding) {
    let reference: Reference
    if ('type' in binding) {
      if (t.isFunctionDeclaration(binding)) {
        return members.length ? undefined : binding
      }
      const expression = unwrap(binding)
      const alias = referenceOf(expression)
      if (!alias) {
        return members.length ? undefined : expression
      }
      reference = { name: alias.localName }
      members = alias.members.concat(members)
    }
    else {
      reference = binding
    }
    if (reference.source) {
      return { source: reference.source, name: reference.name, members }
    }
    if (seen.has(reference.name)) {
      return undefined
    }
    seen.add(reference.name)
    binding = module.locals.get(reference.name)
  }
}

/** 只内联不依赖模块词法作用域的值和单返回值工厂。其他情况保留原导入与调用。 */
function staticExport(value: Value, module: Module): JsxModuleExport | undefined {
  const params: string[] = []
  const factory = t.isFunctionDeclaration(value) || t.isFunctionExpression(value) || t.isArrowFunctionExpression(value)
  let expression: t.Expression
  if (factory) {
    if (value.async || value.generator) {
      return undefined
    }
    for (const param of value.params) {
      if (!t.isIdentifier(param)) {
        return undefined
      }
      params.push(param.name)
    }
    if (t.isBlockStatement(value.body)) {
      const [statement] = value.body.body
      if (value.body.body.length !== 1 || !t.isReturnStatement(statement) || !statement.argument) {
        return undefined
      }
      expression = unwrap(statement.argument)
    }
    else {
      expression = unwrap(value.body)
    }
  }
  else {
    expression = value
  }
  if (!t.isJSXElement(expression) && !t.isJSXFragment(expression)) {
    // 唯一可直接消去的间接调用为单参数的无参渲染回调。
    if (!factory || params.length !== 1 || !t.isCallExpression(expression) || expression.arguments.length
      || !t.isIdentifier(expression.callee, { name: params[0] })) {
      return undefined
    }
  }
  let safe = true
  traverse(t.file(t.program([t.expressionStatement(expression)])), {
    noScope: true,
    enter(path) {
      const node = path.node
      if (t.isTSType(node)) {
        path.skip()
        return
      }
      if (t.isJSXOpeningElement(node)) {
        const tag = node.name
        safe = t.isJSXIdentifier(tag) && (!/^[A-Z_$]/.test(tag.name) || (!module.bindings.has(tag.name) && !params.includes(tag.name)))
      }
      else if (t.isIdentifier(node) && t.isReferenced(node, path.parent)) {
        safe = params.includes(node.name) || (!factory && !module.bindings.has(node.name))
      }
      else if (t.isThisExpression(node) || t.isFunction(node) || t.isAssignmentExpression(node) || t.isUpdateExpression(node)) {
        safe = false
      }
      if (!safe) {
        path.stop()
      }
    },
  })
  return safe ? { expression, params, factory } : undefined
}

export function createJsxModuleResolver(
  warnings?: string[],
  readSource: (filename: string) => string = filename => readFileSync(filename, 'utf8'),
  resolveId?: (source: string, importer: string) => Promise<string | undefined>,
  lifetime: 'live' | 'compilation' = 'live',
): JsxModuleResolver {
  const cache = new Map<string, { code: string, module: Module }>()
  const dependencies = new Set<string>()
  const resolutions = new Map<string, string | undefined>()
  const active = new Set<string>()

  function read(filename: string, source?: string) {
    const cached = cache.get(filename)
    if (cached && (resolveId || lifetime === 'compilation')) {
      return cached.module
    }
    const code = source ?? readSource(filename)
    if (cached?.code === code) {
      return cached.module
    }
    const ast = parse(code, { ...BABEL_TS_MODULE_PARSER_OPTIONS, sourceFilename: filename }) as File
    const module = collectExports(ast)
    cache.set(filename, { code, module })
    return module
  }

  function localFile(importer: string, source: string) {
    if ((!source.startsWith('.') && !path.isAbsolute(source)) || (path.extname(source) && !SCRIPT_FILE.test(source))) {
      return undefined
    }
    const base = path.resolve(path.dirname(importer), source)
    for (const stem of [base, path.join(base, 'index')]) {
      for (const extension of EXTENSIONS) {
        const filename = `${stem}${extension}`
        try {
          const code = readSource(filename)
          if (code !== undefined) {
            return { filename, code }
          }
        }
        catch (error) {
          if (!isMissingFile(error)) {
            throw error
          }
        }
      }
    }
  }

  /** 异步宿主只沿渲染表达式引用的导出链解析；同步渲染阶段复用同一份模块事实。 */
  async function prepare(expression: t.Expression, context: JsxCompileContext) {
    const visited = new Set<string>()
    async function visit(importer: string, source: string, name: string, members: string[]) {
      if (name === '*') {
        if (!members.length) {
          return
        }
        name = members[0]!
        members = members.slice(1)
      }
      const key = `${importer}\0${source}`
      if (!resolutions.has(key)) {
        resolutions.set(key, await resolveId!(source, importer))
      }
      const filename = resolutions.get(key)
      if (!filename || !SCRIPT_FILE.test(filename)) {
        return
      }
      const exportId = `${filename}\0${name}`
      const id = `${exportId}\0${members.join('.')}`
      if (active.has(exportId) || visited.has(id)) {
        return
      }
      visited.add(id)
      active.add(exportId)
      const module = read(filename)
      const binding = followBinding(module, name, members)
      if (binding && 'members' in binding) {
        await visit(filename, binding.source, binding.name, binding.members)
      }
      else if (name !== 'default' && !module.exports.has(name)) {
        for (const star of module.stars) {
          await visit(filename, star, name, members)
        }
      }
      active.delete(exportId)
    }
    const references: ImportedReference[] = []
    traverse(t.file(t.program([t.expressionStatement(expression)])), {
      JSXOpeningElement(path) {
        // 组件标签由 usingComponents 解析，属性中的导入由运行时执行。
        path.skip()
      },
      ReferencedIdentifier(path) {
        if (!t.isIdentifier(path.node) || !context.importedBindings?.has(path.node.name) || path.scope.hasBinding(path.node.name, true)) {
          return
        }
        let candidate: t.Expression = path.node
        let parent: NodePath | null = path.parentPath
        while (parent && t.isExpression(parent.node)) {
          if (t.isMemberExpression(parent.node) ? parent.node.object !== candidate : unwrap(parent.node) !== unwrap(candidate)) {
            break
          }
          candidate = parent.node
          parent = parent.parentPath
        }
        const reference = importedReference(candidate, context)
        if (reference && !reference.dynamic) {
          references.push(reference)
        }
      },
    })
    for (const ref of references) {
      await visit(context.filename!, ref.source, ref.importedName, ref.members)
    }
  }

  function resolveExport(filename: string, name: string, members: string[] = [], source?: string): JsxModuleExport | undefined {
    const key = `${filename}\0${name}`
    if (active.has(key)) {
      warnings?.push(`[JSX 编译] 检测到跨文件 JSX 循环引用：${filename}`)
      return undefined
    }
    active.add(key)
    try {
      const module = read(filename, source)
      const binding = followBinding(module, name, members)
      if (binding) {
        return 'members' in binding
          // eslint-disable-next-line ts/no-use-before-define -- 解析转发导出时递归进入下一个模块。
          ? resolveImport(filename, binding.source, binding.name, binding.members)
          : staticExport(binding, module)
      }
      if (name !== 'default' && !module.exports.has(name)) {
        let result: JsxModuleExport | undefined
        for (const star of module.stars) {
          // eslint-disable-next-line ts/no-use-before-define -- 星号导出与具名转发共享解析路径。
          const candidate = resolveImport(filename, star, name, members)
          if (result && candidate && result.expression !== candidate.expression) {
            return undefined
          }
          result ??= candidate
        }
        return result
      }
    }
    finally {
      active.delete(key)
    }
  }

  function resolveImport(importer: string, source: string, name: string, members: string[] = []): JsxModuleExport | undefined {
    if (name === '*') {
      if (!members.length) {
        return undefined
      }
      name = members[0]!
      members = members.slice(1)
    }
    // 编译入口每次创建一个解析器，同一导入的多个导出必须共享同一份输入。
    // 单独使用的同步解析器可跨保存复用，仍需重新探测文件与内容。
    const key = `${importer}\0${source}`
    let local
    if (!resolveId && !resolutions.has(key)) {
      local = localFile(importer, source)
      if (lifetime === 'compilation') {
        resolutions.set(key, local?.filename)
      }
    }
    const filename = local?.filename ?? resolutions.get(key)
    if (!filename || (resolveId && !SCRIPT_FILE.test(filename))) {
      return undefined
    }
    dependencies.add(filename)
    return resolveExport(filename, name, members, local?.code)
  }

  return {
    getDependencies: () => [...dependencies],
    resolveExport,
    resolveImport,
    prepare: resolveId ? prepare : undefined,
  }
}
