import { resetTakeImportRegistry } from './state'

export { applyRuntimeChunkLocalization, applySharedChunkStrategy, applyVendorChunkLocalization } from './apply'
export type {
  ApplyRuntimeChunkLocalizationOptions,
  ApplySharedChunkStrategyOptions,
  ApplyVendorChunkLocalizationOptions,
  RuntimeChunkDuplicateDetail,
  RuntimeChunkDuplicatePayload,
  SharedChunkDuplicateDetail,
  SharedChunkDuplicatePayload,
  SharedChunkFallbackPayload,
  SharedChunkFallbackReason,
  VendorChunkLocalizationDetail,
} from './apply'
export {
  DEFAULT_SHARED_CHUNK_STRATEGY,
  SHARED_CHUNK_VIRTUAL_PREFIX,
  SUB_PACKAGE_SHARED_DIR,
} from './constants'
export { resolveSharedChunkName } from './naming'
export type { ResolveSharedChunkNameOptions } from './naming'
export { markTakeModuleImporter, resetTakeImportRegistry } from './state'

/**
 * @internal
 */
export function __clearSharedChunkDiagnosticsForTest() {
  resetTakeImportRegistry()
}
