import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import vm from 'node:vm'
import * as t from '@weapp-vite/ast/babelTypes'
import { LRUCache } from 'lru-cache'
import MagicString from 'magic-string'
import path from 'pathe'
import { bundleRequire } from 'rolldown-require'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse } from '../../../../utils/babel'
import * as fs from '../../../../utils/fs'
import { collectKeptStatementPaths } from '../jsonMacros/analyze'
import { findProgramPath } from '../jsonMacros/parse'
import { withTempDirLock } from '../tempDirLock'
import { rewriteRelativeImportSource } from '../tempImportRewrite'
import { resolveWevuConfigTempDir } from '../wevuTempDir'
import {
  resolveScriptSetupExtension,
  serializeStaticValueToExpression,
  shouldFallbackToRawDefineOptions,
} from './serialize'
import { resolveStaticDefineOptionsValues } from './static'

interface DefineOptionsSourceMap {
  source: string
  sourceFile: string
  offset: number
}

interface StaticEdit {
  start: number
  end: number
  literal: string
}

// 只缓存字面量的替换范围和文本。不同 SFC 的偏移、文件名和映射按当前调用重建。
const staticEdits = new LRUCache<string, StaticEdit[]>({
  max: 64,
  maxSize: 512 * 1024,
  sizeCalculation: (edits, source) => source.length + edits.reduce((size, edit) => size + edit.literal.length, 0),
})

interface EvaluateDefineOptionsResult {
  values: unknown[]
  dependencies: string[]
  scopeValues: Record<string, unknown>
}

function collectDefineOptionsStatements(ast: t.File, filename: string) {
  const args: t.Node[] = []
  for (const statement of ast.program.body) {
    if (!t.isExpressionStatement(statement) || !t.isCallExpression(statement.expression)
      || !t.isIdentifier(statement.expression.callee, { name: 'defineOptions' })) {
      continue
    }
    if (statement.expression.arguments.length !== 1) {
      throw new Error(`defineOptions() 在 ${filename} 中必须且只能传 1 个参数。`)
    }
    args.push(statement.expression.arguments[0]!)
  }
  return args
}

function evaluateStaticExpression(source: string) {
  return vm.runInNewContext(`(${source})`, {})
}

function collectStaticTopLevelScopeValues(content: string, ast: t.File) {
  const scopeValues: Record<string, unknown> = {}

  for (const statement of ast.program.body) {
    if (!t.isVariableDeclaration(statement) || statement.kind !== 'const') {
      continue
    }
    for (const declarator of statement.declarations) {
      if (!t.isIdentifier(declarator.id) || !declarator.init) {
        continue
      }
      try {
        scopeValues[declarator.id.name] = evaluateStaticExpression(declarator.init.end != null && declarator.init.start != null
          ? content.slice(declarator.init.start, declarator.init.end)
          : '')
      }
      catch {
        // ignore non-static top-level constants
      }
    }
  }

  return scopeValues
}

function collectKeptBindingNames(keptStatementPaths: Set<any>) {
  const names = new Set<string>()

  for (const statementPath of keptStatementPaths) {
    if (statementPath.isImportDeclaration()) {
      if (statementPath.node.importKind === 'type') {
        continue
      }
      for (const specifier of statementPath.get('specifiers')) {
        if (specifier.isImportSpecifier() || specifier.isImportDefaultSpecifier() || specifier.isImportNamespaceSpecifier()) {
          if (specifier.isImportSpecifier() && specifier.node.importKind === 'type') {
            continue
          }
          const local = specifier.node.local
          if (t.isIdentifier(local)) {
            names.add(local.name)
          }
        }
      }
      continue
    }

    if (statementPath.isVariableDeclaration()) {
      for (const declarator of statementPath.get('declarations')) {
        const id = declarator.get('id')
        if (id.isIdentifier()) {
          names.add(id.node.name)
        }
      }
      continue
    }

    if (statementPath.isFunctionDeclaration() || statementPath.isClassDeclaration()) {
      const id = statementPath.node.id
      if (t.isIdentifier(id)) {
        names.add(id.name)
      }
    }
  }

  return [...names]
}

