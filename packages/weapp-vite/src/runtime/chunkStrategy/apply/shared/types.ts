import type { OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import type { SharedChunkStrategy } from '../../../../types'

export interface SharedChunkDuplicateDetail {
  fileName: string
  importers: string[]
}

export interface SharedChunkDuplicatePayload {
  sharedFileName: string
  duplicates: SharedChunkDuplicateDetail[]
  ignoredMainImporters?: string[]
  requiresRuntimeLocalization?: boolean
  chunkBytes?: number
  redundantBytes?: number
  retainedInMain?: boolean
  /** 原 chunk 所在分包；仅在分包 chunk 被其他分包引用、复制到引用方分包时提供 */
  sourceRoot?: string
}

export type SharedChunkFallbackReason = 'main-package' | 'no-subpackage'

export interface SharedChunkFallbackPayload {
  sharedFileName: string
  finalFileName: string
  reason: SharedChunkFallbackReason
  importers: string[]
}

export interface ApplySharedChunkStrategyOptions {
  onEmitChunk?: (fileName: string, chunk: OutputChunk) => void
  strategy: SharedChunkStrategy
  subPackageRoots: Iterable<string>
  onDuplicate?: (payload: SharedChunkDuplicatePayload) => void
  onFallback?: (payload: SharedChunkFallbackPayload) => void
}

export interface SharedChunkRuntimeContext {
  onEmitChunk?: (fileName: string, chunk: OutputChunk) => void
  pluginContext: PluginContext
  bundle: OutputBundle
  subPackageRoots: string[]
  reservedFileNames: Set<string>
  localizedDuplicateFileMap: Map<string, string>
}
