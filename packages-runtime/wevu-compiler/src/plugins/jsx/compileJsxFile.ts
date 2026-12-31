import type { File } from '@weapp-vite/ast/babelTypes'
import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import type { CompileVueFileOptions, ResolvedUsingComponentPath, VueTransformResult } from '../vue/transform/compileVueFile/types'
import { removeExtensionDeep } from '@weapp-core/shared'
import path from 'pathe'
import { mayContainPageDeclaration, stripPageDeclaration } from '../../pageDeclaration'
import { createWevuRuntimeCapabilityMetadataFromBindingManifest } from '../../runtimeCapabilities'
import { composeSourceMaps } from '../../utils/sourcemap'
import { isAutoImportCandidateTag } from '../../utils/vueTemplateTags'
import { getMiniProgramTemplatePlatform } from '../vue/compiler/template'
import { isNativeDomCompilation } from '../vue/transform/compileVueFile/nativeDom'
import { applyCompilerTemplateWrappers, mergeCompilerLayoutUsingComponents } from '../vue/transform/compileVueFile/pageLayout'
import { extractJsonMacroFromScriptSetupWithSourceMap, mayContainJsonMacro } from '../vue/transform/jsonMacros'
import { parseScriptSetupAst } from '../vue/transform/jsonMacros/parse'
import { createJsonMerger } from '../vue/transform/jsonMerge'
import { transformScript } from '../vue/transform/script'
import { createJsxDiagnostics, reportJsxDiagnostics } from './compileJsx/diagnostics'
import { prepareJsxScript } from './compileJsx/script'
import { compileJsxTemplateAndCollectComponents } from './compileJsx/template'
import { createJsxTemplateRegistrationSignature } from './templateRegistration'

const LEADING_DOT_RE = /^\./
const SETUP_CALL_RE = /\bsetup\s*\(/

function normalizeUsingComponentFrom(value: ResolvedUsingComponentPath | undefined) {
  if (!value) {
    return undefined
  }
  return typeof value === 'string' ? value : value.from
}

function toMiniProgramComponentTag(name: string) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
}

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
  let inputMap: EncodedSourceMapLike | null = null
  if (options?.isPage && mayContainPageDeclaration(source)) {
    const stripped = stripPageDeclaration(source, filename)
    source = stripped?.code ?? source
    inputMap = sourceMaps ? stripped?.map ?? null : null
  }
  const jsonKind = options?.json?.kind
    ?? (options?.isApp ? 'app' : options?.isPage ? 'page' : 'component')
  const jsonDefaults = options?.json?.defaults?.[jsonKind]
  const mergeJson = createJsonMerger(options?.json?.mergeStrategy, { filename, kind: jsonKind })

  let scriptSource = source
  let parsed: File | undefined
  let scriptMacroConfig: Record<string, any> | undefined
  let scriptMacroHash: string | undefined
  const scriptLang = path.extname(filename).replace(LEADING_DOT_RE, '') || undefined

  if (mayContainJsonMacro(source)) {
    try {
      parsed = parseScriptSetupAst(source, filename)
      const extracted = await extractJsonMacroFromScriptSetupWithSourceMap(source, filename, scriptLang, {
        merge: (target, incoming) => mergeJson(target, incoming, 'macro'),
      }, sourceMaps ? { source, sourceFile: filename, offset: 0 } : undefined, parsed)
      inputMap = composeSourceMaps(extracted.map, inputMap)
      scriptSource = extracted.stripped
      scriptMacroConfig = extracted.config
      scriptMacroHash = extracted.macroHash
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
    dynamicIslands,
    dependencies,
  } = compileJsxTemplateAndCollectComponents(source, filename, options, parsed)

  const autoUsingComponentsMap: Record<string, string> = {}
  const localComponentAliases = new Map<string, string>()
  if (options?.autoUsingComponents?.resolveUsingComponentPath && autoComponentContext.templateTags.size > 0) {
    for (const imported of autoComponentContext.importedComponents) {
      if (!autoComponentContext.templateTags.has(imported.localName)) {
        continue
      }

      let resolved = normalizeUsingComponentFrom(await options.autoUsingComponents.resolveUsingComponentPath(
        imported.importSource,
        filename,
        {
          localName: imported.localName,
          importedName: imported.importedName,
          kind: imported.kind,
        },
      ))

      if (!resolved && imported.importSource.startsWith('/')) {
        resolved = removeExtensionDeep(imported.importSource)
      }
      if (!resolved) {
        continue
      }

      const componentName = imported.importSource.startsWith('.') || imported.importSource.startsWith('/')
        ? toMiniProgramComponentTag(imported.localName)
        : imported.localName
      autoUsingComponentsMap[componentName] = resolved
      if (componentName !== imported.localName) {
        localComponentAliases.set(imported.localName, componentName)
      }
    }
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
      autoImportTagsMap[localComponentAliases.get(resolvedName) ?? resolvedName] = resolved.from
    }
  }

  let compiledTemplateStr = rawTemplate
  for (const [from, to] of localComponentAliases) {
    if (compiledTemplateStr) {
      compiledTemplateStr = compiledTemplateStr
        .replaceAll(`<${from}`, `<${to}`)
        .replaceAll(`</${from}>`, `</${to}>`)
    }
  }
  if (compiledTemplateStr && (options?.pageLayout || options?.appShell)) {
    compiledTemplateStr = applyCompilerTemplateWrappers({
      template: compiledTemplateStr,
      manifest: bindingManifest,
      platform: options?.template?.platform ?? getMiniProgramTemplatePlatform(),
      pageLayout: options?.pageLayout,
      appShell: options?.appShell,
    })
  }
  const prepared = prepareJsxScript(scriptSource, filename, dynamicIslands, sourceMaps, scriptSource === source ? ast : undefined, templateWarnings)
  inputMap = composeSourceMaps(prepared.map, inputMap)
  // Oxc 原生绑定仅在 JSX 路径加载，普通 Vue 脚本不应触发它。
  const { transformVueJsxScript } = await import('./vueJsxTransform')
  const vueJsxTransformed = transformVueJsxScript(prepared.code, filename, sourceMaps, {
    warn: message => templateWarnings.push(message),
  })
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
  if (scriptMacroConfig && Object.keys(scriptMacroConfig).length > 0) {
    configObj = mergeJson(configObj ?? {}, scriptMacroConfig, 'macro')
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
      jsonMacroHash: scriptMacroHash,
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
