import type { OutputAsset, OutputBundle, OutputChunk } from 'rolldown'
import type { Plugin, ResolvedConfig } from 'vite'
import type { CompilerContext } from '../context'
import type { StyleEntry } from '../types'
import type {
  BundleStyleAnalysis,
  CssEmitPluginContext,
  SharedStyleImportCache,
} from './css/bundleStyleHelpers'
import type { StyleSidecarGroup } from './css/sidecarGrouping'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { parseSidecarSourceMetadata, parseStyleSidecar } from '../moduleGraph/protocol'
import { getHmrStyleUpdatePlan } from '../runtime/hmrStyleUpdate'
import { changeFileExtension, isJsOrTs } from '../utils'
import { getPathExistsTtlMs } from '../utils/cachePolicy'
import { normalizeWatchPath } from '../utils/path'
import { normalizeFsResolvedId } from '../utils/resolvedId'
import { toAbsoluteId } from '../utils/toAbsoluteId'
import { compilerSourceId } from './compilerPlugin/hmr'
import { hasManagedCompilerOutputMarker, isManagedCompilerEntry } from './compilerPluginRegistry'
import { resolveNativeStyleAssetUrls } from './css/assetUrls'
import {
  analyzeBundleStyles,
  consumePendingOwnerStyleSources,
  emitMissingManagedStyleAssets,
  emitPreparedCssAsset,
  extractPendingOwnerStyleSource,
  findGeneratorBoundary,
  hasViteStyleAssetPlaceholder,
  injectSharedStyleImportsCached,
  isPartialStylePublication,
  isSourceStyleAsset,
  preprocessStyleSource,
  readStyleGraphSource,
  recordPendingOwnerStyleSource,
  resolveFreshHmrStyleSourcePath,
  resolveMemoryStyleSource,
  resolveOutputStyleFileName,
  resolveStyleOwnerId,
  resolveViteStyleAssetPlaceholders,
  shouldPreprocessWithVite,
  shouldSkipUnchangedStyleHmrBundle,
} from './css/bundleStyleHelpers'
import {
  assertStylePreprocessing,
  beginStylePreprocessing,
  captureCompiledStyleSource,
  captureStylePreprocessorInput,
  closeStylePreprocessing,
  findPreparedStyleDependencies,
  findPreparedStyleSource,
  getPreparedSharedStyle,
  getPreparedStyleSource,
  hasStylePreprocessing,
  isPreparedStyleMissing,
  markCompiledStyleSource,
  prepareStylePreprocessing,
  recordStylePreprocessingError,
} from './css/preprocessorLifecycle'
import { cssCodeCache, processCssWithCache, renderSharedStyleEntry } from './css/shared/preprocessor'
import {
  collectSharedStyleEntries,
  injectSharedStyleImports,
  toPosixPath,
} from './css/shared/sharedStyles'
import { replaceSharedStyleDependencies } from './css/shared/sourceDependencies'
import { groupStyleSidecars } from './css/sidecarGrouping'
import { collectRenderedStyleSources, createRenderedStyleSourceCollector } from './css/styleOwnership'
import { pathExists as pathExistsCached } from './utils/cache'
import { syncCssImportDependencies } from './utils/invalidateEntry'

export { consumePendingOwnerStyleSources, cssCodeCache, recordPendingOwnerStyleSource }

interface PreparedStyleAsset {
  processedCss: string
}
interface PreparedOwnedStyleAsset {
  fileName: string
  modulePath: string
  normalizedFileName: string
  processedCss: string
}

interface SharedStyleEmissionTask {
  entry: StyleEntry
  fileName: string
  absolutePath: string
}

interface SharedStyleEmissionResult extends SharedStyleEmissionTask {
  css: string
}

interface SharedStyleImportAsset {
  fileName: string
  normalizedFileName: string
  css: string
}

