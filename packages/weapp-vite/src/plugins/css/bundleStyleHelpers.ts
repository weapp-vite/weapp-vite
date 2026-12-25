import type { OutputAsset, OutputBundle, OutputChunk } from 'rolldown'
import type { ResolvedConfig } from 'vite'
import type { CompilerContext } from '../../context'
import type { StyleEntry } from '../../types'
import type { StylePreprocessorHookContext } from './preprocessorLifecycle'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { resolveGraphOutputOwner } from '../../moduleGraph/outputMetadata'
import { isSourceStyleExtension } from '../../platforms/sourceAssets'
import { getHmrStyleUpdatePlan } from '../../runtime/hmrStyleUpdate'
import { changeFileExtension } from '../../utils'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { findManagedCompilerEntryMarker, hasManagedCompilerOutputMarker } from '../compilerPluginRegistry'
import { findManagedTailwindcssEntryMarker } from '../tailwindcssMarker'
import {
  consumeStylePreprocessing,
  findPreparedStyleDependencies,
  findPreparedStyleSource,
  getPreparedStyleSource,
  hasStylePreprocessing,
} from './preprocessorLifecycle'
import {
  prependSharedStyleImports,
  resolveSharedStyleImportStatements,
  toPosixPath,
} from './shared/sharedStyles'
import { collectRenderedStyleSources } from './styleOwnership'

interface ViteMetadata {
  importedCss?: Set<string>
}

type OutputChunkWithViteMetadata = OutputChunk & {
  viteMetadata?: ViteMetadata
}

export interface BundleStyleAnalysis {
  facadeChunks: OutputChunk[]
  ownersByCssAsset: Map<string, Set<string>>
  styleAssets: Array<{
    bundleKey: string
    asset: OutputAsset
  }>
}

export type SharedStyleImportCache = Map<string, string[]>

export interface CssEmitPluginContext extends StylePreprocessorHookContext {
  addWatchFile?: (id: string) => void
  emitFile: (asset: { type: 'asset', fileName: string, source: string, originalFileName?: string }) => void
  getFileName?: (referenceId: string) => string
  getModuleInfo?: Parameters<typeof collectRenderedStyleSources>[0]['getModuleInfo']
}

const LEADING_BLANK_LINES_RE = /^(?:[ \t]*\r?\n)+/
const VITE_PREPROCESS_STYLE_RE = /\.(?:acss|css|less|sass|scss|styl|stylus|pcss|postcss|sss)$/
const TAILWIND_GENERATOR_PLACEHOLDER = '/*! weapp-tailwindcss generator-placeholder */'
const VITE_STYLE_ASSET_PLACEHOLDER_RE = /__VITE_ASSET__([\w$]+)__(?:\$_(.*?)__)?/g

const pendingOwnerStyleSources = new WeakMap<CompilerContext, Map<string, string[]>>()

export function resolveViteStyleAssetPlaceholders(
  source: string,
  fileName: string,
  pluginCtx: CssEmitPluginContext,
) {
  if (!source.includes('__VITE_ASSET__') || typeof pluginCtx.getFileName !== 'function') {
    return source
  }

  return source.replace(VITE_STYLE_ASSET_PLACEHOLDER_RE, (_placeholder, referenceId: string, postfix = '') => {
    const assetFileName = toPosixPath(pluginCtx.getFileName!(referenceId))
    const relativePath = path.posix.relative(path.posix.dirname(toPosixPath(fileName)), assetFileName)
    const assetUrl = relativePath.startsWith('.') ? relativePath : `./${relativePath}`
    return `${encodeURI(assetUrl)}${postfix}`
  })
}

export function consumePendingOwnerStyleSources(ctx: CompilerContext) {
  const sources = pendingOwnerStyleSources.get(ctx)
  pendingOwnerStyleSources.delete(ctx)
  return sources
}

