import type { NativeCompilerScriptAnalysis } from '@weapp-vite/ast'
import type { SFCDescriptor } from 'vue/compiler-sfc'
import type { WevuRuntimeCapabilityMetadata } from '../../../../runtimeCapabilities'
import type { WevuBindingManifestV1 } from '../../../../types/bindingManifest'
import type { ComponentStyleOptions } from '../../../../types/componentStyleOptions'
import type { CompilerDiagnostic } from '../../../../types/diagnostics'
import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import type { WevuPageFeatureFlag } from '../../../wevu/pageFeatures/types'
import type { TemplateCompileResult } from '../../compiler/template'
import type { ComponentSourceInfo } from './componentSources'
import type { AutoUsingComponentsOptions, CompileVueFileOptions } from './types'
import * as t from '@weapp-vite/ast/babelTypes'
import { compileScript } from 'vue/compiler-sfc'
import { WE_VU_PAGE_HOOK_TO_FEATURE } from '../../../../constants'
import { createWevuRuntimeCapabilityMetadata, createWevuRuntimeCapabilityMetadataFromBindingManifest, mergeWevuRuntimeCapabilityMetadata } from '../../../../runtimeCapabilities'
import { parseJsLike, traverse } from '../../../../utils/babel'
import { composeSourceMaps } from '../../../../utils/sourcemap'
import { createJsxDiagnostics, reportJsxDiagnostics } from '../../../jsx/compileJsx/diagnostics'
import { needsJsxTransform, prepareJsxScript } from '../../../jsx/compileJsx/script'
import { compileJsxTemplateAndCollectComponents } from '../../../jsx/compileJsx/template'
import { resolveJsxEntryTypes } from '../../../jsx/resolveJsxProps'
import { createJsxTemplateRegistrationSignature } from '../../../jsx/templateRegistration'
import { getMiniProgramTemplatePlatform } from '../../compiler/template'
import { usesNativeDeclarationContext } from '../../compiler/template/nativeDeclaration'
import { stripJsonMacroCallsFromCode } from '../jsonMacros'
import { generateScopedId } from '../scopedId'
import { transformScript } from '../script'
import { remapJsxBindingManifestLocations } from './bindingManifestLocations'
import { hasDefaultExport } from './defaultExport'
import { attachNativeDom, isNativeDomCompilation } from './nativeDom'
import { applyCompilerTemplateWrappers } from './pageLayout'
import { withCompilerPhase } from './profile'
import { warnReservedScriptSetupProps } from './reservedProps'

const TYPE_ONLY_DEFINE_PROPS_RE = /\bdefineProps\s*</

function readNativePageFeatureFlags(
  analysis: NativeCompilerScriptAnalysis | undefined,
): readonly WevuPageFeatureFlag[] | undefined {
  const flags = analysis?.pageFeatureFlags
  if (!flags) {
    return undefined
  }
  const knownFlags = new Set(Object.values(WE_VU_PAGE_HOOK_TO_FEATURE))
  if (!flags.every(flag => knownFlags.has(flag as WevuPageFeatureFlag))) {
    return undefined
  }
  return flags as WevuPageFeatureFlag[]
}

export interface ScriptPhaseResult {
  script?: string
  scriptMap?: EncodedSourceMapLike | null
  template?: string
  diagnostics?: CompilerDiagnostic[]
  bindingManifest?: WevuBindingManifestV1
  inlineExpressions?: TemplateCompileResult['inlineExpressions']
  jsx?: Pick<Awaited<ReturnType<typeof compileJsxTemplateAndCollectComponents>>, 'dependencies' | 'dynamicIslands'> & { signature: string }
  /** @internal */
  componentStyleOptions?: ComponentStyleOptions
  runtimeCapabilities?: WevuRuntimeCapabilityMetadata
  autoUsingComponentsMap: Record<string, string>
  autoComponentMeta: Record<string, string>
}

export interface PrecomputedScriptPhaseInfo {
  propsAliases?: Record<string, string>
  propsDerivedKeys?: string[]
  cssModules?: Record<string, Record<string, string>>
}

type SfcDescriptor = Parameters<typeof compileScript>[0]
type CompiledScript = ReturnType<typeof compileScript>

export function resolveScriptSetupPropsAliases(bindings: Record<string, any> | undefined) {
  const aliases = bindings?.__propsAliases
  if (!aliases || typeof aliases !== 'object') {
    return undefined
  }
  const resolved: Record<string, string> = {}
  for (const [alias, propName] of Object.entries(aliases)) {
    if (typeof propName === 'string' && propName.length > 0) {
      resolved[alias] = propName
    }
  }
  return Object.keys(resolved).length ? resolved : undefined
}

