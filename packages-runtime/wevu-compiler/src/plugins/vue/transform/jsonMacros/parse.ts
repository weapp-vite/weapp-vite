import type { File as BabelFile } from '@weapp-vite/ast/babelTypes'
import * as t from '@weapp-vite/ast/babelTypes'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse, traverse } from '../../../../utils/babel'

export const JSON_MACROS = new Set([
  'defineAppJson',
  'definePageJson',
  'defineComponentJson',
  'defineSitemapJson',
  'defineThemeJson',
])
const JSON_MACRO_HINT_RE = /\bdefine(?:App|Page|Component|Sitemap|Theme)Json\s*\(/

export function mayContainJsonMacro(content: string) {
  return JSON_MACRO_HINT_RE.test(content)
}

function parseModule(content: string) {
  return babelParse(content, BABEL_TS_MODULE_PARSER_OPTIONS) as BabelFile
}

export function parseScriptSetupAst(content: string, filename: string, parse = parseModule): BabelFile {
  try {
    return parse(content)
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`解析 ${filename} 中的 <script setup> 失败：${message}`)
  }
}

/** 静态宏只需节点，仍检查整棵树中的嵌套宏。动态求值才构建作用域。 */
export function collectMacroCalls(ast: BabelFile, filename: string) {
  const macroNames = new Set<string>()
  const calls: t.CallExpression[] = []
  const top = new Set<t.Expression>()
  for (const statement of ast.program.body) {
    if (statement.type === 'ExpressionStatement') {
      top.add(statement.expression)
    }
  }
  t.traverseFast(ast, (node) => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier' || !JSON_MACROS.has(node.callee.name)) {
      return
    }
    if (!top.has(node)) {
      throw new Error(`${node.callee.name}() 必须在 <script setup> 顶层语句中使用（${filename}）。`)
    }
    macroNames.add(node.callee.name)
    calls.push(node)
  })
  return { macroNames, calls }
}

export function collectMacroCallPaths(ast: BabelFile, filename: string) {
  const macroNames = new Set<string>()
  const macroStatements: any[] = []

  traverse(ast, {
    CallExpression(path) {
      const callee = path.node.callee
      if (!t.isIdentifier(callee)) {
        return
      }
      if (!JSON_MACROS.has(callee.name)) {
        return
      }
      const isTopLevelStatement = path.parentPath?.isExpressionStatement() && path.parentPath.parentPath?.isProgram()
      if (!isTopLevelStatement) {
        throw new Error(`${callee.name}() 必须在 <script setup> 顶层语句中使用（${filename}）。`)
      }
      macroNames.add(callee.name)
      macroStatements.push(path.parentPath)
    },
  })

  return { macroNames, macroStatements }
}

export function assertSingleMacro(macroNames: Set<string>, filename: string) {
  if (macroNames.size > 1) {
    throw new Error(`同一个 <script setup> 仅能使用 ${[...JSON_MACROS].join(', ')} 中的一个（${filename}）。`)
  }
  return macroNames.values().next().value as string | undefined
}

export function findProgramPath(ast: BabelFile) {
  let programPath: any
  traverse(ast, {
    Program(path) {
      programPath = path
      path.stop()
    },
  })
  return programPath
}
