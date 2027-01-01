import type { File, Statement } from '@weapp-vite/ast/babelTypes'
import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import { createHash } from 'node:crypto'
import { collectKeptStatementPaths } from './analyze'
import { evaluateScriptSetupJsonMacro } from './execute'
import { assertSingleMacro, collectMacroCallPaths, findProgramPath, mayContainJsonMacro, parseScriptSetupAst } from './parse'
import { stripJsonMacroCallsFromCode, stripScriptSetupMacroStatements } from './rewrite'
import { resolveStaticJsonMacroConfig } from './static'

interface JsonMacroExtractionOptions {
  merge?: (target: Record<string, any>, source: Record<string, any>) => Record<string, any> | void
  preambleContent?: string
}

interface JsonMacroExtractionResult {
  stripped: string
  config?: Record<string, any>
  macroHash?: string
  dependencies?: string[]
  /** 仅在配置完全由静态字面量产生且未调用自定义合并函数时提供。 */
  isStatic?: true
}

interface ScriptSetupSourceMapOptions {
  source: string
  sourceFile: string
  offset: number
}

type JsonMacroExtractionResultWithMap = JsonMacroExtractionResult & {
  map?: EncodedSourceMapLike
  statements?: Statement[]
}

async function evaluateJsonMacroConfig(
  content: string,
  filename: string,
  lang?: string,
  options?: JsonMacroExtractionOptions,
): Promise<{ config?: Record<string, any>, dependencies: string[] } | undefined> {
  const contentForEval = options?.preambleContent
    ? `${options.preambleContent}\n${content}`
    : content
  const ast = parseScriptSetupAst(contentForEval, filename)
  const { macroNames, macroStatements } = collectMacroCallPaths(ast, filename)
  const macroName = assertSingleMacro(macroNames, filename)
  if (!macroName || !macroStatements.length) {
    return undefined
  }

  const programPath = findProgramPath(ast)
  if (!programPath) {
    return undefined
  }

  const { bodyPaths, keptStatementPaths } = collectKeptStatementPaths(programPath, macroStatements)

  return await evaluateScriptSetupJsonMacro({
    preambleContent: options?.preambleContent,
    originalContent: content,
    filename,
    lang,
    macroName,
    macroStatements,
    bodyPaths,
    keptStatementPaths,
    options,
  })
}

async function extractJsonMacroFromScriptSetupInternal(
  content: string,
  filename: string,
  lang?: string,
  options?: JsonMacroExtractionOptions,
  sourceMap?: ScriptSetupSourceMapOptions,
  parsed?: File,
): Promise<JsonMacroExtractionResultWithMap> {
  if (!mayContainJsonMacro(content)) {
    return { stripped: content }
  }

  const ast = parsed ?? parseScriptSetupAst(content, filename)

  const rewrite = stripScriptSetupMacroStatements(
    content,
    ast,
    filename,
    sourceMap,
  )
  if (!rewrite.calls.size) {
    return { stripped: content }
  }
  const result: JsonMacroExtractionResultWithMap = {
    get stripped() { return rewrite.stripped },
  }
  if (sourceMap) {
    Object.defineProperty(result, 'map', { enumerable: true, get: () => rewrite.map })
  }
  if (parsed) {
    result.statements = rewrite.statements
  }
  result.macroHash = createHash('sha256')
    .update(rewrite.macroStatementSources.join('\n'))
    .digest('hex')
    .slice(0, 12)

  const staticConfig = resolveStaticJsonMacroConfig(rewrite.calls, options)
  if (staticConfig) {
    result.config = Object.keys(staticConfig).length ? staticConfig : undefined
    result.dependencies = []
    if (!options?.merge) {
      result.isStatic = true
    }
    return result
  }

  const evaluated = await evaluateJsonMacroConfig(content, filename, lang, options)
  if (evaluated) {
    result.config = evaluated.config
    result.dependencies = evaluated.dependencies
  }
  return result
}

/**
 * 从 `<script setup>` 中提取 JSON 宏配置并返回剥离后的代码。
 */
export async function extractJsonMacroFromScriptSetup(
  content: string,
  filename: string,
  lang?: string,
  options?: JsonMacroExtractionOptions,
): Promise<JsonMacroExtractionResult> {
  return await extractJsonMacroFromScriptSetupInternal(content, filename, lang, options)
}

/** @internal */
export async function extractJsonMacroFromScriptSetupWithSourceMap(
  content: string,
  filename: string,
  lang: string | undefined,
  options: JsonMacroExtractionOptions | undefined,
  sourceMap: ScriptSetupSourceMapOptions | undefined,
  parsed?: File,
) {
  return await extractJsonMacroFromScriptSetupInternal(content, filename, lang, options, sourceMap, parsed)
}

export { stripJsonMacroCallsFromCode }
export { mayContainJsonMacro }