async function prepareStyleSidecarAsset(
  ctx: CompilerContext,
  pluginCtx: CssEmitPluginContext,
  stylePath: string,
  bundle: OutputBundle,
  resolvedConfig?: ResolvedConfig,
) {
  const { configService } = ctx
  const fileName = resolveOutputStyleFileName(configService, stylePath)
  if (!fileName) {
    return false
  }
  if (isManagedCompilerEntry(ctx, stylePath)) {
    return false
  }
  if (isPreparedStyleMissing(ctx, pluginCtx, stylePath)) {
    return false
  }

  const rawCss = await resolveMemoryStyleSource(ctx, stylePath, pluginCtx) ?? await fs.readFile(stylePath, 'utf8')
  const { css, dependencies } = await preprocessStyleSource(ctx, pluginCtx, rawCss, stylePath, resolvedConfig)
  const graphSource = hasStylePreprocessing(ctx, pluginCtx) ? getPreparedStyleSource(ctx, pluginCtx, stylePath, true)! : rawCss
  syncCssImportDependencies(ctx, stylePath, graphSource, dependencies)
  if (typeof pluginCtx.addWatchFile === 'function') {
    for (const dependency of dependencies) {
      pluginCtx.addWatchFile(normalizeWatchPath(dependency))
    }
  }
  const assetCss = resolveNativeStyleAssetUrls(css, stylePath, fileName, bundle, resolvedConfig?.root ?? configService.cwd)
  const processedCss = await processCssWithCache(assetCss, configService)
  const sharedStyles = collectSharedStyleEntries(ctx, configService)
  const cssWithImports = injectSharedStyleImports(
    processedCss,
    stylePath,
    fileName,
    sharedStyles,
    configService,
  )

  return { fileName, css: resolveViteStyleAssetPlaceholders(cssWithImports, fileName, pluginCtx) }
}

export async function emitStyleSidecarAsset(
  ctx: CompilerContext,
  pluginCtx: {
    emitFile: (asset: { type: 'asset', fileName: string, source: string, originalFileName?: string }) => void
    addWatchFile?: (id: string) => void
  },
  bundle: OutputBundle,
  stylePath: string,
  resolvedConfig?: ResolvedConfig,
) {
  const prepared = await prepareStyleSidecarAsset(ctx, pluginCtx, stylePath, bundle, resolvedConfig)
  return prepared
    ? emitPreparedCssAsset(ctx, pluginCtx, bundle, prepared.fileName, prepared.css, { originalFileName: stylePath })
    : false
}