export function findGeneratorBoundary(css: string) {
  const externalIndex = css.indexOf(TAILWIND_GENERATOR_PLACEHOLDER)
  const managedIndex = findManagedTailwindcssEntryMarker(css)
  const compilerIndex = findManagedCompilerEntryMarker(css)
  const boundaryIndexes = [externalIndex, managedIndex, compilerIndex].filter(index => index >= 0)
  return boundaryIndexes.length > 0 ? Math.min(...boundaryIndexes) : -1
}

export function extractPendingOwnerStyleSource(css: string) {
  const boundary = findGeneratorBoundary(css)
  return (boundary < 0 ? css : css.slice(0, boundary)).trim()
}

export function recordPendingOwnerStyleSource(ctx: CompilerContext, fileName: string, css: string) {
  const authorCss = extractPendingOwnerStyleSource(css)
  if (!authorCss) {
    return
  }
  const sources = pendingOwnerStyleSources.get(ctx) ?? new Map<string, string[]>()
  const fragments = sources.get(fileName) ?? []
  if (!fragments.includes(authorCss)) {
    fragments.push(authorCss)
  }
  sources.set(fileName, fragments)
  pendingOwnerStyleSources.set(ctx, sources)
}

export function stripLeadingBlankLines(code: string) {
  return code.replace(LEADING_BLANK_LINES_RE, '')
}

export function isSourceStyleAsset(fileName: string) {
  const extension = path.extname(fileName)
  return isSourceStyleExtension(extension)
    || /\.(?:stylus|pcss|postcss|sss)$/.test(fileName)
}

export function isStyleBundleAsset(output: OutputBundle[string], bundleKey: string): output is OutputAsset {
  if (output.type !== 'asset') {
    return false
  }
  const fileName = output.fileName || bundleKey
  return isSourceStyleAsset(fileName)
}

export function hasStyleBundleAsset(bundle: OutputBundle) {
  for (const [bundleKey, output] of Object.entries(bundle)) {
    if (isStyleBundleAsset(output, bundleKey)) {
      return true
    }
  }
  return false
}

export function isPartialStylePublication(ctx: CompilerContext, resolvedConfig?: ResolvedConfig) {
  const hmr = ctx.runtimeState?.build?.hmr
  return ctx.configService.isDev
    && resolvedConfig?.experimental?.bundledDev !== true
    && hmr?.isRebuild === true
    && hmr.didEmitAllEntries !== true
}

export function shouldSkipUnchangedStyleHmrBundle(
  ctx: CompilerContext,
  bundle: OutputBundle,
  updatingSidecarOwners: ReadonlySet<string> | undefined,
  resolvedConfig?: ResolvedConfig,
) {
  if (!isPartialStylePublication(ctx, resolvedConfig)) {
    return false
  }

  const plan = getHmrStyleUpdatePlan(ctx.configService)
  if (!plan || plan.full) {
    return false
  }

  return !plan.styleFiles.size && !plan.compilerContentOwners.size
    && !updatingSidecarOwners?.size && !hasStyleBundleAsset(bundle)
}

export function shouldPreprocessWithVite(fileName: string) {
  return VITE_PREPROCESS_STYLE_RE.test(fileName)
}

export function hasViteStyleAssetPlaceholder(source: string) {
  return source.includes('__VITE_ASSET__') || source.includes('__VITE_PUBLIC_ASSET__')
}

export async function preprocessStyleSource(
  ctx: CompilerContext,
  pluginCtx: StylePreprocessorHookContext,
  code: string,
  fileName: string,
  resolvedConfig: ResolvedConfig | undefined,
  options?: {
    enabled?: boolean
  },
) {
  const normalizedCss = stripLeadingBlankLines(code)
  if (!resolvedConfig || options?.enabled === false || !shouldPreprocessWithVite(fileName)) {
    return {
      css: normalizedCss,
      dependencies: findPreparedStyleDependencies(ctx, pluginCtx, fileName),
    }
  }

  const processed = await consumeStylePreprocessing(ctx, pluginCtx, resolvedConfig, fileName, normalizedCss)
  return {
    css: stripLeadingBlankLines(processed.code),
    dependencies: processed.deps ? Array.from(processed.deps) : [],
  }
}

