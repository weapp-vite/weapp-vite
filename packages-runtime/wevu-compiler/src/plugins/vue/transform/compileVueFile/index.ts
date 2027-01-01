import type { CompilerDiagnostic } from '../../../../types/diagnostics'
import type { CompileVueFileOptions, VueTransformResult } from './types'
import { WEVU_LEGACY_RENDERER_KEY } from '@weapp-core/constants'
import { compileScript } from 'vue/compiler-sfc'
import { createWevuRuntimeCapabilityMetadataFromBindingManifest } from '../../../../runtimeCapabilities'
import { CompilerDiagnosticError } from '../../../../types/diagnostics'
import { parseJsLike } from '../../../../utils/babel'
import { getMiniProgramTemplatePlatform } from '../../compiler/template'
import { getBindingManifestIncompleteReasons } from '../../compiler/template/bindingManifest'
import { usesNativeDeclarationContext } from '../../compiler/template/nativeDeclaration'
import { generateScopedId } from '../scopedId'
import { collectComponentSourceInfo } from './componentSources'
import { compileConfigPhase } from './config'
import { finalizeResult } from './finalize'
import { guardInitialSetupRender, wrapInitialSetupTemplate } from './initialRender'
import { isNativeDomCompilation } from './nativeDom'
import { analyzeNativeSlotContext } from './nativeSlotContext/index'
import { applyCompilerTemplateWrappers, mergeCompilerLayoutUsingComponents } from './pageLayout'
import { parseVueFile } from './parse'
import { withCompilerPhase } from './profile'
import { resolveSetupPropConflicts } from './propsProjection'
import { compileScriptPhase, resolveEffectivePropsDerivedKeys, resolveScriptSetupPropsAliases } from './script'
import { compileStylePhase } from './style'
import { compileTemplatePhase } from './template'
import { createTemplateRegistrationSignature } from './templateRegistration'

export { refreshVueFileJsonConfig } from './jsonOnly'

export type {
  AutoImportTagsOptions,
  AutoUsingComponentsOptions,
  CompileVueFileOptions,
  ResolvedUsingComponentInfo,
  ResolvedUsingComponentPath,
  VueTransformResult,
} from './types'

/**
 * 编译 Vue 单文件组件，输出脚本、模板、样式与配置结果。
 */
