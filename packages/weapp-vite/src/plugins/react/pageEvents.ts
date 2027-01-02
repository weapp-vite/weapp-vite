import type { NodePath, Scope } from '@weapp-vite/ast/babelTraverse'
import type { File } from '@weapp-vite/ast/babelTypes'
import { BABEL_TS_MODULE_PARSER_OPTIONS, BABEL_TS_MODULE_PLUGINS, parse, traverse } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { REACT_RUNTIME_MODULE_ID } from './entry'

type Binding = NonNullable<ReturnType<Scope['getBinding']>>

/** 定义后会改变宿主行为的页面事件，只为用到对应 hook 的页面生成。 */
const PAGE_EVENT_HOOKS = {
  usePageScroll: 'onPageScroll',
  useShareAppMessage: 'onShareAppMessage',
  useShareTimeline: 'onShareTimeline',
} as const

export type ReactPageEvent = typeof PAGE_EVENT_HOOKS[keyof typeof PAGE_EVENT_HOOKS]

/** 对其他模块导出的引用。 */
interface ModuleReference {
  /** 原样转发导入的值（重导出）；使用方的成员访问作用在被转发的值上。 */
  forward?: boolean
  /** 只用到该导出的这个成员，例如 `Icons.Close`。 */
  member?: string
  /** 为空表示整个命名空间，可能使用全部导出。 */
  name?: string
  source: string
}

interface ModuleReferences {
  /** 每个导出直接或经模块内声明间接引用的其他模块导出。 */
  exports: Map<string, ModuleReference[]>
  /** `export * from` 的来源。 */
  stars: string[]
}

export interface ReactPageEventResolver {
  loadCode: (id: string) => Promise<string | undefined>
  resolveId: (source: string, importer: string) => Promise<string | undefined>
}

const SCRIPT_RE = /\.[cm]?[jt]sx?$/
const TYPESCRIPT_WITHOUT_JSX_RE = /\.[cm]?ts$/

function readName(node: t.Identifier | t.StringLiteral) {
  return t.isIdentifier(node) ? node.name : node.value
}

function parseModule(code: string, id: string) {
  // `.ts` 允许 `<T>value` 和 `<T>() => {}`，与 JSX 语法冲突。
  const plugins = TYPESCRIPT_WITHOUT_JSX_RE.test(id)
    ? BABEL_TS_MODULE_PLUGINS.filter(plugin => plugin !== 'jsx')
    : BABEL_TS_MODULE_PLUGINS
  return parse(code, { ...BABEL_TS_MODULE_PARSER_OPTIONS, plugins }) as File
}

function hasValueReference(binding: Binding | undefined) {
  return Boolean(binding?.referencePaths.some(path => !path.findParent(parent => parent.isTSType())))
}

/** 返回解构实际用到的成员；用到剩余元素或计算属性时无法确定，返回 `undefined`。 */
function readDestructuredMembers(pattern: t.ObjectPattern, isUsed: (local: string) => boolean) {
  const members: string[] = []
  for (const property of pattern.properties) {
    if (!Object.keys(t.getBindingIdentifiers(property)).some(isUsed)) {
      continue
    }
    if (!t.isObjectProperty(property) || (property.computed ? !t.isStringLiteral(property.key) : !t.isIdentifier(property.key))) {
      return undefined
    }
    members.push(readName(property.key as t.Identifier | t.StringLiteral))
  }
  return members
}

/** 返回引用处用到的成员；作为整体使用时返回 `undefined`。 */
function readMembers(reference: NodePath) {
  const { node, parent, scope } = reference
  if (t.isJSXMemberExpression(parent) && parent.object === node) {
    return [parent.property.name]
  }
  if ((t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) && parent.object === node) {
    if (t.isStringLiteral(parent.property)) {
      return [parent.property.value]
    }
    return !parent.computed && t.isIdentifier(parent.property) ? [parent.property.name] : undefined
  }
  return t.isVariableDeclarator(parent) && parent.init === node && t.isObjectPattern(parent.id)
    ? readDestructuredMembers(parent.id, local => hasValueReference(scope.getBinding(local)))
    : undefined
}