async function handleBundleEntry(
  this: any,
  ctx: CompilerContext,
  bundle: OutputBundle,
  bundleKey: string,
  asset: OutputAsset | OutputBundle[string],
  configService: CompilerContext['configService'],
  sharedStyles: Map<string, StyleEntry[]>,
  cssAssetOwners: Map<string, Set<string>>,
  emitted: Set<string>,
  sharedStyleImportCache: SharedStyleImportCache,
  resolvedConfig?: ResolvedConfig,
) {
  if (asset.type !== 'asset') {
    return
  }

  const toAbsolute = (id: string) => {
    const abs = toAbsoluteId(id, configService, undefined, { base: 'cwd' })
    return abs || id
  }

  const normalizeOwnerId = (id: string) => {
    return normalizeFsResolvedId(resolveStyleOwnerId(id), { stripLeadingNullByte: true })
  }
  const preparedStyleAssets = new Map<string, Promise<PreparedStyleAsset>>()

  const resolveOriginalStylePath = () => {
    const [rawOriginal] = asset.originalFileNames ?? []
    return rawOriginal
      ? toAbsolute(rawOriginal)
      : path.resolve(configService.absoluteSrcRoot, bundleKey)
  }

  const prepareStyleAssetForOwner = async (rawCss: string, preprocessId: string, shouldPreprocess: boolean) => {
    const cacheKey = `${shouldPreprocess ? 1 : 0}\0${preprocessId}\0${rawCss}`
    let cached = preparedStyleAssets.get(cacheKey)
    if (!cached) {
      cached = (async () => {
        const graphSource = await readStyleGraphSource(ctx, this, preprocessId, rawCss, shouldPreprocess)
        const preprocessInput = shouldPreprocess && hasViteStyleAssetPlaceholder(rawCss)
          ? graphSource
          : rawCss
        const { css, dependencies } = await preprocessStyleSource(ctx, this, preprocessInput, preprocessId, resolvedConfig, {
          enabled: shouldPreprocess,
        })
        syncCssImportDependencies(ctx, preprocessId, graphSource, dependencies)
        if (typeof this.addWatchFile === 'function') {
          for (const dependency of dependencies) {
            this.addWatchFile(normalizeWatchPath(dependency))
          }
        }
        const processedCss = await processCssWithCache(css, configService)
        return {
          processedCss,
        }
      })()
      preparedStyleAssets.set(cacheKey, cached)
    }
    return cached
  }

  const prepareOwnedStyleAsset = async (
    owner: string,
    preprocessId: string,
    shouldPreprocess: boolean,
  ): Promise<PreparedOwnedStyleAsset | undefined> => {
    const fileName = resolveOutputStyleFileName(configService, owner)
    if (!fileName) {
      return undefined
    }
    const rawCss = asset.source.toString()
    const { processedCss } = await prepareStyleAssetForOwner(rawCss, preprocessId, shouldPreprocess)
    return {
      fileName,
      modulePath: owner,
      normalizedFileName: toPosixPath(fileName),
      processedCss: resolveNativeStyleAssetUrls(processedCss, preprocessId, fileName, bundle, resolvedConfig?.root ?? configService.cwd),
    }
  }

  const emitStyleAssetForOwner = async (owner: string, preprocessId: string, shouldPreprocess: boolean) => {
    const prepared = await prepareOwnedStyleAsset(owner, preprocessId, shouldPreprocess)
    if (!prepared) {
      return undefined
    }
    const cssWithImports = injectSharedStyleImportsCached(
      prepared.processedCss,
      prepared.modulePath,
      prepared.fileName,
      sharedStyles,
      configService,
      sharedStyleImportCache,
    )
    emitPreparedCssAsset(ctx, this, bundle, prepared.fileName, cssWithImports)
    emitted.add(prepared.normalizedFileName)
    return prepared.normalizedFileName
  }

  const isCssAsset = bundleKey.endsWith('.css')
  const isFinalStyleAsset = bundleKey.endsWith(`.${configService.outputExtensions.wxss}`)
    && (!isCssAsset || path.posix.basename(bundleKey, '.css') === 'app')
  const isSourceStyleAssetKey = isSourceStyleAsset(bundleKey)
  const originalStylePath = resolveOriginalStylePath()
  if (
    isManagedCompilerEntry(ctx, originalStylePath)
    && !hasManagedCompilerOutputMarker(asset.source.toString())
  ) {
    delete bundle[bundleKey]
    return
  }

  if (isFinalStyleAsset) {
    const absOriginal = originalStylePath
    const fileName = resolveOutputStyleFileName(configService, absOriginal)

    if (fileName) {
      emitted.add(toPosixPath(fileName))
    }

    if (fileName) {
      const source = asset.source.toString()
      const normalizedFileName = toPosixPath(fileName)
      const freshHmrStyleSourcePath = resolveFreshHmrStyleSourcePath(ctx, normalizedFileName)
      const preprocessId = freshHmrStyleSourcePath ?? absOriginal
      const shouldPreprocess = shouldPreprocessWithVite(preprocessId)
        && (Boolean(freshHmrStyleSourcePath) || hasViteStyleAssetPlaceholder(source) || !hasStylePreprocessing(ctx, this))
      const graphSource = await readStyleGraphSource(ctx, this, preprocessId, source, shouldPreprocess)
      const preprocessInput = freshHmrStyleSourcePath
        ? await resolveMemoryStyleSource(ctx, freshHmrStyleSourcePath, this) ?? graphSource
        : shouldPreprocess && hasViteStyleAssetPlaceholder(source)
          ? graphSource
          : source
      const { css, dependencies } = await preprocessStyleSource(ctx, this, preprocessInput, preprocessId, resolvedConfig, {
        enabled: shouldPreprocess,
      })
      const graphCss = freshHmrStyleSourcePath ? preprocessInput : graphSource
      syncCssImportDependencies(ctx, preprocessId, graphCss, dependencies)
      if (typeof this.addWatchFile === 'function') {
        for (const dependency of dependencies) {
          this.addWatchFile(normalizeWatchPath(dependency))
        }
      }
      const assetCss = resolveNativeStyleAssetUrls(css, preprocessId, fileName, bundle, resolvedConfig?.root ?? configService.cwd)
      const processedCss = resolveViteStyleAssetPlaceholders(
        await processCssWithCache(assetCss, configService),
        fileName,
        this,
      )
      if (fileName !== bundleKey) {
        delete bundle[bundleKey]
        emitPreparedCssAsset(ctx, this, bundle, fileName, processedCss)
      }
      else if (processedCss !== source) {
        asset.source = processedCss
      }
      ctx.runtimeState?.css?.emittedSource.set(normalizedFileName, processedCss)
    }

    return
  }

  if (!isCssAsset && !isSourceStyleAssetKey) {
    return
  }

  const ownersFromChunks = cssAssetOwners.get(bundleKey)
  const owners = ownersFromChunks?.size
    ? ownersFromChunks
    : new Set(
        (asset.originalFileNames ?? [])
          .map(normalizeOwnerId)
          .filter((originalFileName) => {
            return isJsOrTs(originalFileName) || originalFileName.endsWith('.vue')
          })
          .map(toAbsolute),
      )

  if (!owners.size) {
    if (isSourceStyleAssetKey && !isCssAsset) {
      await emitStyleAssetForOwner(resolveOriginalStylePath(), resolveOriginalStylePath(), !isCssAsset)
      delete bundle[bundleKey]
      return
    }
    delete bundle[bundleKey]
    return
  }

  const preparedOwners = (await Promise.all(Array.from(owners).map(async (owner) => {
    return await prepareOwnedStyleAsset(owner, resolveOriginalStylePath(), !isCssAsset)
  }))).filter((prepared): prepared is PreparedOwnedStyleAsset => prepared !== undefined)
  const normalizedBundleKey = toPosixPath(bundleKey)
  if (!isCssAsset || !preparedOwners.some(prepared => prepared.normalizedFileName === normalizedBundleKey)) {
    delete bundle[bundleKey]
  }
  return preparedOwners
}

