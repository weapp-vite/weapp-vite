import { parseJsLike } from './babel'

export type AstEngineName = 'babel' | 'oxc'

export function collectFeatureFlagsFromCode() {
  return {}
}

export function parseJsLikeWithEngine(source: string) {
  return {
    engine: 'babel' as const,
    ast: parseJsLike(source),
  }
}

/** 浏览器构建只提供 Babel，保留编译器原有导入扫描。 */
export function analyzeScriptSetupImportsFromCode() {
  return { status: 'failed' as const, imports: [] }
}