export async function compileVueFile(
  source: string,
  filename: string,
  options?: CompileVueFileOptions,
): Promise<VueTransformResult> {
  const parsed = await withCompilerPhase('parse', () => parseVueFile(source, filename, options))
  const sfcId = generateScopedId(filename)

  const result: VueTransformResult = {
    meta: {
      ...parsed.meta,
      styleBlocks: parsed.descriptor.styles,
      cssVars: parsed.descriptor.cssVars,
    },
  }

  const autoUsingComponents = (options?.autoUsingComponents?.enabled
    && (parsed.descriptor.scriptSetup || parsed.descriptor.script)
    && parsed.descriptor.template
    && options.autoUsingComponents.resolveUsingComponentPath)
    ? options.autoUsingComponents
    : undefined

  const autoImportTags = (options?.autoImportTags?.enabled
    && parsed.descriptor.template
    && options.autoImportTags.resolveUsingComponent)
    ? options.autoImportTags
    : undefined

  const componentSourceInfo = await withCompilerPhase('componentSource', () => collectComponentSourceInfo({
    descriptor: parsed.descriptor,
    descriptorForCompile: parsed.descriptorForCompile,
    filename,
    compileOptions: options,
    autoUsingComponents,
    autoImportTags,
    nativeScriptAnalysis: parsed.nativeScriptAnalysis,
  }))

  if (!parsed.isAppFile && usesNativeDeclarationContext({
    platform: options?.template?.platform ?? getMiniProgramTemplatePlatform(),
    scopedSlotsRequireProps: options?.template?.scopedSlotsRequireProps ?? options?.template?.scopedSlotsCompiler !== 'augmented',
    nativeSlotContext: options?.template?.nativeSlotContext === true,
  })) {
    const participation = await withCompilerPhase('nativeSlotContext', () => analyzeNativeSlotContext({
      descriptor: parsed.descriptor,
      filename,
      options,
      components: componentSourceInfo,
    }))
    options = {
      ...options,
      template: {
        ...options?.template,
        nativeSlotContext: participation.required,
        nativeSlotContextTags: participation.tags,
      },
    }
    result.meta!.nativeSlotContextDeps = participation.dependencies
  }

  const scriptCompiled = parsed.descriptor.script || parsed.descriptor.scriptSetup
    ? withCompilerPhase('compileScriptSfc', () => compileScript(parsed.descriptorForCompile, {
        id: sfcId,
        isProd: false,
      }))
    : undefined
  let compiledScriptAst: ReturnType<typeof parseJsLike> | undefined
  const getCompiledScriptAst = () => compiledScriptAst ??= parseJsLike(scriptCompiled!.content)
  const propsAliases = scriptCompiled
    ? resolveScriptSetupPropsAliases(scriptCompiled.bindings as Record<string, any> | undefined)
    : undefined
  const propsDerivedKeys = scriptCompiled
    ? resolveEffectivePropsDerivedKeys(scriptCompiled.bindings as Record<string, any> | undefined, scriptCompiled.content, getCompiledScriptAst)
    : undefined
  const propsAnalysis = scriptCompiled
    ? await withCompilerPhase('scriptPreparation', () => resolveSetupPropConflicts({
        script: scriptCompiled.content,
        bindings: scriptCompiled.bindings,
        getScriptAst: getCompiledScriptAst,
        filename,
        source: options?.sfcSrc,
      }))
    : undefined
  const scriptSetupPropConflicts = propsAnalysis?.conflicts
  if (propsAnalysis?.dependencies.length) {
    result.meta!.propsAnalysisDeps = propsAnalysis.dependencies
  }

  const styleCompiled = await withCompilerPhase('style', () => compileStylePhase(parsed.descriptor, filename, result, options?.style))
  const hasCssVarsRuntime = parsed.descriptor.cssVars.length > 0 || options?.stabilizeCssVarsRuntime === true

  const scopedId = parsed.descriptor.styles.some(style => style.scoped)
    ? `data-v-${sfcId}`
    : undefined
  const baseTemplateOptions = parsed.isAppFile
    ? {
        ...options?.template,
        isPage: options?.isPage,
        runtimeBindingManifest: options?.runtimeBindingManifest,
        propsAliases,
        propsDerivedKeys,
        scriptSetupBindings: scriptCompiled?.bindings as Record<string, unknown> | undefined,
        scriptSetupPropConflicts,
        scopedSlotsRequireProps: true,
        scopeId: scopedId,
        slottedScopeId: scopedId && styleCompiled.usesSlotted ? `${scopedId}-s` : undefined,
        cssVars: hasCssVarsRuntime,
      }
    : {
        ...options?.template,
        isPage: options?.isPage,
        runtimeBindingManifest: options?.runtimeBindingManifest,
        propsAliases,
        propsDerivedKeys,
        scriptSetupBindings: scriptCompiled?.bindings as Record<string, unknown> | undefined,
        scriptSetupPropConflicts,
        scopeId: scopedId,
        slottedScopeId: scopedId && styleCompiled.usesSlotted ? `${scopedId}-s` : undefined,
        cssVars: hasCssVarsRuntime,
      }

  const templateOptions = componentSourceInfo.wevuComponentTags.size
    ? {
        ...baseTemplateOptions,
        wevuComponentTags: componentSourceInfo.wevuComponentTags,
        componentNameMap: componentSourceInfo.componentNameMap,
        miniProgramComponentTags: componentSourceInfo.miniProgramComponentTags,
      }
    : {
        ...baseTemplateOptions,
        wevuComponentTags: [],
        componentNameMap: componentSourceInfo.componentNameMap,
        miniProgramComponentTags: componentSourceInfo.miniProgramComponentTags,
      }

  const templateCompiled = withCompilerPhase('template', () => compileTemplatePhase(
    parsed.descriptor,
    filename,
    source,
    parsed.templateResolvedId,
    templateOptions,
    result,
    options?.bindingManifestSourceFile,
  ))
  if (options?.autoSetDataPick && templateCompiled) {
    const incompleteReasons = getBindingManifestIncompleteReasons(templateCompiled.bindingManifest)
    if (incompleteReasons.length) {
      const reasonMessages: Record<typeof incompleteReasons[number], string> = {
        'scoped-slot-manifest-incomplete': '作用域插槽绑定清单不完整',
        'dynamic-scoped-slot-owner-path': '作用域插槽 owner 依赖没有静态属性路径',
        'template-compilation-failed': '模板编译失败，已使用完整快照回退',
      }
      const diagnostic = {
        code: 'WV1011',
        severity: 'warning',
        message: `autoSetDataPick 已启用，但 ${filename} 未生成 setData.pick 自动计划。绑定清单不完整，原因：${incompleteReasons.map(reason => reasonMessages[reason]).join('，')}。手动配置的 setData.pick 不受影响。`,
        filename,
        source: 'template',
      } as const
      templateCompiled.diagnostics.push(diagnostic)
    }
  }
  if (templateCompiled?.diagnostics.length) {
    result.diagnostics = templateCompiled.diagnostics
    let fatalDiagnostic: CompilerDiagnostic | undefined
    for (const diagnostic of templateCompiled.diagnostics) {
      options?.warn?.(diagnostic.message)
      if (diagnostic.severity === 'error') {
        fatalDiagnostic ??= diagnostic
      }
    }
    if (fatalDiagnostic) {
      throw new CompilerDiagnosticError(fatalDiagnostic)
    }
  }

  if (templateCompiled && result.template && (options?.pageLayout || options?.appShell)) {
    result.template = applyCompilerTemplateWrappers({
      template: result.template,
      manifest: templateCompiled.bindingManifest,
      platform: templateOptions.platform ?? getMiniProgramTemplatePlatform(),
      pageLayout: options.pageLayout,
      appShell: options.appShell,
    })
    templateCompiled.code = result.template
    templateCompiled.runtimeCapabilities = createWevuRuntimeCapabilityMetadataFromBindingManifest(
      templateCompiled.bindingManifest,
    )
  }
  const deferInitialRender = options?.setupInitialRenderBarrier !== false
    && !parsed.isAppFile
    && !isNativeDomCompilation(options)
    && templateCompiled
    && guardInitialSetupRender(templateCompiled, scriptCompiled?.bindings)
  const scriptPhase = await withCompilerPhase('script', () => compileScriptPhase(
    parsed.descriptor,
    parsed.descriptorForCompile,
    filename,
    options,
    autoUsingComponents,
    templateCompiled,
    parsed.isAppFile,
    componentSourceInfo,
    scriptCompiled,
    {
      propsAliases,
      propsDerivedKeys,
      cssModules: result.cssModules,
    },
    source,
    parsed.scriptPreprocessMap,
    parsed.nativeScriptAnalysis,
  ))
  result.script = scriptPhase.script
  result.scriptMap = scriptPhase.scriptMap
  if (scriptPhase.componentStyleOptions) {
    result.meta!.componentStyleOptions = scriptPhase.componentStyleOptions
  }
  if (scriptPhase.runtimeCapabilities) {
    result.meta!.runtimeCapabilities = scriptPhase.runtimeCapabilities
  }
  if (scriptPhase.template) {
    result.template = scriptPhase.template
  }
  if (scriptPhase.bindingManifest) {
    result.bindingManifest = scriptPhase.bindingManifest
  }
  if (scriptPhase.diagnostics?.length) {
    result.diagnostics = [...(result.diagnostics ?? []), ...scriptPhase.diagnostics]
  }

  await withCompilerPhase('config', () => compileConfigPhase({
    pageContext: { options, source },
    descriptor: parsed.descriptor,
    filename,
    autoUsingComponentsMap: scriptPhase.autoUsingComponentsMap,
    autoImportTagsMap: componentSourceInfo.autoImportTagsMap,
    autoUsingComponents,
    autoImportTags,
    jsonDefaults: parsed.jsonDefaults as Record<string, any> | undefined,
    mergeJson: parsed.mergeJson,
    scriptSetupMacroConfig: parsed.scriptSetupMacroConfig,
    result,
    warn: options?.warn,
  }))
  result.config = mergeCompilerLayoutUsingComponents(
    result.config,
    options?.pageLayout,
    options?.appShell,
  )

  result.meta!.jsonConfigCache = {
    autoUsingComponentsMap: { ...scriptPhase.autoUsingComponentsMap },
    autoImportTagsMap: componentSourceInfo.autoImportTagsMap
      ? { ...componentSourceInfo.autoImportTagsMap }
      : undefined,
  }

  withCompilerPhase('finalize', () => finalizeResult(result, {
    scriptSetupMacroHash: parsed.scriptSetupMacroHash,
    defineOptionsHash: parsed.defineOptionsHash,
  }))

  if (!parsed.isAppFile && isNativeDomCompilation(options) && options?.isPage && result.template) {
    result.template = `<block tt:if="{{${WEVU_LEGACY_RENDERER_KEY}}}">${result.template}</block>`
  }

  if (deferInitialRender && result.template) {
    const platform = templateOptions.platform ?? getMiniProgramTemplatePlatform()
    result.template = wrapInitialSetupTemplate(result.template, platform)
  }

  const signature = createTemplateRegistrationSignature(parsed.descriptor, result.template)
  if (scriptPhase.jsx) {
    result.meta!.jsxDependencies = scriptPhase.jsx.dependencies
    result.meta!.jsxDynamicIslands = scriptPhase.jsx.dynamicIslands
    result.meta!.templateRegistrationSignature = `${signature}:${scriptPhase.jsx.signature}`
  }
  else {
    result.meta!.templateRegistrationSignature = signature
  }

  return result
}
