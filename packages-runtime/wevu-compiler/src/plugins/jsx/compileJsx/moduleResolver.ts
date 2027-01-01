import type { NodePath } from '@weapp-vite/ast/babelTraverse'
import type { File } from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext, JsxModuleExport, JsxModuleResolver } from './types'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { unwrapTypeScriptExpression } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { isBuiltinComponent } from '../../../auto-import-components/builtin'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse, traverse } from '../../../utils/babel'
import { addJsxDiagnostic, warnLegacyFunctionalComponentSlots } from './diagnostics'
import { normalizeCaptureBindings } from './directives'

const EXTENSIONS = ['', '.tsx', '.jsx', '.ts', '.js'] as const
const SCRIPT_FILE = /\.[cm]?[jt]sx?$/i
const PACKAGE_FILE = /(?:^|[/\\])node_modules(?:[/\\]|$)/
const SETUP_CONTEXT_PROPERTIES = new Set(['attrs', 'slots', 'emit', 'expose'])

type Value = t.Expression | t.FunctionDeclaration
interface Reference { name: string, source?: string }
type Binding = Value | Reference
interface Module {
  locals: Map<string, Binding>
  exports: Map<string, Binding>
  stars: string[]
  bindings: Set<string>
}
interface ResolvedBinding {
  module: Module
  value: Value
  filename: string
}

interface IslandImport {
  importer: string
  source: string
  importedName: string
  members: string[]
  node: t.Node
  tag?: t.JSXOpeningElement
}

