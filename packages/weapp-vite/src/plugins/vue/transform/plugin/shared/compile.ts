import type { SFCStyleBlock } from 'vue/compiler-sfc'
import type { CompileVueFileOptions, VueTransformResult } from 'wevu/compiler'
import type { CompilerContext } from '../../../../../context'
import type { EncodedSourceMapLike } from '../../../../../utils/sourcemap'
import type { ResolvedAppShell } from '../../appShell'
import MagicString from 'magic-string'
import { resolveAstEngine } from '../../../../../ast'
import logger from '../../../../../logger'
import { composeSourceMaps, normalizeEncodedSourceMapLike } from '../../../../../utils/sourcemap'
import { collectOnPageScrollPerformanceWarnings } from '../../../../performance/onPageScrollDiagnostics'
import { hasAppShellTemplate, resolveAppShellLayout } from '../../appShell'
import { applyComponentResolutionDependencies, syncVueCompilationDependencies } from '../../componentResolutionDependencies'
import { injectWevuPageFeaturesInJsWithViteResolver } from '../../injectPageFeatures'
import { registerVueTemplateToken, resolveVueOutputBase } from '../../shared'
import { buildWeappVueStyleRequests } from '../../styleRequest'
import { isWevuMinifyEnabled } from '../../wevuPreset'
import {
  mayNeedTransformPageFeatureInjection,
  mayNeedTransformPageScrollDiagnostics,
  resolveScriptlessVueEntryStub,
} from './state'

export type VueTransformResultWithScriptMap = Omit<VueTransformResult, 'scriptMap'> & {
  scriptMap?: EncodedSourceMapLike | null
}

export function normalizeVueTransformResult(result: VueTransformResult): VueTransformResultWithScriptMap {
  return {
    ...result,
    scriptMap: normalizeEncodedSourceMapLike(result.scriptMap),
  }
}

export async function finalizeTransformEntryScript(options: {
  result: VueTransformResultWithScriptMap
  filename: string
  pluginCtx: any
  configService: NonNullable<CompilerContext['configService']>
  isPage: boolean
  forcePageFeatureInjection?: boolean
  sourceMap?: boolean
}) {
  const { result, filename, pluginCtx, configService, isPage, forcePageFeatureInjection = false, sourceMap = true } = options

  if (isPage && result.script) {
    if (mayNeedTransformPageScrollDiagnostics(result.script)) {
      for (const warning of collectOnPageScrollPerformanceWarnings(result.script, filename, {
        engine: resolveAstEngine(configService.weappViteConfig),
      })) {
        logger.warn(warning)
      }
    }

    if (forcePageFeatureInjection || mayNeedTransformPageFeatureInjection(result.script)) {
      const injected = await injectWevuPageFeaturesInJsWithViteResolver(pluginCtx, result.script, filename, {
        checkMtime: configService.isDev,
        minify: isWevuMinifyEnabled(configService.weappViteConfig, configService.isDev),
        sourceMap,
      })
      if (injected.transformed) {
        result.script = injected.code
        result.scriptMap = composeSourceMaps(injected.map as EncodedSourceMapLike | null | undefined, result.scriptMap)
      }
    }
  }

  return result
}

export function finalizeTransformEntryCode(options: {
  result: VueTransformResultWithScriptMap
  filename: string
  styleBlocks?: SFCStyleBlock[]
  isPage: boolean
  isApp: boolean
  isDev: boolean
  sourceMap?: boolean
  hmrStyleToken?: number | string
}) {
  const { result, filename, styleBlocks, isPage, isApp, isDev, sourceMap = true, hmrStyleToken } = options
  const script = result.script ?? ''
  // 仅在需要组合映射且存在实际编辑时，才创建 MagicString。
  let prefix = ''
  let suffix = ''

  if (styleBlocks?.length) {
    prefix = buildWeappVueStyleRequests(filename, styleBlocks, { hmrToken: hmrStyleToken })
      .map(request => `import ${JSON.stringify(request)};\n`)
      .join('')
  }

  if (!isApp && !result.script?.trim()) {
    suffix += resolveScriptlessVueEntryStub(isPage)
  }

  const macroHash = result.meta?.jsonMacroHash
  if (macroHash && isDev) {
    suffix += `\n;Object.defineProperty({}, '__weappViteJsonMacroHash', { value: ${JSON.stringify(macroHash)} })\n`
  }

  const defineOptionsHash = result.meta?.defineOptionsHash
  if (defineOptionsHash && isDev) {
    suffix += `\n;Object.defineProperty({}, '__weappViteDefineOptionsHash', { value: ${JSON.stringify(defineOptionsHash)} })\n`
  }

  if (!sourceMap) {
    return { code: prefix + script + suffix, map: null }
  }
  if (!prefix && !suffix) {
    return { code: script, map: composeSourceMaps(null, result.scriptMap) }
  }
  const returned = new MagicString(script)
  if (prefix) {
    returned.prepend(prefix)
  }
  if (suffix) {
    returned.append(suffix)
  }
  const generatedMap = returned.generateMap({
    hires: true,
    includeContent: true,
    source: filename,
    file: filename,
  }) as unknown as EncodedSourceMapLike
  return {
    code: returned.toString(),
    map: composeSourceMaps(generatedMap, result.scriptMap),
  }
}