export async function readStyleGraphSource(ctx: CompilerContext, hook: StylePreprocessorHookContext, stylePath: string, fallback: string, required = true) {
  if (hasStylePreprocessing(ctx, hook) && isSourceStyleAsset(stylePath)) {
    return required ? getPreparedStyleSource(ctx, hook, stylePath, true)! : findPreparedStyleSource(ctx, hook, stylePath) ?? fallback
  }
  try {
    return await fs.readFile(stylePath, 'utf8')
  }
  catch {
    return fallback
  }
}

export async function resolveMemoryStyleSource(ctx: CompilerContext, stylePath: string, hook?: StylePreprocessorHookContext) {
  if (hook && hasStylePreprocessing(ctx, hook)) {
    return getPreparedStyleSource(ctx, hook, stylePath)
  }
  const sourceId = normalizeFsResolvedId(stylePath, { stripLeadingNullByte: true })
  const cache = ctx.runtimeState?.css?.transformedSidecarSource
  const cached = cache?.get(sourceId)
  if (!cached) {
    return
  }
  try {
    const diskSource = await fs.readFile(stylePath, 'utf8')
    if (diskSource === cached.diskSource) {
      return cached.code
    }
  }
  catch {}
  cache?.delete(sourceId)
}

export function resolveOutputStyleFileName(
  configService: CompilerContext['configService'],
  stylePath: string,
) {
  return configService.relativeOutputPath(
    changeFileExtension(stylePath, configService.outputExtensions.wxss),
  )
}

export function resolveCurrentHmrStyleSourcePath(
  ctx: CompilerContext,
  normalizedFileName: string,
) {
  return [...getHmrStyleUpdatePlan(ctx.configService)?.styleFiles ?? []].find((file) => {
    const outputFile = resolveOutputStyleFileName(ctx.configService, file)
    return outputFile !== undefined && toPosixPath(outputFile) === normalizedFileName
  })
}

export function resolveFreshHmrStyleSourcePath(
  ctx: CompilerContext,
  normalizedFileName: string,
) {
  const currentHmrFile = resolveCurrentHmrStyleSourcePath(ctx, normalizedFileName)
  if (!currentHmrFile || currentHmrFile.endsWith('.css') || !shouldPreprocessWithVite(currentHmrFile)) {
    return undefined
  }
  return currentHmrFile
}

// 样式缓存只保存准备内容；最终内容去重必须在发布阶段登记所有权之后执行。
export function emitPreparedCssAsset(
  ctx: CompilerContext,
  pluginCtx: CssEmitPluginContext,
  bundle: OutputBundle,
  fileName: string,
  source: string,
  options?: {
    originalFileName?: string
  },
) {
  const normalizedFileName = toPosixPath(fileName)
  const cache = ctx.runtimeState?.css?.emittedSource
  const existing = bundle[fileName]
  const resolvedSource = resolveViteStyleAssetPlaceholders(source, fileName, pluginCtx)
  if (existing?.type === 'asset') {
    const current = existing.source?.toString?.() ?? ''
    if (current !== resolvedSource) {
      existing.source = resolvedSource
    }
    cache?.set(normalizedFileName, resolvedSource)
    return true
  }

  pluginCtx.emitFile({
    type: 'asset',
    fileName,
    ...(options?.originalFileName ? { originalFileName: options.originalFileName } : {}),
    source: resolvedSource,
  })
  cache?.set(normalizedFileName, resolvedSource)
  return true
}

