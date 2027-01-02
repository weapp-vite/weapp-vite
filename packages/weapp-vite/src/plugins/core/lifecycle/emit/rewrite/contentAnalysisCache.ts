import type { NativeNpmChunkAnalysis, ScriptAnalysisResult } from '../../../../../ast'

export interface ContentScriptAnalysis {
  analysis: Pick<ScriptAnalysisResult, 'hasPlatformApiAccess' | 'hasStaticRequireLiteral'>
  npmChunkAnalysis?: NativeNpmChunkAnalysis
}

interface ContentEntry {
  value: ContentScriptAnalysis
  localRoot?: {
    importees: readonly string[]
    platformChecked: boolean
  }
}

/** 仅保存源码决定的分析事实，不保存 chunk、AST、hook 或构建上下文。 */
export class ContentAnalysisCache {
  private readonly entries = new Map<string, ContentEntry>()
  private codeBytes = 0

  constructor(
    private readonly maxEntries = 256,
    private readonly maxCodeBytes = 8 * 1024 * 1024,
  ) {}

  get(code: string, engine: 'babel' | 'oxc' = 'babel', filename = '') {
    const key = `${engine}\0${filename}\0${code}`
    const value = this.entries.get(key)
    if (value) {
      this.entries.delete(key)
      this.entries.set(key, value)
    }
    return value?.value
  }

  /** 批量预热按文件名保存，单独分析使用空文件名；仅在对应源码仍驻留时附加字面量。 */
  localRootEntry(code: string, engine: 'babel' | 'oxc' = 'babel', filename: string) {
    return this.entries.get(`${engine}\0${filename}\0${code}`) ?? this.entries.get(`${engine}\0\0${code}`)
  }

  set(code: string, engine: 'babel' | 'oxc' | undefined, value: ContentScriptAnalysis, filename = '') {
    // native parser 由文件名确定 SourceType，不能混用相同字节的 cjs/mjs/ts 事实。
    const key = `${engine ?? 'babel'}\0${filename}\0${code}`
    const bytes = key.length * 2
    if (this.maxEntries <= 0 || bytes > this.maxCodeBytes) {
      return
    }
    if (this.entries.delete(key)) {
      this.codeBytes -= bytes
    }
    this.entries.set(key, { value })
    this.codeBytes += bytes
    while (this.entries.size > this.maxEntries || this.codeBytes > this.maxCodeBytes) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) {
        break
      }
      this.entries.delete(oldest)
      this.codeBytes -= oldest.length * 2
    }
  }
}
