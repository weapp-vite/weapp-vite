import type { CompilerAppShell, CompilerPageLayoutPlan, CompileVueFileOptions } from 'wevu/compiler'
import type { CompilerContext } from '../../../context'
import type { AutoImportMatch } from '../../../runtime/autoImportPlugin'
import type { MpPlatform } from '../../../types'
import type { ReExportResolutionCache } from '../../../utils/reExport'
import type { ResolvedAppShell } from './appShell'
import type { ResolvedPageLayoutPlan } from './pageLayout'
import { removeExtensionDeep } from '@weapp-core/shared'
import path from 'pathe'
import { getMiniProgramTemplatePlatform } from 'wevu/compiler'
import logger from '../../../logger'
import { isLogicalEntrySource, normalizeSourceId } from '../../../moduleGraph/traversal'
import { resolveHmrRuntimeDecision } from '../../../runtime/hmrRuntime'
import { getHmrRuntimeSession } from '../../../runtime/hmrRuntimeSession'
import { createCachedEntryResolveOptions, resolveEntryPath } from '../../../utils/entryResolve'
import { toPosixPath } from '../../../utils/path'
import { isSkippableResolvedId, normalizeFsResolvedId } from '../../../utils/resolvedId'
import { usingComponentFromResolvedFile } from '../../../utils/usingComponentFrom'
import { transformUniAppCompatibilitySource } from '../../uniApp'
import { readCompilerInputSync } from '../../utils/sourceSnapshot'
import { createSfcResolveSrcOptions } from '../../utils/vueSfc'
import { createCompilerAppShellSignature, toCompilerAppShell } from './appShell'
import { resolveBaseLibraryHintState, resolveProjectBaseLibraryVersion } from './baseLibrary'
import { resolveClassStyleWxsLocationForBase } from './classStyle'
import { createComponentEntryRegistration } from './componentEntryRegistration'
import { componentResolutionDependencies } from './componentResolutionDependencies'
import { createCompilerPageLayoutPlanSignature, toCompilerPageLayoutPlan } from './pageLayout'
import { isVueLikeFile } from './shared'
import { createUsingComponentPathResolver, resolveCompilerModule } from './usingComponentResolver'
import { isAutoSetDataPickEnabledWithPreset, isWevuMinifyEnabled, resolveWevuDefaultsWithPreset } from './wevuPreset'

export type CompileVueFileResolvedOptions = CompileVueFileOptions

export type SfcStylePreprocessOptions = NonNullable<NonNullable<CompileVueFileOptions['style']>['preprocessOptions']>

const compileOptionsOwners = new WeakMap<CompileVueFileResolvedOptions, object>()

interface CompileOptionsContext {
  reExportResolutionCache: ReExportResolutionCache
  classStyleRuntimeWarned: { value: boolean }
  compileOptionsCache?: Map<string, CompileVueFileResolvedOptions>
  componentMetaCache?: CompileVueFileResolvedOptions['componentMetaCache']
  nativeSlotContextCache?: CompileVueFileResolvedOptions['nativeSlotContextCache']
  emitResolvedComponentEntries?: boolean
}

type AutoImportComponentSourceType = 'wevu-sfc' | 'native'

function hasVueExtension(id: string | undefined) {
  return Boolean(id && isVueLikeFile(id))
}

export function getCompileVueFileOptionsCacheKey(
  vuePath: string,
  isPage: boolean,
  isApp: boolean,
  delegatesComponentRegistration = false,
  emitResolvedComponentEntries = true,
  pageLayoutSignature = 'null',
  appShellSignature = 'null',
) {
  return `${vuePath}::${isPage ? 'page' : 'component'}::${isApp ? 'app' : 'entry'}::${delegatesComponentRegistration ? 'logical-registration' : 'module-registration'}::${emitResolvedComponentEntries ? 'emit-entries' : 'resolve-only'}::layout=${pageLayoutSignature}::app-shell=${appShellSignature}`
}