async function emitSharedStyleEntries(
  this: any,
  ctx: CompilerContext,
  sharedStyles: Map<string, StyleEntry[]>,
  emitted: Set<string>,
  configService: CompilerContext['configService'],
  bundle: OutputBundle,
  resolvedConfig?: ResolvedConfig,
) {
  if (!sharedStyles.size) {
    return
  }

  const tasks: SharedStyleEmissionTask[] = []
  for (const entries of sharedStyles.values()) {
    for (const entry of entries) {
      const fileName = toPosixPath(entry.outputRelativePath)
      if (emitted.has(fileName)) {
        continue
      }

      const absolutePath = entry.absolutePath
      if (typeof this.addWatchFile === 'function') {
        this.addWatchFile(normalizeWatchPath(absolutePath))
      }

      tasks.push({
        entry,
        fileName,
        absolutePath,
      })
    }
  }

  const renderedEntries = await Promise.all(tasks.map(async (task): Promise<SharedStyleEmissionResult | undefined> => {
    const { entry, absolutePath, fileName } = task

    if (!await pathExistsCached(absolutePath, { ttlMs: getPathExistsTtlMs(configService) })) {
      return undefined
    }

    const prepared = hasStylePreprocessing(ctx, this) ? getPreparedSharedStyle(ctx, this, absolutePath) : undefined
    const { css: renderedCss, dependencies, source } = await renderSharedStyleEntry(entry, configService, resolvedConfig, prepared)
    const graphCss = source ?? await readStyleGraphSource(ctx, this, absolutePath, renderedCss)
    syncCssImportDependencies(ctx, absolutePath, graphCss, dependencies)
    if (typeof this.addWatchFile === 'function' && dependencies.length) {
      for (const dependency of dependencies) {
        if (dependency && dependency !== absolutePath) {
          this.addWatchFile(normalizeWatchPath(dependency))
        }
      }
    }

    const assetCss = resolveNativeStyleAssetUrls(renderedCss, absolutePath, fileName, bundle, resolvedConfig?.root ?? configService.cwd)
    const css = resolveViteStyleAssetPlaceholders(await processCssWithCache(assetCss, configService), fileName, this)

    return {
      ...task,
      css,
    }
  }))

  for (const result of renderedEntries) {
    if (!result) {
      continue
    }
    if (emitted.has(result.fileName)) {
      continue
    }

    if (bundle[result.fileName]) {
      delete bundle[result.fileName]
    }

    emitted.add(result.fileName)
    emitPreparedCssAsset(ctx, this, bundle, result.fileName, result.css)
  }
}