async function evaluateDefineOptionsValues(params: {
  content: string
  filename: string
  lang?: string
  ast: t.File
}): Promise<EvaluateDefineOptionsResult> {
  const { content, filename, lang, ast } = params
  const ms = new MagicString(content)
  const dir = path.dirname(filename)
  const tempRoot = resolveWevuConfigTempDir(dir)
  const basename = path.basename(filename, path.extname(filename))
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`
  const tempDir = path.join(tempRoot, `${basename}.define-options.${unique}`)
  const programPath = findProgramPath(ast)
  if (!programPath) {
    return {
      values: [],
      dependencies: [],
      scopeValues: {},
    }
  }
  const bodyPaths = programPath?.get('body') ?? []
  const macroStatementPaths = bodyPaths.filter(({ node }: { node: t.Statement }) =>
    t.isExpressionStatement(node) && t.isCallExpression(node.expression)
    && t.isIdentifier(node.expression.callee, { name: 'defineOptions' }))

  const { keptStatementPaths } = collectKeptStatementPaths(programPath, macroStatementPaths)
  const keptBindingNames = collectKeptBindingNames(keptStatementPaths)

  for (const statementPath of keptStatementPaths) {
    if (!statementPath.isImportDeclaration()) {
      continue
    }
    const sourceNode = statementPath.node.source
    if (!sourceNode || !t.isStringLiteral(sourceNode)) {
      continue
    }
    const originalSource = sourceNode.value
    if (!originalSource.startsWith('.')) {
      continue
    }
    const next = rewriteRelativeImportSource(originalSource, dir, tempDir)
    if (typeof sourceNode.start === 'number' && typeof sourceNode.end === 'number') {
      ms.overwrite(sourceNode.start, sourceNode.end, JSON.stringify(next))
    }
  }

  for (const statementPath of macroStatementPaths) {
    const callPath = statementPath.get('expression')
    const calleePath = callPath.get('callee')
    if (calleePath?.isIdentifier() && typeof calleePath.node.start === 'number' && typeof calleePath.node.end === 'number') {
      ms.overwrite(calleePath.node.start, calleePath.node.end, '__weapp_defineOptions')
    }
  }

  for (const statementPath of bodyPaths) {
    if (keptStatementPaths.has(statementPath)) {
      continue
    }
    const start = statementPath.node.start
    const end = statementPath.node.end
    if (typeof start === 'number' && typeof end === 'number') {
      ms.remove(start, end)
    }
  }

  const extension = resolveScriptSetupExtension(lang)
  const header = `
const __weapp_define_options_values = []
const __weapp_define_scope_values = {}
const __weapp_defineOptions = (value) => (__weapp_define_options_values.push(value), value)
`.trimStart()
  const scopeFooter = keptBindingNames
    .map(name => `__weapp_define_scope_values[${JSON.stringify(name)}] = ${name}`)
    .join('\n')
  const footer = '\nexport const __weapp_define_options = __weapp_define_options_values\n'
  const evalSource = `${header
    + ms.toString()
    + (scopeFooter ? `\n${scopeFooter}\n` : '\n')
  }export const __weapp_define_scope = __weapp_define_scope_values\n${
    footer}`

  return await withTempDirLock(tempRoot, async () => {
    await fs.ensureDir(tempDir)
    const tempFile = path.join(tempDir, `${basename}.define-options.${unique}.${extension}`)
    await fs.writeFile(tempFile, evalSource, 'utf8')
    try {
      const { mod, dependencies } = await bundleRequire<{ __weapp_define_options?: unknown[], __weapp_define_scope?: Record<string, unknown> }>({
        filepath: tempFile,
        cwd: dir,
        tsconfig: false,
      })
      const exported = mod?.__weapp_define_options ?? mod
      const values = Array.isArray(exported) ? exported : [exported]
      return {
        values,
        dependencies,
        scopeValues: mod?.__weapp_define_scope ?? {},
      }
    }
    finally {
      try {
        await fs.remove(tempDir)
      }
      catch {
        // ignore
      }
    }
  })
}

async function resolveDefineOptionsValue(raw: unknown) {
  let next = raw

  if (typeof next === 'function') {
    next = next()
  }
  if (next && typeof (next as PromiseLike<unknown>).then === 'function') {
    next = await next
  }
  if (!next || typeof next !== 'object' || Array.isArray(next)) {
    throw new Error('defineOptions 的参数最终必须解析为对象。')
  }

  return next
}

function applyDefineOptionsEdits(
  content: string,
  edits: StaticEdit[],
  sourceMap: DefineOptionsSourceMap | undefined,
  dependencies: string[] = [],
) {
  const ms = sourceMap
    ? new MagicString(sourceMap.source, { offset: sourceMap.offset })
    : new MagicString(content)
  for (const edit of edits) {
    ms.overwrite(edit.start, edit.end, edit.literal)
  }

  const code = sourceMap ? ms.slice(0, content.length) : ms.toString()
  const result = { code, dependencies: dependencies.filter(Boolean) }
  if (!sourceMap || code === content) {
    return result
  }
  const sourceFile = sourceMap.sourceFile
  let map: EncodedSourceMapLike | undefined
  return {
    ...result,
    get map() {
      return map ??= ms.generateMap({
        hires: true,
        includeContent: true,
        source: sourceFile,
      }) as EncodedSourceMapLike
    },
  }
}

/**
 * 将 defineOptions 的参数内联为静态字面量，允许参数引用局部变量或导入值。
 */
export async function inlineScriptSetupDefineOptionsArgs(
  content: string,
  filename: string,
  lang?: string,
  sourceMap?: DefineOptionsSourceMap,
  parse?: (source: string) => t.File,
): Promise<{
  code: string
  dependencies: string[]
  map?: EncodedSourceMapLike
}> {
  const cached = staticEdits.get(content)
  if (cached) {
    return applyDefineOptionsEdits(content, cached, sourceMap)
  }
  const ast = parse ? parse(content) : babelParse(content, BABEL_TS_MODULE_PARSER_OPTIONS)
  const args = collectDefineOptionsStatements(ast, filename)
  if (!args.length) {
    return {
      code: content,
      dependencies: [],
    }
  }

  let values: unknown[] = []
  let dependencies: string[] = []
  let scopeValues: Record<string, unknown> = {}
  const staticValues = resolveStaticDefineOptionsValues(args)
  if (staticValues) {
    values = staticValues
  }
  else {
    scopeValues = collectStaticTopLevelScopeValues(content, ast)
    try {
      const evaluated = await evaluateDefineOptionsValues({
        content,
        filename,
        lang,
        ast,
      })
      values = evaluated.values
      dependencies = evaluated.dependencies
      scopeValues = {
        ...scopeValues,
        ...evaluated.scopeValues,
      }
    }
    catch (error) {
      if (shouldFallbackToRawDefineOptions(error)) {
        return {
          code: content,
          dependencies: [],
        }
      }
      throw error
    }
  }

  const edits: StaticEdit[] = []
  for (let index = 0; index < args.length; index += 1) {
    const argNode = args[index]
    if (!argNode || typeof argNode.start !== 'number' || typeof argNode.end !== 'number') {
      continue
    }
    const value = await resolveDefineOptionsValue(values[index])
    const literal = serializeStaticValueToExpression(value, new WeakSet<object>(), scopeValues)
    edits.push({ start: argNode.start, end: argNode.end, literal })
  }

  if (staticValues && edits.length) {
    staticEdits.set(content, edits)
  }
  return applyDefineOptionsEdits(content, edits, sourceMap, dependencies)
}
