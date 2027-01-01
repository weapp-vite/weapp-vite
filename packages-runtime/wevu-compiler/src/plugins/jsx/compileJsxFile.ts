import type { File } from '@weapp-vite/ast/babelTypes'
import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import type { CompileVueFileOptions, VueTransformResult } from '../vue/transform/compileVueFile/types'
import path from 'pathe'
import { mayContainPageDeclaration, stripPageDeclaration } from '../../pageDeclaration'
import { createWevuRuntimeCapabilityMetadataFromBindingManifest } from '../../runtimeCapabilities'
import { composeSourceMaps } from '../../utils/sourcemap'
import { hyphenate } from '../../utils/text'
import { isAutoImportCandidateTag } from '../../utils/vueTemplateTags'
import { getMiniProgramTemplatePlatform } from '../vue/compiler/template'
import { remapJsxBindingManifestLocations } from '../vue/transform/compileVueFile/bindingManifestLocations'
import { isNativeDomCompilation } from '../vue/transform/compileVueFile/nativeDom'
import { applyCompilerTemplateWrappers, mergeCompilerLayoutUsingComponents } from '../vue/transform/compileVueFile/pageLayout'
import { extractJsonMacroFromScriptSetupWithSourceMap, mayContainJsonMacro } from '../vue/transform/jsonMacros'
import { parseScriptSetupAst } from '../vue/transform/jsonMacros/parse'
import { createJsonMerger } from '../vue/transform/jsonMerge'
import { transformScript } from '../vue/transform/script'
import { createJsxDiagnostics, reportJsxDiagnostics } from './compileJsx/diagnostics'
import { needsJsxTransform, prepareJsxScript } from './compileJsx/script'
import { compileJsxTemplateAndCollectComponents } from './compileJsx/template'
import { resolveJsxEntryTypes } from './resolveJsxProps'
import { createJsxTemplateRegistrationSignature } from './templateRegistration'