export async function compileTransformEntryResult(options: {
  transformedSource: string
  filename: string
  compileOptions: CompileVueFileOptions
  compileVueFile: (source: string, filename: string, options: CompileVueFileOptions) => Promise<VueTransformResult>
  compileJsxFile: (source: string, filename: string, options: CompileVueFileOptions) => Promise<VueTransformResult>
}) {
  const { transformedSource, filename, compileOptions, compileVueFile, compileJsxFile } = options
  const result = filename.endsWith('.vue')
    ? await compileVueFile(transformedSource, filename, compileOptions)
    : await compileJsxFile(transformedSource, filename, compileOptions)
  applyComponentResolutionDependencies(result, compileOptions, filename)
  return result
}

export async function finalizeTransformCompiledResult(options: {
  ctx: CompilerContext
  pluginCtx: any
  filename: string
  source: string
  autoRoutesSignature?: string
  result: VueTransformResult
  styleBlocks?: SFCStyleBlock[]
  compilationCache: Map<string, { result: VueTransformResult, source?: string, isPage: boolean, autoRoutesSignature?: string, refreshToken?: number, styleIndependentSignature?: string, pageLayoutSignature?: string, appShellSignature?: string }>
  styleIndependentSignature?: string
  pageLayoutSignature: string
  appShellSignature: string
  setAppShell?: (shell: ResolvedAppShell | undefined) => void
  configService: NonNullable<CompilerContext['configService']>
  isPage: boolean
  isApp: boolean
  sourceMap?: boolean
  scopedSlotModules: Map<string, string>
  emittedScopedSlotChunks: Set<string>
  emitScopedSlotChunks: (
    pluginCtx: any,
    relativeBase: string,
    result: VueTransformResult,
    scopedSlotModules: Map<string, string>,
    emittedScopedSlotChunks: Set<string>,
    outputExtensions: NonNullable<CompilerContext['configService']>['outputExtensions'],
  ) => void
}) {
  const {
    ctx,
    pluginCtx,
    filename,
    source,
    autoRoutesSignature,
    result,
    compilationCache,
    styleIndependentSignature,
    setAppShell,
    configService,
    isPage,
    isApp,
    sourceMap,
    pageLayoutSignature,
    appShellSignature,
    scopedSlotModules,
    emittedScopedSlotChunks,
    emitScopedSlotChunks,
  } = options
  const transformResult = result as VueTransformResultWithScriptMap

  if (isApp) {
    setAppShell?.(
      hasAppShellTemplate(result)
        ? resolveAppShellLayout(configService)
        : undefined,
    )
  }

  if (!isApp) {
    registerVueTemplateToken(ctx, filename, result.template)
  }

  syncVueCompilationDependencies({ ctx, pluginCtx, filename, result, configService, styleBlocks: options.styleBlocks })

  await finalizeTransformEntryScript({
    result: transformResult,
    filename,
    pluginCtx,
    configService,
    isPage,
    sourceMap,
  })

  compilationCache.set(filename, {
    result,
    source,
    isPage,
    autoRoutesSignature,
    refreshToken: 0,
    styleIndependentSignature,
    pageLayoutSignature,
    appShellSignature,
  })

  const relativeBase = resolveVueOutputBase(configService, filename)
  if (relativeBase) {
    emitScopedSlotChunks(pluginCtx, relativeBase, result, scopedSlotModules, emittedScopedSlotChunks, configService.outputExtensions)
  }

  return transformResult
}

export function logTransformFileError(filename: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  logger.error(`[Vue 编译] 编译 ${filename} 失败：${message}`)
}