async function prepareSharedStyleImportForModule(
  sharedStyles: Map<string, StyleEntry[]>,
  configService: CompilerContext['configService'],
  sharedStyleImportCache: SharedStyleImportCache,
  moduleId: string,
): Promise<SharedStyleImportAsset | undefined> {
  const { outputExtensions } = configService
  const relativeModulePath = configService.relativeAbsoluteSrcRoot(moduleId)
  if (!relativeModulePath) {
    return
  }

  const converted = changeFileExtension(moduleId, outputExtensions.wxss)
  const fileName = configService.relativeOutputPath(converted)
  if (!fileName) {
    return
  }

  const normalizedFileName = toPosixPath(fileName)

  const cssWithImports = injectSharedStyleImportsCached(
    '',
    moduleId,
    fileName,
    sharedStyles,
    configService,
    sharedStyleImportCache,
  )

  if (!cssWithImports.trim()) {
    return
  }

  const processedCss = await processCssWithCache(cssWithImports, configService)

  return {
    fileName,
    normalizedFileName,
    css: processedCss,
  }
}

async function emitSharedStyleImportsForChunks(
  this: any,
  ctx: CompilerContext,
  sharedStyles: Map<string, StyleEntry[]>,
  emitted: Set<string>,
  configService: CompilerContext['configService'],
  bundle: OutputBundle,
  facadeChunks: OutputChunk[],
  sharedStyleImportCache: SharedStyleImportCache,
) {
  if (!sharedStyles.size) {
    return
  }

  const handledModuleIds = new Set<string>()

  const chunkImportAssets = await Promise.all(
    facadeChunks.map(async (output) => {
      const moduleId = output.facadeModuleId
      if (!moduleId) {
        return
      }
      const ownerId = resolveStyleOwnerId(moduleId)
      handledModuleIds.add(normalizeFsResolvedId(ownerId))

      return prepareSharedStyleImportForModule(sharedStyles, configService, sharedStyleImportCache, ownerId)
    }),
  )
  for (const asset of chunkImportAssets) {
    if (!asset || emitted.has(asset.normalizedFileName)) {
      continue
    }
    emitPreparedCssAsset(ctx, this, bundle, asset.fileName, asset.css)
    emitted.add(asset.normalizedFileName)
  }

  if (!ctx.configService?.isDev) {
    return
  }

  const importerOwners = getHmrStyleUpdatePlan(ctx.configService)?.cssImporterOwners
  if (!importerOwners?.size) {
    return
  }

  const hmrImportAssets = await Promise.all(
    Array.from(importerOwners).map(async (moduleId) => {
      if (handledModuleIds.has(normalizeFsResolvedId(moduleId))) {
        return
      }
      return prepareSharedStyleImportForModule(sharedStyles, configService, sharedStyleImportCache, moduleId)
    }),
  )
  for (const asset of hmrImportAssets) {
    if (!asset || emitted.has(asset.normalizedFileName)) {
      continue
    }
    emitPreparedCssAsset(ctx, this, bundle, asset.fileName, asset.css)
    emitted.add(asset.normalizedFileName)
  }
}

function collectUpdatingSidecarOwners(
  ctx: CompilerContext,
  pluginCtx: CssEmitPluginContext,
  bundle: OutputBundle,
  resolvedConfig?: ResolvedConfig,
): Set<string> | undefined {
  const plan = ctx.configService.isDev ? getHmrStyleUpdatePlan(ctx.configService) : undefined
  // 完整发布会替换归属清单，即使样式计划只涉及一个 owner，也必须登记全部独立 sidecar。
  if (!plan || plan.full || !isPartialStylePublication(ctx, resolvedConfig)) {
    return
  }
  const outputOwners = (sources: Iterable<string>) => Array.from(sources).flatMap((source) => {
    const output = resolveOutputStyleFileName(ctx.configService, source)
    return output ? [toPosixPath(output)] : []
  })
  const registeredOwners = new Set(outputOwners(ctx.runtimeState?.css?.sidecarImports ?? []))
  if (!registeredOwners.size) {
    return registeredOwners
  }
  const updatingOwners = new Set(outputOwners([
    ...plan.styleFiles,
    ...plan.cssImporterOwners,
    ...plan.compilerContentOwners.keys(),
  ]).filter(owner => registeredOwners.has(owner)))
  for (const output of Object.values(bundle)) {
    if (output.type !== 'chunk' || !output.facadeModuleId) {
      continue
    }
    const source = resolveStyleOwnerId(output.facadeModuleId)
    if (!plan.sourceFiles.has(normalizeFsResolvedId(source))) {
      continue
    }
    const owner = outputOwners([source])[0]
    if (!owner || !registeredOwners.has(owner) || updatingOwners.has(owner)
      || !pluginCtx.getModuleInfo?.(output.facadeModuleId)) {
      continue
    }
    // 本轮真实入口撤销最后一个 CSS 导入时，只让剩余独立 sidecar 接管。
    // 此归属同时阻止提前跳过，仍有真实样式来源的入口继续使用 Vite 产物。
    if (!collectRenderedStyleSources(pluginCtx, output.facadeModuleId).size) {
      updatingOwners.add(owner)
    }
  }
  return updatingOwners
}

