export { builtinComponentsSet, isBuiltinComponent } from './auto-import-components/builtin'
export { createRuntimeBindingManifest } from './bindingManifest'
export * from './constants'
export {
  collectPageMetaCallsFromPrograms,
  extractPageDeclaration,
  extractPageDeclarationWithDependencies,
  mayContainPageDeclaration,
  mayContainPageMeta,
  stripPageDeclaration,
} from './pageDeclaration'
export type {
  ExtractPageDeclarationWithDependenciesResult,
  StaticPageDeclaration,
  StaticPageMeta,
  StaticRouteValue,
} from './pageDeclaration'
export { compileJsxFile } from './plugins/jsx/compileJsxFile'
export { isUniAppCompatibilityFile, transformUniAppConditionalCode, transformUniAppSource } from './plugins/uniApp'
export type { TransformUniAppSourceOptions, UniAppCompatibilityTarget } from './plugins/uniApp'

export {
  clearFileCaches,
  invalidateFileCache,
  isInvalidate,
  loadCache,
  mtimeCache,
  pathExists,
  readFile,
} from './plugins/utils/cache'
export {
  getSfcCheckMtime,
  parseVueSfc,
  preprocessScriptSetupSrc,
  preprocessScriptSrc,
  readAndParseSfc,
  resolveSfcBlockSrc,
  restoreScriptSetupSrc,
  restoreScriptSrc,
} from './plugins/utils/vueSfc'
export type { ReadAndParseSfcOptions, ResolveSfcBlockSrcOptions } from './plugins/utils/vueSfc'
export {
  compileVueStyleToWxss as compileStyle,
  compileVueStyleToWxss,
  transformNestedWxssVars,
  transformVueDeepSelectors,
} from './plugins/vue/compiler/style'
export type { StyleCompileOptions, StyleCompileResult } from './plugins/vue/compiler/style'
export { compileVueTemplateToWxml as compileTemplate, compileVueTemplateToWxml } from './plugins/vue/compiler/template'
export type { MiniProgramPlatform, TemplateCompileOptions, TemplateCompileResult } from './plugins/vue/compiler/template'
export {
  alipayPlatform,
  defaultMiniProgramPlatform,
  defaultMiniProgramTemplatePlatform,
  defaultPlatform,
  getDefaultMiniProgramPlatform,
  getDefaultMiniProgramTemplatePlatform,
  getMiniProgramTemplatePlatform,
  swanPlatform,
  ttPlatform,
  wechatPlatform,
} from './plugins/vue/compiler/template'
export {
  buildClassStyleWxsTag,
  CLASS_STYLE_WXS_FILE,
  CLASS_STYLE_WXS_MODULE,
  getClassStyleWxsSource,
  resolveClassStyleWxsLocation,
} from './plugins/vue/compiler/template/classStyleRuntime'
export type {
  BindingCondition,
  ClassStyleBinding,
  ClassStyleRuntime,
  ForParseResult,
  InlineExpressionAsset,
  ScopedSlotComponentAsset,
  SlotFallbackWrapperComponentAsset,
  SlotFallbackWrapperStrategy,
  TemplateRefBinding,
} from './plugins/vue/compiler/template/types'

export {
  classifyVueSfcBlockChanges,
  resolveVueSfcHasTemplate,
  resolveVueSfcHmrSignatures,
  resolveVueSfcNonJsonSignature,
  resolveVueSfcScriptSignature,
  resolveVueSfcStyleIndependentSignature,
  resolveVueSfcTailwindContentSignature,
  VUE_SFC_BLOCK_TYPES,
} from './plugins/vue/hmr/sfcSignature'
export type {
  VueSfcBlockChanges,
  VueSfcBlockSignatures,
  VueSfcBlockType,
  VueSfcHmrSignatures,
} from './plugins/vue/hmr/sfcSignature'
export { buildClassStyleComputedCode } from './plugins/vue/transform/classStyleComputed'
export { compileVueFile as compileSfc, compileVueFile, refreshVueFileJsonConfig } from './plugins/vue/transform/compileVueFile'
export type {
  AutoImportTagsOptions,
  AutoUsingComponentsOptions,
  CompileVueFileOptions,
  ResolvedUsingComponentInfo,
  ResolvedUsingComponentPath,
  VueTransformResult,
} from './plugins/vue/transform/compileVueFile'
export { compileConfigBlocks, evaluateJsLikeConfig, isJsonLikeLang, normalizeConfigLang, resolveJsLikeLang } from './plugins/vue/transform/config'
export type { JsLikeLang } from './plugins/vue/transform/config'
export { extractJsonMacroFromScriptSetup, mayContainJsonMacro, stripJsonMacroCallsFromCode } from './plugins/vue/transform/jsonMacros'
export { createJsonMerger, mergeJsonWithStrategy } from './plugins/vue/transform/jsonMerge'

export { generateScopedId } from './plugins/vue/transform/scopedId'
export { transformScript, transformScript as transformSfcScript } from './plugins/vue/transform/script'
export type { TransformResult, TransformScriptOptions } from './plugins/vue/transform/script'
export { transformJsxDependencyImports } from './plugins/vue/transform/transformScript/imports'

export {
  collectTargetOptionsObjectsFromCode,
  collectWevuFeaturesFromCodeReachableImports,
  collectWevuPageFeatureFlags,
  collectWevuPageFeatureFlagsFromCode,
  createPageEntryMatcher,
  injectWevuPageFeatureFlagsIntoOptionsObject,
  injectWevuPageFeaturesInJs,
  injectWevuPageFeaturesInJsWithResolver,
} from './plugins/wevu/pageFeatures'
export type { ModuleResolver, WevuPageFeatureFlag, WevuPageHookName } from './plugins/wevu/pageFeatures'
export type {
  WevuBindingDependencyV1,
  WevuBindingKind,
  WevuBindingManifestFeaturesV1,
  WevuBindingManifestV1,
  WevuBindingRecordV1,
  WevuBindingScopeV1,
  WevuBindingUpdateMode,
  WevuRuntimeBindingManifestMode,
  WevuRuntimeBindingManifestV1,
  WevuRuntimeBindingRecordV1,
} from './types/bindingManifest'
export type { ComponentStyleOptions, ComponentStylePrimitive, StaticComponentStyleOption } from './types/componentStyleOptions'
export { CompilerDiagnosticError } from './types/diagnostics'
export type {
  CompilerDiagnostic,
  CompilerDiagnosticCode,
  CompilerDiagnosticSeverity,
  CompilerDiagnosticSource,
  SourcePosition,
  SourceSpan,
} from './types/diagnostics'
export type { JsonConfig, JsonMergeContext, JsonMergeFunction, JsonMergeStage, JsonMergeStrategy } from './types/json'

export type {
  CompilerAppShell,
  CompilerLayoutPropValue,
  CompilerPageLayout,
  CompilerPageLayoutPlan,
} from './types/pageLayout'
export type { MpPlatform } from './types/platform'

export type { WevuDefaults } from './types/wevu'
export { createBaseLibraryHintState } from './utils/baseLibrary'
export type { BaseLibraryHintState } from './utils/baseLibrary'

export {
  collectVueTemplateTags,
  isAutoImportCandidateTag,
  RESERVED_VUE_COMPONENT_TAGS,
  VUE_COMPONENT_TAG_RE,
} from './utils/vueTemplateTags'
export type { CollectVueTemplateTagsOptions } from './utils/vueTemplateTags'

export type { AstEngineName } from '@weapp-vite/ast'