export interface IslandSources {
  roots: t.Node[]
  localTags: Set<t.JSXOpeningElement>
  objects: Map<t.Expression, t.ObjectExpression>
  components: Map<string, { importer: string, source: string, node: t.JSXIdentifier }>
  prepare?: () => Promise<void>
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

function referenceExpression(candidate: t.Expression, parent: NodePath | null) {
  while (parent && t.isExpression(parent.node)) {
    if (t.isMemberExpression(parent.node) ? parent.node.object !== candidate : unwrap(parent.node) !== unwrap(candidate)) {
      break
    }
    candidate = parent.node
    parent = parent.parentPath
  }
  return candidate
}

/** 从成员访问或对象解构中提取静态属性名。 */
function readStaticPropertyName(node: t.Node, computed: boolean): string | undefined {
  if (!computed && t.isIdentifier(node)) {
    return node.name
  }
  if (t.isStringLiteral(node)) {
    return node.value
  }
  if (computed && t.isTemplateLiteral(node) && node.expressions.length === 0 && node.quasis.length === 1) {
    return node.quasis[0]!.value.cooked ?? node.quasis[0]!.value.raw
  }
  return undefined
}

/** 查找函数式组件第二个参数上被直接访问的非标准 SetupContext 属性。 */
function findLegacySetupContextProperty(referencePaths: NodePath[]): string | undefined {
  for (const refPath of referencePaths) {
    let current: NodePath = refPath
    while (current.parentPath && (
      current.parentPath.isTSAsExpression()
      || current.parentPath.isTSTypeAssertion()
      || current.parentPath.isTSNonNullExpression()
      || current.parentPath.isTSSatisfiesExpression()
      || current.parentPath.isParenthesizedExpression()
    )) {
      current = current.parentPath
    }
    const parent = current.parentPath
    if (!parent) {
      continue
    }
    if ((parent.isMemberExpression() || parent.isOptionalMemberExpression()) && parent.node.object === current.node) {
      const property = readStaticPropertyName(parent.node.property, parent.node.computed)
      if (property && !SETUP_CONTEXT_PROPERTIES.has(property)) {
        return property
      }
    }
    else if (parent.isVariableDeclarator() && parent.node.init === current.node && t.isObjectPattern(parent.node.id)) {
      for (const item of parent.node.id.properties) {
        if (!t.isObjectProperty(item)) {
          continue
        }
        const property = readStaticPropertyName(item.key, item.computed)
        if (property && !SETUP_CONTEXT_PROPERTIES.has(property)) {
          return property
        }
      }
    }
  }
  return undefined
}

/**
 * 检查动态岛中作为 JSX 标签引用的函数式组件是否仍使用旧版 `(props, slots)` 签名。
 */
function inspectLegacyFunctionalComponent(
  value: Value,
  context: JsxCompileContext,
  componentName?: string,
  checked?: Set<t.Node>,
) {
  const fn = t.isFunctionDeclaration(value) ? value : unwrap(value)
  if (!t.isFunctionDeclaration(fn) && !t.isFunctionExpression(fn) && !t.isArrowFunctionExpression(fn)) {
    return
  }
  if (checked?.has(fn)) {
    return
  }
  checked?.add(fn)
  if (fn.params.length < 2) {
    return
  }
  const rawSecond = fn.params[1]
  const secondParam = t.isIdentifier(rawSecond)
    ? rawSecond
    : t.isAssignmentPattern(rawSecond) && t.isIdentifier(rawSecond.left)
      ? rawSecond.left
      : undefined
  if (!secondParam) {
    return
  }
  const statement = t.isFunctionDeclaration(fn)
    ? (fn.id ? fn : t.exportDefaultDeclaration(fn))
    : t.expressionStatement(fn)
  let legacyProperty: string | undefined
  traverse(t.file(t.program([statement])), {
    Function(path) {
      if (path.node !== fn) {
        return
      }
      const binding = path.scope.getBinding(secondParam.name)
      if (binding) {
        legacyProperty = findLegacySetupContextProperty(binding.referencePaths)
      }
      path.stop()
    },
  })
  if (legacyProperty) {
    warnLegacyFunctionalComponentSlots(context, secondParam, secondParam.name, legacyProperty, componentName)
  }
}

/** 只从实际保留的岛表达式追踪值绑定；不执行工厂，也不把整个依赖模块拼进页面脚本。 */
function createIslandInventory(context: JsxCompileContext) {
  const sources: IslandSources = { roots: [], localTags: new Set(), objects: new Map(), components: new Map() }
  const imports: IslandImport[] = []
  const seen = new Set<t.Node>()
  const checkedComponents = new Set<t.Node>()

  function checkLocalTagComponent(value: Value, tagName: string, module?: Module) {
    let current: Value = value
    if (module) {
      const aliasSeen = new Set<string>()
      while (t.isExpression(current)) {
        const unwrapped = unwrap(current)
        if (!t.isIdentifier(unwrapped) || aliasSeen.has(unwrapped.name)) {
          break
        }
        aliasSeen.add(unwrapped.name)
        const next = module.locals.get(unwrapped.name)
        if (!next || !('type' in next)) {
          break
        }
        current = next
      }
    }
    inspectLegacyFunctionalComponent(current, context, tagName, checkedComponents)
  }

  function visit({ module, value, filename }: ResolvedBinding, plan = false) {
    if (seen.has(value)) {
      return
    }
    seen.add(value)
    if (!plan) {
      sources.roots.push(value)
    }
    function follow(name: string, node: t.Node, tag?: t.JSXOpeningElement) {
      const binding = module.locals.get(name)
      if (!binding) {
        if (plan && tag && context.setupLocalBindings?.has(name)) {
          const setupBinding = context.setupLocalBindings.get(name)!
          sources.localTags.add(tag)
          checkLocalTagComponent(setupBinding, name)
          if (!t.isLiteral(setupBinding)) {
            visit({ module, value: setupBinding, filename })
          }
        }
        return
      }
      if ('type' in binding) {
        if (tag) {
          sources.localTags.add(tag)
          checkLocalTagComponent(binding, name, module)
        }
        if (!t.isLiteral(binding)) {
          visit({ module, value: binding, filename })
        }
        return
      }
      if (!binding.source) {
        return
      }
      if (binding.source === 'vue' || binding.source === 'wevu' || binding.source.startsWith('wevu/') || binding.source.startsWith('virtual:')) {
        return
      }
      if (tag && binding.name === 'default' && /\.vue(?:\?|$)/i.test(binding.source) && t.isJSXIdentifier(tag.name)) {
        if (filename !== context.filename || !context.hostComponents?.has(name)) {
          sources.components.set(`${filename}\0${name}`, { importer: filename, source: binding.source, node: tag.name })
        }
        return
      }
      if (tag && context.filename === filename && context.hostComponents?.has(name)) {
        return
      }
      const reference = t.isExpression(node) ? referenceOf(node) : undefined
      if (!tag && !reference) {
        addJsxDiagnostic(context, node, 'WV1003', `无法确定 ${binding.source} 的动态导出，请显式引用返回 JSX 的具名导出。`)
        return
      }
      imports.push({ importer: filename, source: binding.source, importedName: binding.name, members: reference?.members ?? [], node, tag })
    }

    function recordObject(expression: t.Expression, path: NodePath) {
      const identifier = unwrap(expression)
      if (t.isObjectExpression(identifier) && identifier !== expression) {
        sources.objects.set(expression, identifier)
      }
      if (!t.isIdentifier(identifier)) {
        return
      }
      const local = path.scope.getBinding(identifier.name)
      const binding = local
        ? local.constant && local.path.isVariableDeclarator() && local.path.node.init
        : module.locals.get(identifier.name)
      if (binding && 'type' in binding && t.isExpression(binding)) {
        const init = unwrap(binding)
        if (t.isObjectExpression(init)) {
          sources.objects.set(expression, init)
        }
      }
    }
    const statement = t.isFunctionDeclaration(value) ? value : t.expressionStatement(value)
    traverse(t.file(t.program([statement])), {
      JSXOpeningElement(path) {
        const name = path.node.name
        if (t.isJSXIdentifier(name) && !isBuiltinComponent(name.name)) {
          if (path.scope.hasBinding(name.name, true)) {
            sources.localTags.add(path.node)
            const local = path.scope.getBinding(name.name)
            const localValue = local?.path.isFunctionDeclaration()
              ? local.path.node
              : local?.path.isVariableDeclarator() && local.path.node.init
                ? local.path.node.init
                : undefined
            if (localValue) {
              checkLocalTagComponent(localValue, name.name, module)
            }
          }
          else {
            follow(name.name, name, path.node)
          }
        }
      },
      JSXAttribute(path) {
        // 普通属性与事件值不参与宿主树的构造，插槽函数除外。
        const name = path.node.name
        if (!t.isJSXIdentifier(name) || (name.name !== 'v-slots' && name.name !== 'vSlots')) {
          path.skip()
        }
      },
      JSXSpreadAttribute(path) {
        const argument = path.node.argument
        recordObject(argument, path)
        if (t.isIdentifier(argument) && !path.scope.hasBinding(argument.name, true)) {
          const binding = module.locals.get(argument.name)
          if (binding && 'source' in binding) {
            follow(argument.name, argument)
          }
        }
        path.skip()
      },
      JSXExpressionContainer(path) {
        if (t.isExpression(path.node.expression)) {
          recordObject(path.node.expression, path)
        }
      },
      TSType(path) {
        path.skip()
      },
      ReferencedIdentifier(path) {
        if (t.isIdentifier(path.node) && module.locals.has(path.node.name) && !path.scope.hasBinding(path.node.name, true)) {
          follow(path.node.name, referenceExpression(path.node, path.parentPath))
        }
      },
    })
  }

  const entry = collectExports(context.jsxModule!)
  for (const plan of context.islandPlans ?? []) {
    visit({ module: entry, value: plan.root, filename: context.filename! }, true)
  }
  return { sources, imports, visit, checkedComponents }
}

export function createJsxModuleResolver(
  warnings?: string[],
  readSource: (filename: string) => string = filename => readFileSync(filename, 'utf8'),
  resolveId?: (source: string, importer: string) => Promise<string | undefined>,
  lifetime: 'live' | 'compilation' = 'live',
): JsxModuleResolver & { islandSources: (context: JsxCompileContext) => IslandSources | undefined } {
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
    if (code.includes('withModifiers')) {
      normalizeCaptureBindings(ast)
    }
    const module = collectExports(ast)
    cache.set(filename, { code, module })
    return module
  }