async function emitCollectedStyleSidecars(
  this: any,
  ctx: CompilerContext,
  bundle: OutputBundle,
  emittedOwners: Set<string>,
  updatingOwners: ReadonlySet<string> | undefined,
  sidecarGroups: ReadonlyMap<string, StyleSidecarGroup>,
  resolvedConfig?: ResolvedConfig,
) {
  if (!sidecarGroups.size) {
    return
  }
  const ownerSidecars = new Map<string, {
    fileName: string
    originalFileName: string
    sources: Map<string, string>
  }>()
  for (const [owner, sidecars] of sidecarGroups) {
    // 本轮 owner 产物已包含真实导入和独立原生 sidecar，仅补尚未生成的目标。
    if (emittedOwners.has(owner)) {
      continue
    }
    // 登记并集属于整个开发会话；增量代只能补发本轮样式计划涉及的 owner。
    // 未触碰 owner 的完整编译结果由原生发布保留，不能用原始 sidecar 覆盖。
    if (updatingOwners && !updatingOwners.has(owner)) {
      continue
    }
    ownerSidecars.set(owner, {
      fileName: sidecars.fileName,
      originalFileName: sidecars.sidecars[0]!.path,
      sources: new Map(sidecars.sidecars.map(sidecar => [sidecar.sourceId, sidecar.path])),
    })
  }
  await Promise.all(Array.from(ownerSidecars.values(), async (group) => {
    const sidecars = await Promise.all(Array.from(group.sources.values(), stylePath =>
      prepareStyleSidecarAsset(ctx, this, stylePath, bundle, resolvedConfig)))
    const fragments = sidecars.flatMap(sidecar => sidecar ? [sidecar.css] : [])
    if (fragments.length) {
      // 同一输出合并后只发布一次，避免并发 sidecar 覆盖彼此及完整内容缓存。
      emitPreparedCssAsset(ctx, this, bundle, group.fileName, fragments.join('\n'), {
        originalFileName: group.originalFileName,
      })
      emittedOwners.add(toPosixPath(group.fileName))
    }
  }))
}

