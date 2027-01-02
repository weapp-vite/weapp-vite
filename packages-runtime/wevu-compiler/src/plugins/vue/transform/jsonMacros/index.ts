import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import { createHash } from 'node:crypto'
import { collectKeptStatementPaths } from './analyze'
import { evaluateScriptSetupJsonMacro } from './execute'
import { assertSingleMacro, collectMacroCallPaths, collectMacroCalls, findProgramPath, mayContainJsonMacro, parseScriptSetupAst } from './parse'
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
}

function withSourceMap(
  result: JsonMacroExtractionResult,
  rewrite: { map?: EncodedSourceMapLike },
): JsonMacroExtractionResultWithMap {
  if (!('map' in rewrite)) {
    return result
  }
  return {
    ...result,
    get map() {
      return rewrite.map
    },
  }
}

async function evaluateJsonMacroConfig(
  content: string,
  originalAst: ReturnType<typeof parseScriptSetupAst>,
  filename: string,
  lang?: string,
  options?: JsonMacroExtractionOptions,
): Promise<{ config?: Record<string, any>, dependencies: string[] } | undefined> {
  const contentForEval = options?.preambleContent
    ? `${options.preambleContent}\n${content}`
    : content
  const ast = contentForEval === content ? originalAst : parseScriptSetupAst(contentForEval, filename)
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
  parse?: (source: string) => ReturnType<typeof parseScriptSetupAst>,
): Promise<JsonMacroExtractionResultWithMap> {
  if (!mayContainJsonMacro(content)) {
    return { stripped: content }
  }

  const ast = parseScriptSetupAst(content, filename, parse)
  const { macroNames, calls } = collectMacroCalls(ast, filename)
  assertSingleMacro(macroNames, filename)

  const rewrite = stripScriptSetupMacroStatements(
    content,
    ast,
    filename,
    sourceMap,
  )
  const { stripped, macroStatementSources } = rewrite
  if (macroNames.size === 0) {
    return withSourceMap({ stripped }, rewrite)
  }

  const macroHash = createHash('sha256')
    .update(macroStatementSources.join('\n'))
    .digest('hex')
    .slice(0, 12)

  const staticConfig = resolveStaticJsonMacroConfig(calls, options)
  if (staticConfig) {
    return withSourceMap({
      stripped,
      config: Object.keys(staticConfig).length ? staticConfig : undefined,
      macroHash,
      dependencies: [],
      ...(options?.merge ? {} : { isStatic: true as const }),
    }, rewrite)
  }

  const result = await evaluateJsonMacroConfig(content, ast, filename, lang, options)
  return withSourceMap(
    result
      ? { stripped, config: result.config, macroHash, dependencies: result.dependencies }
      : { stripped, macroHash },
    rewrite,
  )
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
  parse?: (source: string) => ReturnType<typeof parseScriptSetupAst>,
) {
  return await extractJsonMacroFromScriptSetupInternal(content, filename, lang, options, sourceMap, parse)
}

export { stripJsonMacroCallsFromCode }
export { mayContainJsonMacro }