function shouldDelegateComponentRegistration(
  ctx: CompilerContext,
  vuePath: string,
  isPage: boolean,
  isApp: boolean,
) {
  return !isPage
    && !isApp
    && !ctx.moduleGraphService?.isLogicalLayoutEntry?.(vuePath)
}

export function isVueTransformSourceMapEnabled(configService: NonNullable<CompilerContext['configService']>) {
  return Boolean(configService.inlineConfig?.build?.sourcemap)
}

export function resolveSfcStylePreprocessOptions(
  configService: NonNullable<CompilerContext['configService']>,
): SfcStylePreprocessOptions | undefined {
  const options = configService.inlineConfig?.css?.preprocessorOptions as SfcStylePreprocessOptions | undefined
  if (!options) {
    return undefined
  }

  const root = path.resolve(configService.cwd, configService.inlineConfig?.root ?? '.')
  const nodeModules = path.resolve(root, 'node_modules')
  return Object.fromEntries(Object.entries(options).map(([language, languageOptions]) => {
    if (!['sass', 'scss'].includes(language)) {
      return [language, languageOptions]
    }

    const loadPaths = Array.isArray(languageOptions.loadPaths)
      ? languageOptions.loadPaths.filter((value): value is string => typeof value === 'string')
      : []
    return [language, {
      ...languageOptions,
      loadPaths: Array.from(new Set([...loadPaths, nodeModules])),
    }]
  }))
}

export function resolveVueTemplatePlatformOptions(options: {
  platform: string
  wxsEnabled: boolean
  wxsExtension?: string
  classStyleRuntime: 'auto' | 'wxs' | 'js'
  classStyleRuntimeWarned: { value: boolean }
}) {
  const supportsWxs = options.wxsEnabled && typeof options.wxsExtension === 'string' && options.wxsExtension.length > 0
  const resolvedWxsExtension = supportsWxs ? options.wxsExtension : undefined
  let classStyleRuntime = options.classStyleRuntime

  if (options.classStyleRuntime === 'auto') {
    classStyleRuntime = supportsWxs ? 'wxs' : 'js'
  }
  else if (options.classStyleRuntime === 'wxs' && !supportsWxs) {
    classStyleRuntime = 'js'
    if (!options.classStyleRuntimeWarned.value) {
      logger.warn('已配置 vue.template.classStyleRuntime = "wxs"，但当前平台不支持 WXS 或已禁用 weapp.wxs，将回退到 JS 运行时。')
      options.classStyleRuntimeWarned.value = true
    }
  }

  return {
    templatePlatform: getMiniProgramTemplatePlatform(options.platform as MpPlatform),
    supportsWxs,
    wxsExtension: resolvedWxsExtension,
    classStyleRuntime,
  } as const
}

/**
 * 将编译入口规范化为相对 Vite 项目根目录的诊断来源路径。
 */