export function resolveScriptSetupPropsDerivedKeys(bindings: Record<string, any> | undefined) {
  const keys = new Set<string>()
  for (const [key, bindingType] of Object.entries(bindings ?? {})) {
    if (
      key.startsWith('__')
      || (
        bindingType !== 'props'
        && bindingType !== 'props-aliased'
      )
    ) {
      continue
    }
    keys.add(key)
  }
  return keys.size ? [...keys] : undefined
}

function bindingsMayContainProps(bindings: Record<string, any> | undefined, scriptCode: string) {
  for (const [key, bindingType] of Object.entries(bindings ?? {})) {
    if (
      key === '__propsAliases'
      || bindingType === 'props'
      || bindingType === 'props-aliased'
    ) {
      return true
    }
  }
  return scriptCode.includes('__props') || scriptCode.includes('props:')
}

function hasPrecomputedScriptPhaseInfo<Key extends keyof PrecomputedScriptPhaseInfo>(
  info: PrecomputedScriptPhaseInfo | undefined,
  key: Key,
): info is PrecomputedScriptPhaseInfo & Required<Pick<PrecomputedScriptPhaseInfo, Key>> {
  return Boolean(info) && Object.prototype.hasOwnProperty.call(info, key)
}

function collectScriptSetupReturnInfo(getScriptAst: () => ReturnType<typeof parseJsLike>) {
  const keys = new Set<string>()
  const propsObjectAliases = new Set<string>(['__props'])
  const propsRefsAliases = new Set<string>()
  const destructuredPropsKeys = new Set<string>()

  const addObjectPatternKeys = (pattern: t.ObjectPattern) => {
    for (const property of pattern.properties) {
      if (!t.isObjectProperty(property)) {
        continue
      }
      if (t.isIdentifier(property.value)) {
        destructuredPropsKeys.add(property.value.name)
      }
      else if (t.isAssignmentPattern(property.value) && t.isIdentifier(property.value.left)) {
        destructuredPropsKeys.add(property.value.left.name)
      }
    }
  }

  try {
    const ast = getScriptAst()
    traverse(ast, {
      VariableDeclarator(path) {
        const init = path.node.init
        if (t.isIdentifier(path.node.id) && t.isIdentifier(init) && propsObjectAliases.has(init.name)) {
          propsObjectAliases.add(path.node.id.name)
          return
        }
        if (
          t.isIdentifier(path.node.id)
          && t.isCallExpression(init)
          && t.isIdentifier(init.callee, { name: 'toRefs' })
          && init.arguments.length === 1
          && t.isIdentifier(init.arguments[0])
          && propsObjectAliases.has(init.arguments[0].name)
        ) {
          propsRefsAliases.add(path.node.id.name)
          return
        }
        if (!t.isObjectPattern(path.node.id)) {
          return
        }
        if (t.isIdentifier(init) && propsObjectAliases.has(init.name)) {
          addObjectPatternKeys(path.node.id)
          return
        }
        if (
          t.isIdentifier(init)
          && propsRefsAliases.has(init.name)
        ) {
          addObjectPatternKeys(path.node.id)
          return
        }
        if (
          t.isCallExpression(init)
          && t.isIdentifier(init.callee, { name: 'toRefs' })
          && init.arguments.length === 1
          && t.isIdentifier(init.arguments[0])
          && propsObjectAliases.has(init.arguments[0].name)
        ) {
          addObjectPatternKeys(path.node.id)
        }
      },
      ObjectProperty(path) {
        const objectPath = path.parentPath
        if (
          !objectPath.isObjectExpression()
          || !objectPath.parentPath.isVariableDeclarator()
          || !t.isIdentifier(objectPath.parentPath.node.id, { name: '__returned__' })
        ) {
          return
        }
        const prop = path.node
        if (prop.computed) {
          return
        }
        if (t.isIdentifier(prop.key)) {
          keys.add(prop.key.name)
        }
        else if (t.isStringLiteral(prop.key)) {
          keys.add(prop.key.value)
        }
      },
    })
  }
  catch {
    return {
      returnedKeys: keys,
      destructuredPropsKeys,
    }
  }
  return {
    returnedKeys: keys,
    destructuredPropsKeys,
  }
}

