import type { AstEngineName } from '@weapp-vite/ast'
import type { WeappViteConfig } from '../types'
import { rawTransferSupported } from 'oxc-parser'

export { collectComponentPropsFromCode } from './operations/componentProps'
export type { ComponentPropMap } from './operations/componentProps'
export { collectOnPageScrollPerformanceWarnings } from './operations/onPageScroll'
export { mayContainPlatformApiAccess, mayContainPlatformApiIdentifierByText, platformApiIdentifiers } from './operations/platformApi'
export { collectRequireTokens, mayContainStaticRequireLiteral } from './operations/require'
export type { DynamicImportToken, RequireCallbackToken, RequireToken } from './operations/require'
export { analyzeScriptSetupImportsFromCode, collectScriptSetupImportsFromCode } from './operations/scriptSetupImports'
export type { ScriptSetupImport, ScriptSetupImportAnalysis } from './operations/scriptSetupImports'
export { analyzeScript, analyzeScripts } from '@weapp-vite/ast'
export { analyzeNpmChunksWithNative, isPlatformApiIdentifier } from '@weapp-vite/ast'
export type {
  NativeNpmChunkAnalysis,
  NativeNpmChunkAnalysisInput,
  NativeNpmLocalRootFact,
  NativeNpmPlatformApiFact,
  NativeNpmRequireFact,
} from '@weapp-vite/ast'
export { babelAstEngine, oxcAstEngine } from '@weapp-vite/ast'
export { parseJsLikeWithEngine } from '@weapp-vite/ast'
export type { ScriptAnalysisBatchInput, ScriptAnalysisResult } from '@weapp-vite/ast'
export type { AstEngineName, AstParserLike, WeappAstConfig } from '@weapp-vite/ast'

/**
 * 解析 AST 引擎配置。
 */
export function resolveAstEngine(config?: Pick<WeappViteConfig, 'ast'>): AstEngineName {
  return config?.ast?.engine ?? 'babel'
}

/** 仅导入扫描优先使用经过验证的快速传输，其他操作保持原有默认引擎。 */
export function resolveSetupImportEngine(config?: Pick<WeappViteConfig, 'ast'>): AstEngineName {
  if (config?.ast?.engine) {
    return config.ast.engine
  }
  try {
    return rawTransferSupported() ? 'oxc' : 'babel'
  }
  catch {
    return 'babel'
  }
}
