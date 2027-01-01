import type { File, Statement } from '@weapp-vite/ast/babelTypes'
import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import * as t from '@weapp-vite/ast/babelTypes'
import MagicString from 'magic-string'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse, parseJsLike, traverse } from '../../../../utils/babel'
import { assertSingleMacro, JSON_MACROS } from './parse'

/**
 * 移除 `<script setup>` 中的 JSON 宏语句，返回剥离后的代码与宏源码片段。
 */
export function stripScriptSetupMacroStatements(
  content: string,
  ast: File,
  filename: string,
  sourceMap?: {
    source: string
    sourceFile: string
    offset: number
  },
): {
  stripped: string
  statements: Statement[]
  calls: Set<t.CallExpression>
  macroStatementSources: string[]
  map?: EncodedSourceMapLike
} {
  const statements: Statement[] = []
  const calls = new Set<t.CallExpression>()
  const macroStatementSources: string[] = []

  for (const statement of ast.program.body) {
    if (!t.isExpressionStatement(statement)) {
      continue
    }
    const expr = statement.expression
    if (!t.isCallExpression(expr) || !t.isIdentifier(expr.callee)) {
      continue
    }
    const name = expr.callee.name
    if (!JSON_MACROS.has(name)) {
      continue
    }
    calls.add(expr)

    if (typeof statement.start === 'number' && typeof statement.end === 'number') {
      macroStatementSources.push(content.slice(statement.start, statement.end))
      statements.push(statement)
    }
  }

  // 静态提取只需验证调用位置。仍检查所有子树（包括宏的参数），动态求值才构建绑定和 NodePath。
  const names = new Set<string>()
  t.traverseFast(ast, (node) => {
    if (t.isCallExpression(node) && t.isIdentifier(node.callee) && JSON_MACROS.has(node.callee.name)) {
      if (!calls.has(node)) {
        throw new Error(`${node.callee.name}() 必须在 <script setup> 顶层语句中使用（${filename}）。`)
      }
      names.add(node.callee.name)
    }
  })
  const macroName = assertSingleMacro(names, filename)
  for (const call of calls) {
    if (call.arguments.length !== 1) {
      throw new Error(`${macroName}() 在 ${filename} 中必须且只能传 1 个参数。`)
    }
  }

  // JSX 入口直接消费已确认的语句节点；只有需要剥离文本或位置映射时才构造 MagicString。
  let rewritten: MagicString | undefined
  function rewrite() {
    if (!rewritten) {
      rewritten = sourceMap
        ? new MagicString(sourceMap.source, { offset: sourceMap.offset })
        : new MagicString(content)
      for (const statement of statements) {
        rewritten.remove(statement.start!, statement.end!)
      }
    }
    return rewritten
  }
  let stripped: string | undefined
  let map: EncodedSourceMapLike | undefined
  return {
    statements,
    calls,
    macroStatementSources,
    get stripped() {
      if (!statements.length) {
        return content
      }
      return stripped ??= sourceMap ? rewrite().slice(0, content.length) : rewrite().toString()
    },
    get map() {
      if (!sourceMap || !statements.length) {
        return undefined
      }
      return map ??= rewrite().generateMap({
        hires: true,
        includeContent: true,
        source: sourceMap.sourceFile,
      }) as EncodedSourceMapLike
    },
  }
}

/**
 * 从任意代码中拆分 JSON 宏调用与运行时代码。
 */
export function splitJsonMacroCallsFromCode(code: string, filename: string) {
  let ast: File
  try {
    ast = babelParse(code, BABEL_TS_MODULE_PARSER_OPTIONS)
  }
  catch (error) {
    try {
      ast = parseJsLike(code)
    }
    catch (fallbackError) {
      const message = error instanceof Error ? error.message : String(error)
      const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
      throw new Error(
        `解析 ${filename} 的编译脚本失败：${message}；兜底解析失败：${fallbackMessage}`,
      )
    }
  }

  const ms = new MagicString(code)
  const macroSources: string[] = []

  traverse(ast, {
    ExpressionStatement(path) {
      const expr = path.node.expression
      if (!t.isCallExpression(expr) || !t.isIdentifier(expr.callee)) {
        return
      }
      if (!JSON_MACROS.has(expr.callee.name)) {
        return
      }

      const start = path.node.start
      const end = path.node.end
      if (typeof start === 'number' && typeof end === 'number') {
        macroSources.push(code.slice(start, end))
        ms.remove(start, end)
      }
    },
  })

  return {
    macroSources,
    stripped: ms.toString(),
  }
}

/**
 * 从任意代码中剥离 JSON 宏调用。
 */
export function stripJsonMacroCallsFromCode(code: string, filename: string) {
  return splitJsonMacroCallsFromCode(code, filename).stripped
}