  function localFile(importer: string, source: string) {
    if ((!source.startsWith('.') && !path.isAbsolute(source)) || (path.extname(source) && !SCRIPT_FILE.test(source))) {
      return undefined
    }
    const base = path.resolve(path.dirname(importer), source)
    if (PACKAGE_FILE.test(base)) {
      return undefined
    }
    for (const stem of [base, path.join(base, 'index')]) {
      for (const extension of EXTENSIONS) {
        const filename = `${stem}${extension}`
        try {
          const code = lifetime === 'compilation' ? cache.get(filename)?.code ?? readSource(filename) : readSource(filename)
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

  const visited = new Set<string>()
  /** 异步宿主只沿渲染表达式引用的导出链解析；同步渲染阶段复用同一份模块事实。 */
  async function prepareImport(importer: string, source: string, name: string, members: string[]) {
    if (name === '*') {
      if (!members.length) {
        return
      }
      name = members[0]!
      members = members.slice(1)
    }
    const key = `${importer}\0${source}`
    if (!resolutions.has(key)) {
      const id = await resolveId!(source, importer)
      resolutions.set(key, id && SCRIPT_FILE.test(id) && !PACKAGE_FILE.test(id) ? id : undefined)
    }
    const filename = resolutions.get(key)
    if (!filename) {
      return
    }
    const exportId = `${filename}\0${name}`
    const id = `${exportId}\0${members.join('.')}`
    if (active.has(exportId) || visited.has(id)) {
      return
    }
    visited.add(id)
    active.add(exportId)
    try {
      const module = read(filename)
      const binding = followBinding(module, name, members)
      if (binding && 'members' in binding) {
        await prepareImport(filename, binding.source, binding.name, binding.members)
      }
      else if (name !== 'default' && !module.exports.has(name)) {
        for (const star of module.stars) {
          await prepareImport(filename, star, name, members)
        }
      }
    }
    finally {
      active.delete(exportId)
    }
  }

  async function prepare(expression: t.Expression, context: JsxCompileContext) {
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
        const reference = importedReference(referenceExpression(path.node, path.parentPath), context)
        if (reference && !reference.dynamic) {
          references.push(reference)
        }
      },
    })
    for (const ref of references) {
      await prepareImport(context.filename!, ref.source, ref.importedName, ref.members)
    }
  }

  function lookupExport(filename: string, name: string, members: string[] = [], source?: string): ResolvedBinding | undefined {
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
          ? lookupImport(filename, binding.source, binding.name, binding.members)
          : { value: binding, module, filename }
      }
      if (name !== 'default' && !module.exports.has(name)) {
        let result: ResolvedBinding | undefined
        for (const star of module.stars) {
          // eslint-disable-next-line ts/no-use-before-define -- 星号导出与具名转发共享解析路径。
          const candidate = lookupImport(filename, star, name, members)
          if (result && candidate && result.value !== candidate.value) {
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

  function lookupImport(importer: string, source: string, name: string, members: string[] = []): ResolvedBinding | undefined {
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
    if (!filename) {
      return undefined
    }
    dependencies.add(filename)
    return lookupExport(filename, name, members, local?.code)
  }

  function islandSources(context: JsxCompileContext) {
    if (!context.importedBindings?.size && !context.localComponents?.size) {
      return
    }
    const { sources, imports, visit, checkedComponents } = createIslandInventory(context)
    function include(ref: IslandImport) {
      const binding = lookupImport(ref.importer, ref.source, ref.importedName, ref.members)
      if (binding) {
        if (ref.tag) {
          sources.localTags.add(ref.tag)
          const tagName = t.isJSXIdentifier(ref.tag.name) ? ref.tag.name.name : undefined
          inspectLegacyFunctionalComponent(binding.value, context, tagName, checkedComponents)
        }
        if (t.isObjectExpression(binding.value) && t.isExpression(ref.node)) {
          sources.objects.set(ref.node, binding.value)
        }
        visit(binding)
      }
      else {
        addJsxDiagnostic(context, ref.node, 'WV1003', `无法分析 ${ref.source} 的 JSX 宿主，请显式在项目内声明需要渲染的标签和事件。`)
      }
    }
    // 遍历过程中新增的引用也要解析。同步入口使用本地文件，Vite 入口复用已解析的别名。
    if (resolveId && imports.length) {
      sources.prepare = async () => {
        for (const ref of imports) {
          await prepareImport(ref.importer, ref.source, ref.importedName, ref.members)
          include(ref)
        }
      }
    }
    else {
      for (const ref of imports) {
        include(ref)
      }
    }
    return sources
  }

  return {
    getDependencies: () => [...dependencies],
    islandSources,
    resolveExport(filename, name) {
      const binding = lookupExport(filename, name)
      return binding && staticExport(binding.value, binding.module)
    },
    resolveImport(importer, source, name, members) {
      const binding = lookupImport(importer, source, name, members)
      return binding && staticExport(binding.value, binding.module)
    },
    prepare: resolveId ? prepare : undefined,
  }
}