async function generateBundleSharedCss(
  this: any,
  ctx: CompilerContext,
  configService: CompilerContext['configService'],
  bundle: OutputBundle,
  analysis: BundleStyleAnalysis,
  updatingSidecarOwners: ReadonlySet<string> | undefined,
  resolvedConfig?: ResolvedConfig,
) {
  consumePendingOwnerStyleSources(ctx)
  const sharedStyles = collectSharedStyleEntries(ctx, configService)
  const emitted = new Set<string>()
  const {
    facadeChunks,
    ownersByCssAsset,
    styleAssets,
  } = analysis
  const sharedStyleImportCache: SharedStyleImportCache = new Map()
  const tasks = styleAssets.map(({ bundleKey, asset }) => {
    return handleBundleEntry.call(this, ctx, bundle, bundleKey, asset, configService, sharedStyles, ownersByCssAsset, emitted, sharedStyleImportCache, resolvedConfig)
  })

  const preparedOwnerStyles = (await Promise.all(tasks))
    .flatMap(result => result ?? [])
  const ownerStyleGroups = new Map<string, {
    fileName: string
    fragments: string[]
    modulePath: string
    sources: Set<string>
  }>()
  const collectSources = createRenderedStyleSourceCollector(this)
  for (const prepared of preparedOwnerStyles) {
    let group = ownerStyleGroups.get(prepared.normalizedFileName)
    if (!group) {
      group = {
        fileName: prepared.fileName,
        fragments: [],
        modulePath: prepared.modulePath,
        sources: new Set<string>(),
      }
      ownerStyleGroups.set(prepared.normalizedFileName, group)
    }
    group.fragments.push(prepared.processedCss)
    for (const source of collectSources(prepared.modulePath)) {
      group.sources.add(compilerSourceId(source))
    }
  }
  const sidecarGroups = groupStyleSidecars(ctx.runtimeState?.css?.sidecarImports ?? [], file => resolveOutputStyleFileName(configService, file))
  for (const [normalizedFileName, group] of ownerStyleGroups) {
    const mergedCss = group.fragments.join('\n')
    let cssWithImports = injectSharedStyleImportsCached(
      mergedCss,
      group.modulePath,
      group.fileName,
      sharedStyles,
      configService,
      sharedStyleImportCache,
    )
    const independentSidecars = (sidecarGroups.get(normalizedFileName)?.sidecars ?? [])
      .filter(sidecar => !group.sources.has(sidecar.sourceId))
      .map(sidecar => sidecar.path)
    const sidecarStyles = await Promise.all(independentSidecars.map(stylePath =>
      prepareStyleSidecarAsset(ctx, this, stylePath, bundle, resolvedConfig),
    ))
    const sidecarCss = sidecarStyles.flatMap(style => style ? [style.css] : [])
    if (sidecarCss.length) {
      // 相邻原生样式与 SFC 内容必须先合并，再更新本轮产物和 HMR 缓存。
      cssWithImports = [...sidecarCss, cssWithImports].join('\n')
    }
    if (group.fragments.some(fragment => findGeneratorBoundary(fragment) >= 0)) {
      const ownerCss = [...sidecarCss, ...group.fragments]
        .map(extractPendingOwnerStyleSource)
        .filter(Boolean)
        .join('\n')
      const ownerCssWithImports = injectSharedStyleImportsCached(
        ownerCss,
        group.modulePath,
        group.fileName,
        sharedStyles,
        configService,
        sharedStyleImportCache,
      )
      recordPendingOwnerStyleSource(ctx, group.fileName, ownerCssWithImports)
    }
    emitPreparedCssAsset(ctx, this, bundle, group.fileName, cssWithImports)
    emitted.add(normalizedFileName)
  }
  // 最终资产、真实 CSS 和独立 sidecar 共用本轮输出归属；共享导入只补尚未生成的 owner。
  await emitCollectedStyleSidecars.call(this, ctx, bundle, emitted, updatingSidecarOwners, sidecarGroups, resolvedConfig)
  await emitSharedStyleEntries.call(this, ctx, sharedStyles, emitted, configService, bundle, resolvedConfig)
  await emitSharedStyleImportsForChunks.call(this, ctx, sharedStyles, emitted, configService, bundle, facadeChunks, sharedStyleImportCache)
}