export function resolveBindingManifestSourceFile(
  vuePath: string,
  configService: Pick<NonNullable<CompilerContext['configService']>, 'cwd' | 'inlineConfig'>,
) {
  const projectRoot = path.resolve(configService.cwd, configService.inlineConfig?.root ?? '.')
  const cleanPath = normalizeFsResolvedId(vuePath.split(/[?#]/, 1)[0])
  const relativePath = toPosixPath(path.relative(projectRoot, cleanPath))
  return relativePath.replace(/^\.\//, '') || '.'
}

function buildCompileVueFileOptions(
  ctx: CompilerContext,
  pluginCtx: any,
  vuePath: string,
  isPage: boolean,
  isApp: boolean,
  configService: NonNullable<CompilerContext['configService']>,
  state: CompileOptionsContext,
  delegatesComponentRegistration: boolean,
  componentEntry: boolean,
  pageLayout: CompilerPageLayoutPlan | undefined,
  appShell: CompilerAppShell | undefined,
): CompileVueFileResolvedOptions {
  const importerBaseName = removeExtensionDeep(vuePath)
  const autoImportResolveCache = new Map<string, {
    match: AutoImportMatch | undefined
    version: number
  }>()
  const resolutionDependencies = new Set<string>()
  const resolveUsingComponentPath = createUsingComponentPathResolver(pluginCtx, configService, state.reExportResolutionCache, id => resolutionDependencies.add(id))
  const externalComponentEntryMap = ctx.runtimeState?.build?.hmr?.externalComponentEntryMap
  const registerComponentEntry = externalComponentEntryMap
    ? createComponentEntryRegistration(ctx, pluginCtx, configService, externalComponentEntryMap, state.emitResolvedComponentEntries !== false)
    : undefined
  const registerResolvedComponentEntry = externalComponentEntryMap
    ? async (...args: Parameters<typeof resolveUsingComponentPath>) => {
      const [importSource, importerFilename, info] = args
      const resolved = await resolveUsingComponentPath(importSource, importerFilename, info)
      if (typeof resolved !== 'string' && resolved?.from && resolved.resolvedId) {
        registerComponentEntry!({ from: resolved.from, resolvedId: resolved.resolvedId })
      }
      return resolved
    }
    : resolveUsingComponentPath
  const scopedSlotsCompiler = configService.weappViteConfig?.vue?.template?.scopedSlotsCompiler ?? 'auto'
  const scopedSlotsRequirePropsConfig = configService.weappViteConfig?.vue?.template?.scopedSlotsRequireProps
  const scopedSlotsRequireProps = scopedSlotsRequirePropsConfig ?? false
  const nativeSlotContext = configService.weappViteConfig?.vue?.template?.nativeSlotContext === true
  const slotSingleRootNoWrapper = configService.weappViteConfig?.vue?.template?.slotSingleRootNoWrapper ?? false
  const slotFallbackWrapper = configService.weappViteConfig?.vue?.template?.slotFallbackWrapper
  const slotFallbackWrapperStrategy = configService.weappViteConfig?.vue?.template?.slotFallbackWrapperStrategy
    ?? (configService.platform === 'weapp' && slotFallbackWrapper === undefined ? 'virtual-host' : 'view')
  const slotMultipleInstance = configService.weappViteConfig?.vue?.template?.slotMultipleInstance ?? true
  const htmlTagToWxml = configService.weappViteConfig?.vue?.template?.htmlTagToWxml
  const htmlTagToWxmlTagClass = configService.weappViteConfig?.vue?.template?.htmlTagToWxmlTagClass ?? true
  const classStyleRuntimeConfig = configService.weappViteConfig?.vue?.template?.classStyleRuntime ?? 'js'
  const objectLiteralBindMode = configService.weappViteConfig?.vue?.template?.objectLiteralBindMode ?? 'runtime'
  const mustacheInterpolation = configService.weappViteConfig?.vue?.template?.mustacheInterpolation ?? 'compact'
  const teleport = configService.weappViteConfig?.vue?.template?.teleport
  const functionPropNames = configService.weappViteConfig?.vue?.template?.functionPropNames
  const i18nConfig = configService.platform === 'weapp'
    ? configService.weappViteConfig?.i18n
    : undefined
  const templateSafeCallNames = i18nConfig
    ? [i18nConfig.functionName ?? 't']
    : undefined
  const formatWxmlConfig = configService.weappViteConfig?.vue?.template?.formatWxml ?? 'auto'
  const formatWxml = formatWxmlConfig === 'auto'
    ? configService.isDev
    : formatWxmlConfig
  const wxsEnabled = configService.weappViteConfig?.wxs !== false
  const wxsExtension = configService.outputExtensions?.wxs
  const templatePlatformOptions = resolveVueTemplatePlatformOptions({
    platform: configService.platform,
    wxsEnabled,
    wxsExtension,
    classStyleRuntime: classStyleRuntimeConfig,
    classStyleRuntimeWarned: state.classStyleRuntimeWarned,
  })
  const relativeBase = configService.relativeOutputPath(importerBaseName)
  const resolvedWxsExtension = templatePlatformOptions.wxsExtension
  let classStyleWxsSrc: string | undefined
  if (resolvedWxsExtension && relativeBase) {
    classStyleWxsSrc = resolveClassStyleWxsLocationForBase(ctx, relativeBase, resolvedWxsExtension, configService).src
  }
  const jsonConfig = configService.weappViteConfig?.json
  const wevuDefaults = resolveWevuDefaultsWithPreset(configService.weappViteConfig)
  const wevuMinify = isWevuMinifyEnabled(configService.weappViteConfig, configService.isDev)
  const jsonKind = isApp ? 'app' : isPage ? 'page' : 'component'
  const sourceMap = isVueTransformSourceMapEnabled(configService)
  const stabilizeCssVarsRuntime = configService.isDev && getHmrRuntimeSession(ctx).resolve(resolveHmrRuntimeDecision({
    platform: configService.platform,
    configured: configService.weappViteConfig?.hmr?.runtime,
    compileHotReLoad: configService.projectPrivateConfig?.setting?.compileHotReLoad,
  })).runtime === 'stateful-experimental'
  async function resolvePotentialVueSfcEntryId(candidate: string | undefined, importerFilename: string) {
    const trimmed = candidate?.trim()
    if (!trimmed) {
      return undefined
    }

    const entryResolveOptions = createCachedEntryResolveOptions(configService, { kind: 'default' })
    const localCandidate = path.isAbsolute(trimmed)
      ? trimmed
      : trimmed.startsWith('.')
        ? path.resolve(path.dirname(importerFilename), trimmed)
        : !trimmed.includes(':') && !trimmed.startsWith('@')
            ? path.resolve(configService.absoluteSrcRoot, trimmed)
            : undefined

    if (localCandidate) {
      const normalized = normalizeFsResolvedId(localCandidate)
      if (hasVueExtension(normalized)) {
        return normalized
      }
      const resolvedEntry = !normalized || isSkippableResolvedId(normalized)
        ? undefined
        : await resolveEntryPath(normalized, entryResolveOptions)
      if (hasVueExtension(resolvedEntry)) {
        return resolvedEntry
      }
    }

    const resolveCandidates = path.extname(trimmed)
      ? [trimmed]
      : [trimmed, `${trimmed}.vue`, `${trimmed}/index.vue`]

    for (const resolveCandidate of resolveCandidates) {
      const resolved = await pluginCtx.resolve?.(resolveCandidate, importerFilename)
      const normalized = resolved?.id ? normalizeFsResolvedId(resolved.id) : undefined
      if (!normalized || isSkippableResolvedId(normalized)) {
        continue
      }
      if (hasVueExtension(normalized)) {
        return normalized
      }
      if (path.isAbsolute(normalized)) {
        const resolvedEntry = await resolveEntryPath(normalized, entryResolveOptions)
        if (hasVueExtension(resolvedEntry)) {
          return resolvedEntry
        }
      }
    }

    return undefined
  }

  async function resolveAutoImportComponentSourceType(
    match: AutoImportMatch,
    importerFilename: string,
  ) {
    if (match.kind === 'local') {
      const resolvedId = match.entry.templatePath
      const sourceType: AutoImportComponentSourceType = hasVueExtension(resolvedId) ? 'wevu-sfc' : 'native'
      return {
        resolvedId,
        sourceType,
      }
    }

    const explicitSourceType = (match.value as { sourceType?: AutoImportComponentSourceType }).sourceType
    const explicitResolvedId = (match.value as { resolvedId?: string }).resolvedId
    const resolvedExplicitVueId = await resolvePotentialVueSfcEntryId(explicitResolvedId, importerFilename)
    if (explicitSourceType || resolvedExplicitVueId || hasVueExtension(explicitResolvedId) || hasVueExtension(match.value.from)) {
      return {
        resolvedId: resolvedExplicitVueId ?? explicitResolvedId,
        sourceType: explicitSourceType ?? (resolvedExplicitVueId || hasVueExtension(explicitResolvedId) || hasVueExtension(match.value.from) ? 'wevu-sfc' : 'native'),
      }
    }

    let localSourceBase: string | undefined
    if (match.value.from.startsWith('/')) {
      localSourceBase = path.join(configService.absoluteSrcRoot, match.value.from.slice(1))
    }
    else if (match.value.from.startsWith('.')) {
      localSourceBase = path.resolve(path.dirname(importerFilename), match.value.from)
    }

    if (!localSourceBase) {
      return {
        resolvedId: explicitResolvedId,
        sourceType: 'native' as const,
      }
    }

    const resolvedId = await resolveEntryPath(
      localSourceBase,
      createCachedEntryResolveOptions(configService, { kind: 'default' }),
    )
    return {
      resolvedId,
      sourceType: hasVueExtension(resolvedId) ? 'wevu-sfc' as const : 'native' as const,
    }
  }

  const options = {
    isPage,
    isApp,
    skipComponentTransform: delegatesComponentRegistration,
    renderer: configService.weappViteConfig?.wevu?.renderer,
    setupInitialRenderBarrier: configService.weappViteConfig?.wevu?.setupInitialRenderBarrier,
    autoSetDataPick: isAutoSetDataPickEnabledWithPreset(configService.weappViteConfig),
    stabilizeCssVarsRuntime,
    bindingManifestSourceFile: resolveBindingManifestSourceFile(vuePath, configService),
    runtimeBindingManifest: configService.isDev ? 'diagnostic' : 'compact',
    pageLayout,
    appShell,
    warn: (message: string) => logger.warn(message),
    autoUsingComponents: {
      enabled: true,
      warn: (message: string) => logger.warn(message),
      resolveUsingComponentPath: registerResolvedComponentEntry,
    },
    autoImportTags: {
      enabled: true,
      warn: (message: string) => logger.warn(message),
      resolveUsingComponent: async (tag: string, importerFilename = vuePath) => {
        const autoImportService = ctx.autoImportService
        if (!autoImportService) {
          return undefined
        }

        const version = typeof autoImportService.getVersion === 'function'
          ? autoImportService.getVersion()
          : 0
        const cacheKey = `${importerFilename}\0${tag}`
        const cached = autoImportResolveCache.get(cacheKey)
        const match = cached && cached.version === version
          ? cached.match
          : autoImportService.resolve(tag, importerFilename === vuePath ? importerBaseName : removeExtensionDeep(importerFilename))
        if (!cached || cached.version !== version) {
          autoImportResolveCache.set(cacheKey, {
            match,
            version,
          })
        }
        if (!match?.value) {
          return undefined
        }
        const sourceInfo = await resolveAutoImportComponentSourceType(match, importerFilename)
        const stableFrom = sourceInfo.sourceType === 'wevu-sfc'
          ? usingComponentFromResolvedFile(sourceInfo.resolvedId, configService)
          : undefined
        if (stableFrom && sourceInfo.resolvedId) {
          ctx.runtimeState?.build?.hmr?.externalComponentEntryMap?.set(
            removeExtensionDeep(stableFrom).replace(/^\/+/, ''),
            sourceInfo.resolvedId,
          )
        }
        return {
          ...match.value,
          ...sourceInfo,
          ...(stableFrom ? { from: stableFrom } : {}),
        }
      },
    },
    template: {
      platform: templatePlatformOptions.templatePlatform,
      htmlTagToWxml,
      htmlTagToWxmlTagClass,
      scopedSlotsCompiler,
      scopedSlotsRequireProps,
      nativeSlotContext,
      slotSingleRootNoWrapper,
      slotFallbackWrapper,
      slotFallbackWrapperStrategy,
      slotMultipleInstance,
      classStyleRuntime: templatePlatformOptions.classStyleRuntime,
      objectLiteralBindMode,
      mustacheInterpolation,
      teleport,
      baseLibraryVersion: resolveProjectBaseLibraryVersion(configService),
      baseLibraryHintState: resolveBaseLibraryHintState(configService),
      functionPropNames,
      templateSafeCallNames,
      formatWxml,
      preserveComments: true,
      wxsExtension: templatePlatformOptions.wxsExtension,
      classStyleWxsSrc,
    },
    style: {
      preprocessOptions: resolveSfcStylePreprocessOptions(configService),
    },
    json: {
      kind: jsonKind,
      defaults: jsonConfig?.defaults,
      mergeStrategy: jsonConfig?.mergeStrategy,
    },
    sfcSrc: createSfcResolveSrcOptions(pluginCtx, configService),
    jsx: {
      componentEntry,
      readFile: (filename: string) => transformUniAppCompatibilitySource(configService, readCompilerInputSync(configService, filename), filename),
      resolveId: typeof pluginCtx.resolve === 'function'
        ? async (source: string, importer: string) => {
          if (source.includes('?') || source === 'vue' || source === 'wevu') {
            return undefined
          }
          const id = await resolveCompilerModule(pluginCtx, configService, source, importer)
          return id && path.isAbsolute(id) && !id.includes('/node_modules/') ? id : undefined
        }
        : undefined,
    },
    wevuDefaults,
    minify: wevuMinify,
    sourceMap,
    componentMetaCache: state.componentMetaCache,
    nativeSlotContextCache: state.nativeSlotContextCache,
  } as const
  componentResolutionDependencies.set(options, resolutionDependencies)
  return options
}

export function createCompileVueFileOptions(
  ctx: CompilerContext,
  pluginCtx: any,
  vuePath: string,
  isPage: boolean,
  isApp: boolean,
  configService: NonNullable<CompilerContext['configService']>,
  state: CompileOptionsContext,
  resolvedPageLayout?: ResolvedPageLayoutPlan,
  resolvedAppShell?: ResolvedAppShell,
) {
  const delegatesComponentRegistration = shouldDelegateComponentRegistration(
    ctx,
    vuePath,
    isPage,
    isApp,
  )
  const pageLayout = toCompilerPageLayoutPlan(resolvedPageLayout)
  const pageLayoutSignature = createCompilerPageLayoutPlanSignature(resolvedPageLayout)
  const appShell = isPage && !isApp ? toCompilerAppShell(resolvedAppShell) : undefined
  const appShellSignature = createCompilerAppShellSignature(isPage && !isApp ? resolvedAppShell : undefined)
  const cacheKey = getCompileVueFileOptionsCacheKey(
    vuePath,
    isPage,
    isApp,
    delegatesComponentRegistration,
    state.emitResolvedComponentEntries !== false,
    pageLayoutSignature,
    appShellSignature,
  )
  // 同一 TSX 可能先被当作工具导入，稍后才通过 usingComponents 获得入口身份。
  const sourceId = delegatesComponentRegistration && /\.[jt]sx$/.test(vuePath) ? normalizeSourceId(vuePath) : undefined
  const hmr = ctx.runtimeState?.build?.hmr
  const relativeBase = sourceId && configService.relativeOutputPath(removeExtensionDeep(vuePath))
  const componentEntry = !sourceId
    || hmr?.resolvedEntryMap?.has(sourceId)
    || ctx.runtimeState?.lib?.entries?.has(sourceId)
    || Boolean(relativeBase && hmr?.externalComponentEntryMap?.get(toPosixPath(relativeBase)) === sourceId)
    || isLogicalEntrySource(sourceId, pluginCtx.getModuleInfo?.(vuePath)?.importers)
  const cached = state.compileOptionsCache?.get(cacheKey)
  // dev hook context 的外壳可能被复用，但内部 plugin driver 会在每轮重建后释放。
  // 其中的 resolve/emitFile 回调必须绑定当前 transform，不能跨 HMR 缓存。
  if (!configService.isDev && cached && cached.jsx?.componentEntry === componentEntry && compileOptionsOwners.get(cached) === pluginCtx) {
    return cached
  }

  const created = buildCompileVueFileOptions(
    ctx,
    pluginCtx,
    vuePath,
    isPage,
    isApp,
    configService,
    state,
    delegatesComponentRegistration,
    componentEntry,
    pageLayout,
    appShell,
  )
  compileOptionsOwners.set(created, pluginCtx)
  state.compileOptionsCache?.set(cacheKey, created)
  return created
}