export function resolveEffectivePropsDerivedKeys(
  bindings: Record<string, any> | undefined,
  scriptCode: string,
  getScriptAst = () => parseJsLike(scriptCode),
) {
  if (!bindingsMayContainProps(bindings, scriptCode)) {
    return undefined
  }

  const directKeys = resolveScriptSetupPropsDerivedKeys(bindings) ?? []
  const { returnedKeys, destructuredPropsKeys } = collectScriptSetupReturnInfo(getScriptAst)
  const aliases = resolveScriptSetupPropsAliases(bindings) ?? {}
  const propsKeys = new Set(
    Object.entries(bindings ?? {})
      .filter(([key, bindingType]) => key && !key.startsWith('__') && bindingType === 'props')
      .map(([key]) => key),
  )
  const keys = new Set<string>()

  for (const key of directKeys) {
    keys.add(key)
  }
  for (const key of destructuredPropsKeys) {
    keys.add(key)
  }
  for (const [alias, propName] of Object.entries(aliases)) {
    if (!returnedKeys.has(alias)) {
      keys.add(alias)
    }
    if (propsKeys.has(propName) && !returnedKeys.has(propName)) {
      keys.add(propName)
    }
  }
  for (const key of propsKeys) {
    if (!returnedKeys.has(key)) {
      keys.add(key)
    }
  }

  return keys.size ? [...keys] : undefined
}