function createImportReferences(binding: Binding, members: string[] | undefined, forward: boolean): ModuleReference[] | undefined {
  const { node, parent } = binding.path
  if (!t.isImportDeclaration(parent)) {
    return undefined
  }
  const source = parent.source.value
  if (t.isImportNamespaceSpecifier(node)) {
    return members ? members.map(name => ({ name, source })) : [{ forward, source }]
  }
  const name = t.isImportSpecifier(node) ? readName(node.imported) : 'default'
  return members ? members.map(member => ({ member, name, source })) : [{ forward, name, source }]
}

/** 绑定来自导入，或来自对导入的顶层解构时，返回它引用的导出。 */
function readImports(binding: Binding, reference?: NodePath) {
  const { node, scope } = binding.path
  if (t.isVariableDeclarator(node) && t.isObjectPattern(node.id) && t.isIdentifier(node.init)) {
    const origin = scope.getBinding(node.init.name)
    const members = readDestructuredMembers(node.id, local => local === binding.identifier.name)
    return origin && createImportReferences(origin, members, false)
  }
  return createImportReferences(binding, reference && readMembers(reference), !reference)
}

/** 返回包含引用的顶层声明；同一条 `const` 语句中的每个变量分别归属。 */
function findTopLevelOwner(reference: NodePath) {
  const isTopLevel = (path: NodePath | null) => Boolean(path?.isProgram() || path?.isExportDeclaration())
  return reference.find(({ parentPath }) =>
    isTopLevel(parentPath) || Boolean(parentPath?.isVariableDeclaration() && isTopLevel(parentPath.parentPath)))!.node
}

/** 只要被引用就继续跟踪，因此函数调用、JSX、`memo()` 等包装和自定义 hook 使用同一套规则。 */
function collectModuleReferences(code: string, id: string): ModuleReferences {
  const result: ModuleReferences = { exports: new Map(), stars: [] }
  traverse(parseModule(code, id), {
    Program(program) {
      const uses = new Map<t.Node, Array<{ binding: Binding, reference: NodePath }>>()
      for (const binding of Object.values(program.scope.bindings)) {
        for (const reference of binding.referencePaths) {
          if (reference.findParent(path => path.isTSType())) {
            continue
          }
          const owner = findTopLevelOwner(reference)
          uses.set(owner, [...uses.get(owner) ?? [], { binding, reference }])
        }
      }

      // `Card.Panel = Panel` 等顶层语句只随其中提到的绑定生效，不影响同模块的其他导出。
      const statements = new Map<Binding, t.Node[]>()
      for (const statement of program.node.body) {
        for (const { binding } of t.isDeclaration(statement) ? [] : uses.get(statement) ?? []) {
          statements.set(binding, [...statements.get(binding) ?? [], statement])
        }
      }

      function collect(roots: t.Node[], bindings: Array<Binding | undefined> = []) {
        const references: ModuleReference[] = []
        const visited = new Set(roots)
        function use(binding: Binding, reference?: NodePath) {
          for (const statement of statements.get(binding) ?? []) {
            visited.add(statement)
          }
          const imported = readImports(binding, reference)
          if (imported) {
            references.push(...imported)
          }
          else {
            visited.add(binding.path.node)
          }
        }
        for (const binding of bindings) {
          if (binding) {
            use(binding)
          }
        }
        for (const node of visited) {
          for (const { binding, reference } of uses.get(node) ?? []) {
            use(binding, reference)
          }
        }
        return references
      }
      const collectBinding = (name: string | undefined) => collect([], [name === undefined ? undefined : program.scope.getBinding(name)])

      for (const statement of program.node.body) {
        if (t.isExportAllDeclaration(statement)) {
          result.stars.push(statement.source.value)
        }
        else if (t.isExportDefaultDeclaration(statement)) {
          const { declaration } = statement
          const name = 'id' in declaration && declaration.id ? declaration.id.name : undefined
          result.exports.set('default', collect([declaration], [name === undefined ? undefined : program.scope.getBinding(name)]))
        }
        else if (t.isExportNamedDeclaration(statement)) {
          for (const name of Object.keys(statement.declaration ? t.getOuterBindingIdentifiers(statement.declaration) : {})) {
            result.exports.set(name, collectBinding(name))
          }
          const source = statement.source?.value
          for (const specifier of statement.specifiers) {
            // `export * as Name from` 没有本地名称，转发整个命名空间。
            const local = t.isExportSpecifier(specifier) ? readName(specifier.local) : undefined
            result.exports.set(readName(specifier.exported), source ? [{ forward: true, name: local, source }] : collectBinding(local))
          }
        }
      }
      program.stop()
    },
  })
  return result
}