export function css(ctx: CompilerContext): Plugin[] {
  const { configService } = ctx
  let resolvedConfig: ResolvedConfig | undefined
  return [
    {
      name: 'weapp-vite:css',
      enforce: 'pre',
      configResolved(config) {
        resolvedConfig = config
      },
      buildStart() {
        beginStylePreprocessing(ctx, this)
      },
      async transform(code, id) {
        const sidecar = parseStyleSidecar(id)
        if (!resolvedConfig || sidecar === null || (!sidecar && !shouldPreprocessWithVite(id))) {
          return null
        }
        const sourceId = normalizeFsResolvedId(sidecar?.sourceId ?? id, { stripLeadingNullByte: true })
        if (!shouldPreprocessWithVite(sourceId)) {
          return null
        }
        try {
          const diskSource = await fs.readFile(sourceId, 'utf8')
          captureStylePreprocessorInput(ctx, this, sourceId, { code, diskSource })
        }
        catch {}
        return null
      },
      buildEnd: {
        order: 'pre',
        sequential: true,
        async handler(error) {
          if (error || !resolvedConfig) {
            closeStylePreprocessing(ctx, this)
            return
          }
          try {
            const sharedFiles = new Set([...collectSharedStyleEntries(ctx, configService).values()].flatMap(entries => entries.map(entry => entry.absolutePath)))
            const files = new Set([
              ...ctx.runtimeState?.css?.sidecarImports ?? [],
              ...ctx.runtimeState?.css?.transformedSidecarSource.keys() ?? [],
              ...getHmrStyleUpdatePlan(configService)?.styleFiles ?? [],
              ...sharedFiles,
            ])
            for (const id of this.getModuleIds()) {
              if (parseSidecarSourceMetadata(id)?.dependencyOnly || /[?&](?:raw|url)(?:[=&]|$)/.test(id)) {
                continue
              }
              const file = normalizeFsResolvedId(id, { stripLeadingNullByte: true })
              if (isSourceStyleAsset(file)) {
                files.add(file)
              }
            }
            await prepareStylePreprocessing(ctx, this, resolvedConfig, files, file => shouldPreprocessWithVite(file) || sharedFiles.has(file))
            assertStylePreprocessing(ctx, this)
            // 共享来源按完整图阶段登记；局部输出已由其他分支发射时，产物去重不能退休依赖归属。
            replaceSharedStyleDependencies(ctx.moduleGraphService, [...sharedFiles].flatMap((file) => {
              const source = findPreparedStyleSource(ctx, this, file)
              return source === undefined
                ? []
                : [{
                    source: file,
                    dependencies: syncCssImportDependencies(ctx, file, source, findPreparedStyleDependencies(ctx, this, file)),
                  }]
            }))
          }
          catch (error) {
            recordStylePreprocessingError(ctx, this, error)
          }
        },
      },
      closeBundle() {
        closeStylePreprocessing(ctx, this)
      },
      closeWatcher() {
        closeStylePreprocessing(ctx, this)
      },
      generateBundle: {
        // Vite 必须先完成 CSS 分块、纯样式 chunk 清理和产物定稿，再把资产归属到小程序 owner。
        order: 'post',
        async handler(_opts, bundle) {
          assertStylePreprocessing(ctx, this)
          const rolldownBundle = bundle as unknown as OutputBundle
          const updatingSidecarOwners = collectUpdatingSidecarOwners(ctx, this, rolldownBundle, resolvedConfig)
          if (!shouldSkipUnchangedStyleHmrBundle(ctx, rolldownBundle, updatingSidecarOwners, resolvedConfig)) {
            const styleAnalysis = analyzeBundleStyles(rolldownBundle)
            await generateBundleSharedCss.call(this, ctx, configService, bundle, styleAnalysis, updatingSidecarOwners, resolvedConfig)
          }
          emitMissingManagedStyleAssets(ctx, this, rolldownBundle)
        },
      },
    },
    {
      name: 'weapp-vite:css-sidecar-source',
      buildEnd: {
        order: 'post',
        sequential: true,
        handler() {
          assertStylePreprocessing(ctx, this)
        },
      },
      async transform(code, id) {
        const sidecar = parseStyleSidecar(id)
        if (sidecar === undefined && resolvedConfig && hasStylePreprocessing(ctx, this) && shouldPreprocessWithVite(id)) {
          // 普通图内样式同样已经过 Vite CSS；只保存规范请求，避免混淆不同 query 的转换。
          try {
            const sourceId = normalizeFsResolvedId(id, { stripLeadingNullByte: true })
            const diskSource = await fs.readFile(sourceId, 'utf8')
            captureCompiledStyleSource(ctx, this, sourceId, { code, diskSource }, resolvedConfig)
          }
          catch {}
          return null
        }
        if (!sidecar) {
          return null
        }
        const sourceId = normalizeFsResolvedId(sidecar.sourceId, { stripLeadingNullByte: true })
        try {
          const diskSource = await fs.readFile(sourceId, 'utf8')
          const source = { code, diskSource }
          if (resolvedConfig && shouldPreprocessWithVite(sourceId)) {
            markCompiledStyleSource(source, resolvedConfig, this)
            captureCompiledStyleSource(ctx, this, sourceId, source, resolvedConfig)
          }
          ctx.runtimeState?.css?.transformedSidecarSource.set(sourceId, source)
        }
        catch {
          ctx.runtimeState?.css?.transformedSidecarSource.delete(sourceId)
        }
        return null
      },
    },
  ]
}