export function injectSharedStyleImportsCached(
  css: string,
  modulePath: string,
  fileName: string,
  sharedStyles: Map<string, StyleEntry[]>,
  configService: CompilerContext['configService'],
  cache: SharedStyleImportCache,
) {
  const cacheKey = `${modulePath}\0${fileName}`
  let statements = cache.get(cacheKey)
  if (!statements) {
    statements = resolveSharedStyleImportStatements(modulePath, fileName, sharedStyles, configService)
    cache.set(cacheKey, statements)
  }

  let missingStatements: string[] | undefined
  for (const statement of statements) {
    if (css.includes(statement)) {
      continue
    }
    missingStatements ??= []
    missingStatements.push(statement)
  }
  if (!missingStatements?.length) {
    return css
  }
  return prependSharedStyleImports(css, missingStatements)
}

export function emitMissingManagedStyleAssets(ctx: CompilerContext, pluginCtx: CssEmitPluginContext, bundle: OutputBundle) {
  if (!ctx.configService.isDev) {
    return
  }
  const emittedSource = ctx.runtimeState?.css?.emittedSource
  if (!emittedSource?.size) {
    return
  }
  // 只有缺失的托管样式需要反查入口，普通页面不必逐个解析输出路径。
  let missing = false
  for (const [name, source] of emittedSource) {
    if (!bundle[name] && hasManagedCompilerOutputMarker(source)) {
      missing = true
      break
    }
  }
  if (!missing) {
    return
  }
  for (const output of Object.values(bundle)) {
    if (output.type !== 'chunk' || !output.facadeModuleId) {
      continue
    }
    const ownerId = resolveGraphOutputOwner(output.facadeModuleId) ?? output.facadeModuleId
    const fileName = resolveOutputStyleFileName(ctx.configService, ownerId)
    const source = fileName && emittedSource.get(toPosixPath(fileName))
    if (!fileName || bundle[fileName] || !source || !hasManagedCompilerOutputMarker(source)) {
      continue
    }
    if (pluginCtx.getModuleInfo?.(output.facadeModuleId) && !collectRenderedStyleSources(pluginCtx, output.facadeModuleId).size) {
      // 移除最后一个样式导入后 Vite 不再生成 CSS；由当前模块图撤销归属，清空已发布内容。
      emitPreparedCssAsset(ctx, pluginCtx, bundle, fileName, '')
    }
  }
  for (const [fileName, source] of emittedSource) {
    if (bundle[fileName] || !hasManagedCompilerOutputMarker(source)) {
      continue
    }
    // 内容变化可能只产出页面 chunk；使用 owner 已合并的完整待生成内容，
    // 保留作者规则、共享导入及入口位置，最终仍由编译器 output hook 替换标记。
    emitPreparedCssAsset(ctx, pluginCtx, bundle, fileName, source)
  }
}

export function resolveStyleOwnerId(id: string) {
  return resolveGraphOutputOwner(id) ?? id
}

export function analyzeBundleStyles(bundle: OutputBundle): BundleStyleAnalysis {
  const facadeChunks: OutputChunk[] = []
  const ownersByCssAsset = new Map<string, Set<string>>()
  const styleAssets: BundleStyleAnalysis['styleAssets'] = []
  for (const [bundleKey, output] of Object.entries(bundle)) {
    if (isStyleBundleAsset(output, bundleKey)) {
      styleAssets.push({ bundleKey, asset: output })
      continue
    }

    if (output.type !== 'chunk' || !output.facadeModuleId) {
      continue
    }
    facadeChunks.push(output as OutputChunk)
    const importedCss = (output as OutputChunkWithViteMetadata).viteMetadata?.importedCss
    if (!importedCss?.size) {
      continue
    }
    for (const cssAsset of importedCss) {
      const owners = ownersByCssAsset.get(cssAsset) ?? new Set<string>()
      owners.add(resolveStyleOwnerId(output.facadeModuleId))
      ownersByCssAsset.set(cssAsset, owners)
    }
  }
  return {
    facadeChunks,
    ownersByCssAsset,
    styleAssets,
  }
}