const LEADING_DOT_RE = /^\./
const SETUP_CALL_RE = /\bsetup\s*\(/

/**
 * 编译 JSX/TSX 文件，输出 wevu 脚本与 WXML 模板。
 */
export async function compileJsxFile(
  source: string,
  filename: string,
  options?: CompileVueFileOptions,
): Promise<VueTransformResult> {
  if (isNativeDomCompilation(options)) {
    throw new Error('[wevu] native-dom 暂只支持带 template 的 Vue SFC，不支持 JSX/TSX 入口')
  }
  const sourceMaps = options?.sourceMap !== false
  const originalSource = source
  let inputMap: EncodedSourceMapLike | null = null
  if (options?.isPage && mayContainPageDeclaration(source)) {
    const stripped = stripPageDeclaration(source, filename)
    source = stripped?.code ?? source
    inputMap = sourceMaps ? stripped?.map ?? null : null
  }
  const typed = resolveJsxEntryTypes(source, filename, sourceMaps, options?.warn)
  source = typed.code
  inputMap = composeSourceMaps(typed.map, inputMap)
  const templateMap = inputMap
  const jsonKind = options?.json?.kind
    ?? (options?.isApp ? 'app' : options?.isPage ? 'page' : 'component')
  const jsonDefaults = options?.json?.defaults?.[jsonKind]
  const mergeJson = createJsonMerger(options?.json?.mergeStrategy, { filename, kind: jsonKind })

  let parsed: File | undefined
  let macros: Awaited<ReturnType<typeof extractJsonMacroFromScriptSetupWithSourceMap>> | undefined
  const scriptLang = path.extname(filename).replace(LEADING_DOT_RE, '') || undefined

  if (mayContainJsonMacro(source)) {
    try {
      parsed = parseScriptSetupAst(source, filename)
      macros = await extractJsonMacroFromScriptSetupWithSourceMap(source, filename, scriptLang, {
        merge: (target, incoming) => mergeJson(target, incoming, 'macro'),
      }, sourceMaps ? { source, sourceFile: filename, offset: 0 } : undefined, parsed)
    }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`解析 ${filename} 失败：${message}`)
    }
  }

  const {
    ast,
    template: rawTemplate,
    warnings: templateWarnings,
    warningDiagnostics,
    bindingManifest,
    inlineExpressions,
    classStyleBindings,
    autoComponentContext,
    registrations: autoUsingComponentsMap,
    islandPlans,
    dynamicIslands,
    dependencies,
  } = await compileJsxTemplateAndCollectComponents(source, filename, options, parsed)
  if (templateMap) {
    remapJsxBindingManifestLocations(bindingManifest, templateMap, originalSource, undefined, warningDiagnostics.values())
  }

  const autoImportTagsMap: Record<string, string> = {}
  if (options?.autoImportTags?.resolveUsingComponent && autoComponentContext.templateTags.size > 0) {
    for (const tag of autoComponentContext.templateTags) {
      if (!isAutoImportCandidateTag(tag)) {
        continue
      }

      let resolved: { name: string, from: string } | undefined
      try {
        resolved = await options.autoImportTags.resolveUsingComponent(tag, filename)
      }
      catch {
        resolved = undefined
      }

      if (!resolved?.from) {
        continue
      }

      const resolvedName = resolved.name || tag
      autoImportTagsMap[hyphenate(resolvedName)] = resolved.from
    }
  }

  let compiledTemplateStr = rawTemplate
  if (compiledTemplateStr && (options?.pageLayout || options?.appShell)) {
    compiledTemplateStr = applyCompilerTemplateWrappers({
      template: compiledTemplateStr,
      manifest: bindingManifest,
      platform: options?.template?.platform ?? getMiniProgramTemplatePlatform(),
      pageLayout: options?.pageLayout,
      appShell: options?.appShell,
    })
  }
  // 工具脚本保留原有格式；宏边界的注释需在剥离文本后重新附着。其余情况在脚本生成时直接移除节点。
  const textRewrite = macros?.statements?.length && (!rawTemplate || macros.statements.some(node => node.leadingComments || node.trailingComments))
    ? macros
    : undefined
  if (textRewrite) {
    inputMap = composeSourceMaps(textRewrite.map, inputMap)
  }
  const prepared = prepareJsxScript(
    textRewrite?.stripped ?? source,
    filename,
    islandPlans,
    sourceMaps,
    textRewrite ? undefined : ast,
    templateWarnings,
    options?.jsx?.componentEntry,
    textRewrite ? undefined : macros?.statements,
  )
  inputMap = composeSourceMaps(prepared.map, inputMap)
  const vueJsxTransformed = needsJsxTransform(prepared.code, sourceMaps, inputMap)
    ? (await import('./vueJsxTransform')).transformVueJsxScript(prepared.code, filename, sourceMaps, {
        warn: message => templateWarnings.push(message),
      })
    : { code: prepared.code, map: null }
  const runtimeCapabilities = createWevuRuntimeCapabilityMetadataFromBindingManifest(bindingManifest)
  const transformedScript = transformScript(vueJsxTransformed.code, {
    skipComponentTransform: options?.skipComponentTransform ?? options?.isApp,
    isApp: options?.isApp,
    isPage: options?.isPage,
    minify: options?.minify,
    sourceMap: options?.sourceMap,
    warn: options?.warn,
    wevuDefaults: options?.wevuDefaults,
    inlineExpressions,
    classStyleBindings,
    bindingManifest: options?.isApp ? undefined : bindingManifest,
    autoSetDataPick: !options?.isApp && options?.autoSetDataPick,
    runtimeBindingManifest: options?.runtimeBindingManifest,
    pageLayout: options?.isApp ? undefined : options?.pageLayout,
    runtimeCapabilities,
  })

  const diagnostics = templateWarnings.length
    ? createJsxDiagnostics(templateWarnings, filename, warningDiagnostics)
    : undefined
  reportJsxDiagnostics(diagnostics, options?.warn)

  let configObj: Record<string, any> | undefined

  const shouldMergeUsingComponents = Object.keys(autoUsingComponentsMap).length > 0 || Object.keys(autoImportTagsMap).length > 0
  if (shouldMergeUsingComponents) {
    const existingRaw = configObj?.usingComponents
    const usingComponents: Record<string, string> = (existingRaw && typeof existingRaw === 'object' && !Array.isArray(existingRaw))
      ? existingRaw
      : {}

    for (const [name, from] of Object.entries(autoImportTagsMap)) {
      if (Reflect.has(usingComponents, name) && usingComponents[name] !== from) {
        options?.autoImportTags?.warn?.(
          `[JSX 编译] usingComponents 冲突：${filename} 中 usingComponents['${name}']='${usingComponents[name]}' 将被 JSX 标签自动引入覆盖为 '${from}'`,
        )
      }
      usingComponents[name] = from
    }

    for (const [name, from] of Object.entries(autoUsingComponentsMap)) {
      if (Reflect.has(usingComponents, name) && usingComponents[name] !== from) {
        options?.autoUsingComponents?.warn?.(
          `[JSX 编译] usingComponents 冲突：${filename} 中 usingComponents['${name}']='${usingComponents[name]}' 将被 JSX 导入组件覆盖为 '${from}'`,
        )
      }
      usingComponents[name] = from
    }

    configObj = mergeJson(configObj ?? {}, { usingComponents }, 'auto-using-components')
  }

  if (jsonDefaults && Object.keys(jsonDefaults).length > 0) {
    configObj = mergeJson(configObj ?? {}, jsonDefaults, 'defaults')
  }
  if (macros?.config && Object.keys(macros.config).length > 0) {
    configObj = mergeJson(configObj ?? {}, macros.config, 'macro')
  }
  const config = mergeCompilerLayoutUsingComponents(
    configObj && Object.keys(configObj).length > 0
      ? JSON.stringify(configObj, null, 2)
      : undefined,
    options?.pageLayout,
    options?.appShell,
  )

  const result: VueTransformResult = {
    script: transformedScript.code,
    scriptMap: composeSourceMaps(composeSourceMaps(transformedScript.map, vueJsxTransformed.map), inputMap),
    template: compiledTemplateStr,
    diagnostics,
    bindingManifest,
    config,
    meta: {
      hasScriptSetup: false,
      hasSetupOption: SETUP_CALL_RE.test(prepared.code),
      jsonMacroHash: macros?.macroHash,
      jsxDynamicIslands: dynamicIslands,
      templateRegistrationSignature: createJsxTemplateRegistrationSignature({
        template: compiledTemplateStr,
        inlineExpressions,
        classStyleBindings,
        dynamicIslands,
      }),
      ...(transformedScript.componentStyleOptions ? { componentStyleOptions: transformedScript.componentStyleOptions } : {}),
      ...(transformedScript.runtimeCapabilities
        ? { runtimeCapabilities: transformedScript.runtimeCapabilities }
        : {}),
      jsxDependencies: dependencies,
    },
  }

  return result
}
