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

/** 对其他模块导出的引用；`name` 为空表示可能使用全部导出。 */
interface ModuleReference {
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

function readNamespaceMember({ node, parent }: NodePath) {
  if (t.isJSXMemberExpression(parent) && parent.object === node) {
    return parent.property.name
  }
  if ((t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) && parent.object === node) {
    if (t.isStringLiteral(parent.property)) {
      return parent.property.value
    }
    return !parent.computed && t.isIdentifier(parent.property) ? parent.property.name : undefined
  }
  return undefined
}

function readImport(binding: Binding, reference?: NodePath): ModuleReference | undefined {
  const { node, parent } = binding.path
  if (!t.isImportDeclaration(parent)) {
    return undefined
  }
  const source = parent.source.value
  if (t.isImportSpecifier(node)) {
    return { name: readName(node.imported), source }
  }
  return t.isImportDefaultSpecifier(node)
    ? { name: 'default', source }
    : { name: reference && readNamespaceMember(reference), source }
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

      function collect(roots: t.Node[]) {
        const references: ModuleReference[] = []
        const visited = new Set(roots)
        for (const node of visited) {
          for (const { binding, reference } of uses.get(node) ?? []) {
            const imported = readImport(binding, reference)
            if (imported) {
              references.push(imported)
            }
            else {
              visited.add(binding.path.node)
            }
          }
        }
        return references
      }
      function collectBinding(name: string) {
        const binding = program.scope.getBinding(name)
        const imported = binding && readImport(binding)
        return imported ? [imported] : collect(binding ? [binding.path.node] : [])
      }

      // `Card.Header = Header` 等顶层语句随模块执行，对每个导出都有效。
      const executed = collect(program.node.body.filter(statement => !t.isDeclaration(statement)))
      function addExport(name: string, references: ModuleReference[]) {
        result.exports.set(name, [...references, ...executed])
      }
      for (const statement of program.node.body) {
        if (t.isExportAllDeclaration(statement)) {
          result.stars.push(statement.source.value)
        }
        else if (t.isExportDefaultDeclaration(statement)) {
          addExport('default', collect([statement.declaration]))
        }
        else if (t.isExportNamedDeclaration(statement)) {
          for (const name of Object.keys(statement.declaration ? t.getOuterBindingIdentifiers(statement.declaration) : {})) {
            addExport(name, collectBinding(name))
          }
          const source = statement.source?.value
          for (const specifier of statement.specifiers) {
            const local = t.isExportSpecifier(specifier) ? readName(specifier.local) : undefined
            addExport(readName(specifier.exported), source ? [{ name: local, source }] : collectBinding(local!))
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
    const pending: Array<{ code: string, id: string, name?: string }> = [{ code: source, id, name: 'default' }]
    for (const target of pending) {
      const { exports, stars } = analyze(target.id, target.code, warn)
      const { name } = target
      const references = name === undefined ? [...exports.values()].flat() : [...exports.get(name) ?? []]
      // `export *` 不包含默认导出，本模块的同名导出优先。
      if (name !== 'default' && (name === undefined || !exports.has(name))) {
        references.push(...stars.map(star => ({ name, source: star })))
      }
      for (const reference of references) {
        if (reference.source === REACT_RUNTIME_MODULE_ID) {
          for (const hook of reference.name === undefined ? Object.keys(PAGE_EVENT_HOOKS) : [reference.name]) {
            hooks.add(hook)
          }
          continue
        }
        const resolved = await resolver.resolveId(reference.source, target.id)
        const key = JSON.stringify([resolved, reference.name])
        if (!resolved || visited.has(key) || !SCRIPT_RE.test(resolved) || resolved.includes('/node_modules/')) {
          continue
        }
        visited.add(key)
        const code = await resolver.loadCode(resolved)
        if (code !== undefined) {
          pending.push({ code, id: resolved, name: reference.name })
        }
      }
    }
    return Object.entries(PAGE_EVENT_HOOKS).flatMap(([hook, event]) => hooks.has(hook) ? [event] : [])
  }
}