export async function compileScriptPhase(
  descriptor: Pick<SFCDescriptor, 'scriptSetup' | 'template' | 'script'>,
  descriptorForCompile: SfcDescriptor,
  filename: string,
  options: CompileVueFileOptions | undefined,
  _autoUsingComponents: AutoUsingComponentsOptions | undefined,
  templateCompiled: TemplateCompileResult | undefined,
  isAppFile: boolean,
  componentSourceInfo?: ComponentSourceInfo,
  precompiledScript?: CompiledScript,
  precomputedScriptPhaseInfo?: PrecomputedScriptPhaseInfo,
  originalSource?: string,
  scriptPreprocessMap?: EncodedSourceMapLike | null,
  nativeScriptAnalysis?: {
    script?: NativeCompilerScriptAnalysis
    scriptSetup?: NativeCompilerScriptAnalysis
  },
): Promise<ScriptPhaseResult> {
  const nativeDom = !isAppFile && isNativeDomCompilation(options)
  const autoUsingComponentsMap: Record<string, string> = { ...(componentSourceInfo?.autoUsingComponentsMap ?? {}) }
  const autoComponentMeta: Record<string, string> = { ...(componentSourceInfo?.autoComponentMeta ?? {}) }
  const relaxStructuredTypeOnlyProps = Boolean(
    descriptor.scriptSetup?.content
    && TYPE_ONLY_DEFINE_PROPS_RE.test(descriptor.scriptSetup.content),
  )

  let scriptCode: string | undefined
  let scriptMap: EncodedSourceMapLike | null = null
  let propsAliases = options?.template?.propsAliases
  let propsDerivedKeys: string[] | undefined
  let jsxDiagnostics: CompilerDiagnostic[] | undefined
  if (descriptor.script || descriptor.scriptSetup) {
    const scriptCompiled = precompiledScript ?? compileScript(descriptorForCompile, {
      id: generateScopedId(filename),
      isProd: false,
    })
    warnReservedScriptSetupProps(descriptorForCompile.scriptSetup?.content, options?.warn, {
      filename,
      scriptSetupStart: descriptorForCompile.scriptSetup?.loc.start,
    }, nativeScriptAnalysis?.scriptSetup?.reservedPropsDiagnostic)
    if (!propsAliases && hasPrecomputedScriptPhaseInfo(precomputedScriptPhaseInfo, 'propsAliases')) {
      propsAliases = precomputedScriptPhaseInfo.propsAliases
    }
    propsAliases ??= resolveScriptSetupPropsAliases(scriptCompiled.bindings as Record<string, any> | undefined)

    scriptCode = scriptCompiled.content
    propsDerivedKeys = hasPrecomputedScriptPhaseInfo(precomputedScriptPhaseInfo, 'propsDerivedKeys')
      ? precomputedScriptPhaseInfo.propsDerivedKeys
      : resolveEffectivePropsDerivedKeys(scriptCompiled.bindings as Record<string, any> | undefined, scriptCode)
    const compiledScriptMap = options?.sourceMap !== false && scriptCompiled.map && typeof scriptCompiled.map === 'object'
      ? scriptCompiled.map as EncodedSourceMapLike
      : null
    scriptMap = compiledScriptMap
      ? composeSourceMaps(compiledScriptMap, scriptPreprocessMap)
      : null

    if (
      scriptCode.includes('defineAppJson')
      || scriptCode.includes('definePageJson')
      || scriptCode.includes('defineComponentJson')
    ) {
      scriptCode = stripJsonMacroCallsFromCode(scriptCode, filename)
    }

    // Vue CSS 变量注入和宏移除可能改变导出；只复用同一份源码的 native 事实。
    const defaultExportAnalysis = scriptCode === descriptorForCompile.script?.content
      ? nativeScriptAnalysis?.script
      : undefined
    if (!isAppFile && !descriptor.scriptSetup && !hasDefaultExport(scriptCode, defaultExportAnalysis)) {
      scriptCode += '\nexport default {}'
    }
  }
  else {
    scriptCode = 'export default {}'
  }

  if (scriptCode) {
    const scriptLang = descriptor.script?.lang ?? descriptor.scriptSetup?.lang
    const isJsxScript = scriptLang === 'jsx' || scriptLang === 'tsx'
    let jsxTemplate: Awaited<ReturnType<typeof compileJsxTemplateAndCollectComponents>> | undefined
    if (isJsxScript) {
      const typed = resolveJsxEntryTypes(scriptCode, filename, options?.sourceMap !== false, options?.warn)
      scriptCode = typed.code
      scriptMap = composeSourceMaps(typed.map, scriptMap)
      jsxTemplate = await compileJsxTemplateAndCollectComponents(scriptCode, filename, options)
      Object.assign(autoUsingComponentsMap, jsxTemplate.registrations)
      const externalScriptBlock = descriptor.script?.src
        ? descriptor.script
        : descriptor.scriptSetup?.src
          ? descriptor.scriptSetup
          : undefined
      remapJsxBindingManifestLocations(
        jsxTemplate.bindingManifest,
        scriptMap,
        externalScriptBlock?.content ?? originalSource,
        externalScriptBlock?.src,
        jsxTemplate.warningDiagnostics.values(),
      )
      if (jsxTemplate.template && (options?.pageLayout || options?.appShell)) {
        jsxTemplate.template = applyCompilerTemplateWrappers({
          template: jsxTemplate.template,
          manifest: jsxTemplate.bindingManifest,
          platform: options?.template?.platform ?? getMiniProgramTemplatePlatform(),
          pageLayout: options?.pageLayout,
          appShell: options?.appShell,
        })
      }
      const reportJsxWarnings = !descriptor.template || Boolean(jsxTemplate.template)
      const prepared = prepareJsxScript(
        scriptCode,
        filename,
        jsxTemplate.islandPlans,
        options?.sourceMap !== false,
        jsxTemplate.ast,
        reportJsxWarnings ? jsxTemplate.warnings : undefined,
        options?.jsx?.componentEntry,
      )
      scriptCode = prepared.code
      scriptMap = composeSourceMaps(prepared.map, scriptMap)
      // 使用 SFC 模板时不报告缺少 render 等模板提取提示，但仍需报告脚本语法迁移。
      if (!reportJsxWarnings) {
        jsxTemplate.warnings.length = jsxTemplate.scriptWarningCount
        for (const index of jsxTemplate.warningDiagnostics.keys()) {
          if (index >= jsxTemplate.scriptWarningCount) {
            jsxTemplate.warningDiagnostics.delete(index)
          }
        }
      }
    }
    const jsxTransformed = jsxTemplate && needsJsxTransform(scriptCode, options?.sourceMap !== false, scriptMap)
      ? (await import('../../../jsx/vueJsxTransform')).transformVueJsxScript(scriptCode, filename, options?.sourceMap !== false, {
          warn: message => jsxTemplate.warnings.push(message),
        })
      : { code: scriptCode, map: null }
    if (jsxTemplate?.warnings.length) {
      jsxDiagnostics = createJsxDiagnostics(jsxTemplate.warnings, filename, jsxTemplate.warningDiagnostics)
      reportJsxDiagnostics(jsxDiagnostics, options?.warn)
    }
    const bindingManifest = jsxTemplate?.template
      ? jsxTemplate.bindingManifest
      : templateCompiled?.bindingManifest
    const effectiveInlineExpressions = jsxTemplate?.template
      ? jsxTemplate.inlineExpressions
      : templateCompiled?.inlineExpressions
    const templateRuntimeCapabilities = bindingManifest
      ? createWevuRuntimeCapabilityMetadataFromBindingManifest(bindingManifest)
      : templateCompiled?.runtimeCapabilities
    const nativeSlotContext = !isAppFile && usesNativeDeclarationContext({
      platform: options?.template?.platform ?? getMiniProgramTemplatePlatform(),
      scopedSlotsRequireProps: options?.template?.scopedSlotsRequireProps ?? options?.template?.scopedSlotsCompiler !== 'augmented',
      nativeSlotContext: options?.template?.nativeSlotContext === true,
    })
    const runtimeCapabilities = mergeWevuRuntimeCapabilityMetadata(
      templateRuntimeCapabilities,
      nativeSlotContext ? createWevuRuntimeCapabilityMetadata(['scopedSlots']) : undefined,
    )
    const transformed = withCompilerPhase('transformScript', () => transformScript(jsxTransformed.code, {
      isTypeScript: descriptor.script?.lang === 'ts'
        || descriptor.script?.lang === 'tsx'
        || descriptor.scriptSetup?.lang === 'ts'
        || descriptor.scriptSetup?.lang === 'tsx',
      skipComponentTransform: nativeDom || (options?.skipComponentTransform ?? isAppFile),
      isApp: isAppFile,
      isPage: options?.isPage === true,
      nativePageFeatureFlags: scriptCode === descriptorForCompile.script?.content
        ? readNativePageFeatureFlags(nativeScriptAnalysis?.script)
        : undefined,
      minify: options?.minify,
      sourceMap: options?.sourceMap,
      warn: options?.warn,
      templateComponentMeta: Object.keys(autoComponentMeta).length
        ? Object.fromEntries(Object.entries(autoComponentMeta).filter(([name]) => !nativeDom || !componentSourceInfo?.wevuComponentTags.has(name)))
        : undefined,
      wevuDefaults: options?.wevuDefaults,
      classStyleRuntime: templateCompiled?.classStyleRuntime,
      classStyleBindings: jsxTemplate?.template ? jsxTemplate.classStyleBindings : templateCompiled?.classStyleBindings,
      templateRefs: templateCompiled?.templateRefs,
      layoutHosts: templateCompiled?.layoutHosts,
      inlineExpressions: effectiveInlineExpressions,
      bindingManifest: isAppFile ? undefined : bindingManifest,
      autoSetDataPick: !isAppFile && options?.autoSetDataPick,
      runtimeBindingManifest: options?.runtimeBindingManifest,
      pageLayout: isAppFile ? undefined : options?.pageLayout,
      runtimeCapabilities,
      functionPropPaths: templateCompiled?.functionPropPaths,
      propsAliases,
      propsDerivedKeys,
      cssModules: precomputedScriptPhaseInfo?.cssModules,
      stabilizeCssVarsRuntime: options?.stabilizeCssVarsRuntime,
      relaxStructuredTypeOnlyProps,
      nativeSlotContext,
      scopedSlotHostProperties: !isAppFile
        && options?.isPage !== true
        && Boolean(
          templateCompiled?.hasSlotOutlet
          || (templateCompiled?.componentGenerics && Object.keys(templateCompiled.componentGenerics).length > 0),
        ),
    }))
    const nativeResult = nativeDom
      ? attachNativeDom({
          script: transformed.code,
          filename,
          descriptor: descriptorForCompile,
          bindings: precompiledScript?.bindings,
          components: componentSourceInfo,
          templateComputedBindings: templateCompiled?.classStyleBindings?.map(binding => binding.name),
          options: options!,
          scopeId: descriptorForCompile.styles.some(style => style.scoped) ? `data-v-${generateScopedId(filename)}` : undefined,
        })
      : undefined
    return {
      script: nativeResult?.code ?? transformed.code,
      scriptMap: composeSourceMaps(nativeResult?.map, composeSourceMaps(composeSourceMaps(transformed.map, jsxTransformed.map), scriptMap)),
      template: jsxTemplate?.template,
      jsx: jsxTemplate?.template
        ? {
            signature: createJsxTemplateRegistrationSignature(jsxTemplate),
            dependencies: jsxTemplate.dependencies,
            dynamicIslands: jsxTemplate.dynamicIslands,
          }
        : undefined,
      diagnostics: jsxDiagnostics,
      bindingManifest,
      inlineExpressions: jsxTemplate?.inlineExpressions,
      runtimeCapabilities: transformed.runtimeCapabilities,
      componentStyleOptions: transformed.componentStyleOptions,
      autoUsingComponentsMap,
      autoComponentMeta,
    }
  }

  return { script: scriptCode, scriptMap: null, autoUsingComponentsMap, autoComponentMeta }
}