/** 创建页面事件分析器；模块分析结果按源码内容缓存，多个页面共用组件时只解析一次。 */
export function createReactPageEventAnalyzer() {
  const cache = new Map<string, { code: string, references: ModuleReferences }>()

  function analyze(id: string, code: string, warn: (message: string) => void) {
    const cached = cache.get(id)
    if (cached?.code === code) {
      return cached.references
    }
    let references: ModuleReferences = { exports: new Map(), stars: [] }
    try {
      references = collectModuleReferences(code, id)
    }
    catch (error) {
      // 语法错误由该模块自身的转换报告；这里不能让页面以缺少文件信息的错误失败。
      warn(`[react] 无法分析 ${id}，其中使用的分享和滚动 hook 不会启用页面事件：${error instanceof Error ? error.message : String(error)}`)
    }
    cache.set(id, { code, references })
    return references
  }

  /** 从页面的默认导出出发，返回页面及其组件用到的事件。 */
  return async function analyzePageEvents(
    source: string,
    id: string,
    resolver: ReactPageEventResolver,
    warn: (message: string) => void,
  ) {
    const hooks = new Set<string>()
    const visited = new Set<string>()
    const pending: Array<{ code: string, id: string, member?: string, name?: string }> = [{ code: source, id, name: 'default' }]
    for (const target of pending) {
      const { exports, stars } = analyze(target.id, target.code, warn)
      const references = target.name === undefined ? [...exports.values()].flat() : [...exports.get(target.name) ?? []]
      // `export *` 不包含默认导出，本模块的同名导出优先。
      if (target.name !== 'default' && (target.name === undefined || !exports.has(target.name))) {
        references.push(...stars.map(star => ({ forward: true, name: target.name, source: star })))
      }
      for (const reference of references) {
        let { member, name } = reference
        if (reference.forward && target.member !== undefined) {
          // 被转发的是命名空间时，成员就是它的导出。
          [name, member] = name === undefined ? [target.member, undefined] : [name, target.member]
        }
        if (reference.source === REACT_RUNTIME_MODULE_ID) {
          for (const hook of name === undefined ? Object.keys(PAGE_EVENT_HOOKS) : [name]) {
            hooks.add(hook)
          }
          continue
        }
        const resolved = await resolver.resolveId(reference.source, target.id)
        const key = JSON.stringify([resolved, name, member])
        if (!resolved || visited.has(key) || !SCRIPT_RE.test(resolved) || resolved.includes('/node_modules/')) {
          continue
        }
        visited.add(key)
        const code = await resolver.loadCode(resolved)
        if (code !== undefined) {
          pending.push({ code, id: resolved, member, name })
        }
      }
    }
    return Object.entries(PAGE_EVENT_HOOKS).flatMap(([hook, event]) => hooks.has(hook) ? [event] : [])
  }
}
