import type { OutputAsset, OutputBundle, OutputChunk } from 'rolldown'
import type { Plugin, ResolvedConfig } from 'vite'
import type {
  Compiler,
  CompilerGenerateRequest,
  CompilerGenerateResult,
  CompilerSnapshot,
  CompilerTarget,
  CreateCompilerOptions,
} from 'weapp-tailwindcss/core'
import type { UserDefinedOptions } from 'weapp-tailwindcss/types'
import type { CompilerContext } from '../context'
import type { HmrProfileDurationKey } from '../utils/hmrProfile'
import type { TailwindGenerationEntry } from './tailwindcss/generation'
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import process from 'node:process'
import { createTailwindController } from '@weapp-vite/tailwindcss'
import path from 'pathe'
// eslint-disable-next-line e18e/ban-dependencies -- Node 推荐范围沿用发布声明与 CLI 的 semver 校验。
import satisfies from 'semver/functions/satisfies.js'
import { formatNodeVersionWarning } from '../../bin/nodeVersionWarning.js'
import { engines } from '../../package.json'
import { isResolvedGraphWrapper, parseSidecarSourceMetadata, parseStyleSidecar } from '../moduleGraph/protocol'
import { resolveBuildScope } from '../runtime/buildScope'
import { safeGetPackageInfoSync } from '../runtime/localPkg'
import { deferWatcherResourceCleanup } from '../runtime/watcherPlugin'
import { changeFileExtension } from '../utils'
import { createHmrProfileCheckpoint } from '../utils/hmrProfile'
import { applyOutputChunkTransform } from '../utils/outputChunk'
import { isPathInside } from '../utils/path'
import { normalizeFsResolvedId } from '../utils/resolvedId'
import { labelSourceMapInput } from '../utils/sourcemap'
import { markWeappCompilerPlugin } from './compilerPlugin'
import { createCompilerContentSourceOwner } from './compilerPlugin/contentSources'
import { CompilerHmrResyncError, compilerSourceId, getCompilerHmrHost } from './compilerPlugin/hmr'
import { processCssWithCache } from './css/shared/preprocessor'
import { createStyleSourceMeta } from './css/styleOwnership'
import { captureTailwindDiskInputs } from './tailwindcss/diskInputs'
import { freezeTailwindSourceRules, takeTailwindSnapshotGeneration } from './tailwindcss/generation'
import { createTailwindHmrAdapter } from './tailwindcss/hmr'
import { takeImportedTailwindGeneration } from './tailwindcss/importedPreparation'
import { TailwindImportedRoots } from './tailwindcss/importedRoots'
import { findManagedStyleImports } from './tailwindcss/imports'
import { resolveTailwindInvalidationIds } from './tailwindcss/invalidation'
import { TailwindScanPlanSession } from './tailwindcss/scanPlan'
import { resolveTailwindContentSourceRules } from './tailwindcss/sourceRules'
import { resolveVueStyleSource } from './tailwindcss/vueStyle'
import {
  createManagedTailwindcssEntryMarker,
  createManagedTailwindcssOutputMarker,
  isManagedTailwindcssEntry,
  normalizeManagedTailwindcssEntryPath,
  registerManagedTailwindcssEntries,
  stripManagedTailwindcssOutputMarkers,
} from './tailwindcssMarker'
import { getCompilerSourceSnapshot } from './utils/sourceSnapshot'
import { parseWeappVueStyleRequest } from './vue/transform/styleRequest'

const MANAGED_PLUGIN_NAME = 'weapp-vite:tailwindcss'
const TAILWIND_IMPORT_RE = /@import\s+(?:url\(\s*)?['"]tailwindcss['"]\s*\)?(?:\s|;|$)/
const TAILWIND_SOURCE_DIRECTIVE_RE = /@(?:config|custom-variant|layer|plugin|reference|source|tailwind|theme|utility|variant)\b/

interface TailwindV4SourcePattern {
  base: string
  pattern: string
  negated: boolean
}
type TailwindV4SourceOptions = Extract<CompilerGenerateRequest, { sourceOptions: unknown }>['sourceOptions'] & {
  sources?: TailwindV4SourcePattern[]
}
type TailwindcssRuntimeConfig = NonNullable<UserDefinedOptions['tailwindcss']>
type TailwindcssConfigWithNestedRuntime = TailwindcssRuntimeConfig & {
  tailwindcss?: TailwindcssRuntimeConfig
}
type ManagedTailwindcssOptions = UserDefinedOptions & Pick<CreateCompilerOptions, 'compiler'>
type TailwindHmrProfile = Partial<Record<HmrProfileDurationKey, number | undefined>>

interface ResolvedManagedTailwindcssOptions {
  basedir: string
  cssEntries: string[]
  generatorTarget: CompilerTarget
  autoDetected: boolean
  options: ManagedTailwindcssOptions
}

function unique(values: string[]) {
  return [...new Set(values)]
}

function resolveCssEntries(
  ctx: CompilerContext,
  options: ManagedTailwindcssOptions,
  basedir: string,
) {
  const tailwindcss = options.tailwindcss as TailwindcssConfigWithNestedRuntime | undefined
  const nestedTailwindcss = tailwindcss?.tailwindcss
  const entries = unique([
    ...(options.cssEntries ?? []),
    ...(options.tailwindcss?.v4?.cssEntries ?? []),
    ...(nestedTailwindcss?.v4?.cssEntries ?? []),
    ...(options.tailwindcssRuntimeOptions?.tailwindcss?.v4?.cssEntries ?? []),
  ]).map(entry => path.isAbsolute(entry) ? path.normalize(entry) : path.resolve(basedir, entry))

  return entries.length > 0
    ? entries
    : [path.resolve(ctx.configService.absoluteSrcRoot, 'app.css')]
}

export function resolveManagedTailwindcssOptions(
  ctx: CompilerContext,
): ResolvedManagedTailwindcssOptions | undefined {
  const input = ctx.configService.weappViteConfig?.tailwindcss
  if (input === undefined) {
    const packageInfo = safeGetPackageInfoSync('tailwindcss', { paths: [ctx.configService.cwd] })
    const version = packageInfo?.version
    if (!version || Number.parseInt(version.split('.')[0] ?? '', 10) !== 4) {
      return undefined
    }
    return {
      basedir: ctx.configService.cwd,
      cssEntries: [],
      generatorTarget: 'weapp',
      autoDetected: true,
      options: {
        appType: 'weapp-vite',
        platform: ctx.configService.platform,
        tailwindcssBasedir: ctx.configService.cwd,
      },
    }
  }
  if (input === false) {
    return undefined
  }
  const userOptions: ManagedTailwindcssOptions = input === true ? {} : input
  if (userOptions.disabled === true || (typeof userOptions.disabled === 'object' && userOptions.disabled.plugin === true)) {
    return undefined
  }
  const cwd = ctx.configService.cwd
  const basedir = userOptions.tailwindcssBasedir
    ? path.resolve(cwd, userOptions.tailwindcssBasedir)
    : cwd
  const cssEntries = resolveCssEntries(ctx, userOptions, basedir)
  const generatorTarget = typeof userOptions.generator === 'object' && userOptions.generator.target
    ? userOptions.generator.target
    : 'weapp'

  return {
    basedir,
    cssEntries,
    generatorTarget,
    autoDetected: false,
    options: {
      ...userOptions,
      appType: 'weapp-vite',
      cssEntries,
      platform: userOptions.platform ?? ctx.configService.platform,
      tailwindcssBasedir: basedir,
    },
  }
}

function outputAssetSource(asset: OutputAsset) {
  return typeof asset.source === 'string'
    ? asset.source
    : Buffer.from(asset.source).toString('utf8')
}

function parseManagedEntryIndex(id: string, entries: Map<string, number>, paths?: Map<string, string>) {
  if (entries.size === 0) {
    return
  }
  const sourceId = normalizeFsResolvedId(id.split('?')[0], { stripLeadingNullByte: true })
  return entries.get(normalizeManagedTailwindcssEntryPath(sourceId, paths))
}

function createTailwindV4SourceOptions(
  resolved: ResolvedManagedTailwindcssOptions,
  entry: string,
): TailwindV4SourceOptions {
  const configuredTailwindcss = resolved.options.tailwindcss as TailwindcssConfigWithNestedRuntime | undefined
  const tailwindcss = configuredTailwindcss?.tailwindcss ?? configuredTailwindcss
  const v4 = tailwindcss?.v4
  const runtimeV4 = resolved.options.tailwindcssRuntimeOptions?.tailwindcss?.v4
  return {
    projectRoot: resolved.basedir,
    cwd: tailwindcss?.cwd,
    base: v4?.base,
    cssSources: v4?.cssSources,
    cssEntries: [entry],
    sources: v4?.sources ?? runtimeV4?.sources,
    packageName: tailwindcss?.packageName ?? 'tailwindcss',
  }
}

function createCompilerRootId(index: number, entry: string) {
  return `weapp-vite:tailwindcss:${index}:${normalizeManagedTailwindcssEntryPath(entry)}`
}

function checkRuntimeRequirements(resolved: ResolvedManagedTailwindcssOptions, warn: (message: string) => void) {
  // Bun 的 Node 版本仅用于兼容标识；真实 Node 只提示升级，不阻断构建。
  const bunVersion = process.versions.bun
  const isBun = typeof bunVersion === 'string' && bunVersion.length > 0
  if (!isBun && !satisfies(process.versions.node, engines.node)) {
    warn(formatNodeVersionWarning('weapp.tailwindcss', process.versions.node, engines.node))
  }
  for (const entry of resolved.cssEntries) {
    if (!fs.existsSync(entry)) {
      throw new Error(`weapp.tailwindcss CSS entry does not exist: ${entry}`)
    }
  }
}

function hasTailwindImport(code: string) {
  return TAILWIND_IMPORT_RE.test(code)
}

const SCRIPT_CACHE_LIMIT = 16
const SCRIPT_CACHE_MAX_LENGTH = 128 * 1024

/** 仅默认脚本策略可复用。自定义回调和编译器可能读取闭包、模块图或外部状态。 */
function hasDefaultScriptOptions(options: ManagedTailwindcssOptions) {
  return Object.keys(options).every(key =>
    key === 'appType' || key === 'platform' || key === 'tailwindcssBasedir' || key === 'cssEntries'
    || (key === 'rem2rpx' && typeof options.rem2rpx === 'boolean'),
  )
}

export function createTailwindcssPlugin(ctx: CompilerContext): Plugin[] {
  registerManagedTailwindcssEntries(ctx, [])
  const managedOptions = resolveManagedTailwindcssOptions(ctx)
  if (!managedOptions) {
    return []
  }
  const resolved: ResolvedManagedTailwindcssOptions = managedOptions
  const contentSources = createCompilerContentSourceOwner(ctx.configService)
  let scriptCache: { classes: string[], unchanged: Map<string, string> } | undefined

  /** 只记录当前编译器未改写的源码。类名有变即整体换代，旧的异步任务只能写入旧表。 */
  function unchangedScripts(snapshot: CompilerSnapshot) {
    if (!hasDefaultScriptOptions(resolved.options) || process.env.WEAPP_TW_NATIVE !== undefined
      || process.env.WEAPP_TW_DISABLE_JS_PRECHECK !== undefined || snapshot.classSet.size > 4096) {
      return
    }
    const classes = [...snapshot.classSet]
    const previous = scriptCache
    if (previous && previous.classes.length === classes.length && classes.every((name, index) => previous.classes[index] === name)) {
      return previous.unchanged
    }
    scriptCache = { classes, unchanged: new Map() }
    return scriptCache.unchanged
  }

  const scanPlans = new TailwindScanPlanSession(compilerSourceId)

  registerManagedTailwindcssEntries(ctx, resolved.cssEntries)
  const entryIndex = new Map(resolved.cssEntries.map((entry, index) => [normalizeManagedTailwindcssEntryPath(entry), index]))
  let entryPaths: Map<string, string> | undefined
  const requestSources = new Map<string, string>()
  const sourceSlots = new Map<string, number>()
  const claimedSlots = new Set<number>()
  const contextualSlots = new Set<number>()
  const dirtySlots = new Set<number>()
  const transformedSources = new Map<number, string>()
  const importedSources = new Map<string, { rootId: string, snapshot: CompilerSnapshot, entries: number[] }>()
  const importedRoots = new TailwindImportedRoots()
  const previousEntrySources = new Map<string, string>()
  const resolvedEntryIndexes = new Set<number>()
  const loadedEntryIndexes = new Set<number>()
  const compilerRootIds = new Map<number, string>()
  const compilerSourceOptions = new Map<number, TailwindV4SourceOptions>()
  const compilerSnapshots = new Map<number, CompilerSnapshot>()
  let generatedEntriesPromise: Promise<TailwindGenerationEntry[]> | undefined
  let nodeRuntimeWarningReported = false
  let coreModulePromise: Promise<typeof import('weapp-tailwindcss/core')> | undefined
  let compilerPromise: Promise<Compiler> | undefined
  let resolvedConfig: ResolvedConfig | undefined
  let loaded = false
  let persistentWatch = false
  let statefulCompiler = false
  let compilerDisposal: Promise<void> | undefined
  let hmr: ReturnType<typeof createTailwindHmrAdapter>

  function getSourceSlot(id: string, entry: number) {
    const style = parseWeappVueStyleRequest(id)
    const key = style ? `${style.filename}?style=${style.index}` : resolved.cssEntries[entry]!
    const existing = sourceSlots.get(key)
    if (existing !== undefined) {
      return existing
    }
    const index = claimedSlots.has(entry) ? resolved.cssEntries.push(resolved.cssEntries[entry]!) - 1 : entry
    sourceSlots.set(key, index)
    claimedSlots.add(index)
    if (style) {
      contextualSlots.add(index)
    }
    return index
  }

  function resolveAutoEntryIndex(id: string, code: string) {
    if (!resolved.autoDetected || !hasTailwindImport(code)) {
      return undefined
    }
    const sourceId = normalizeFsResolvedId(id.split('?')[0], { stripLeadingNullByte: true })
    if (!sourceId || !/\.(?:css|pcss|postcss|sss|scss|sass|less|styl|stylus)$/.test(sourceId)) {
      return undefined
    }
    const normalizedEntry = normalizeManagedTailwindcssEntryPath(sourceId)
    const existingIndex = entryIndex.get(normalizedEntry)
    if (existingIndex !== undefined) {
      return existingIndex
    }
    const index = resolved.cssEntries.length
    resolved.cssEntries.push(sourceId)
    entryIndex.set(normalizedEntry, index)
    registerManagedTailwindcssEntries(ctx, resolved.cssEntries)
    return index
  }

  function getCoreModule() {
    coreModulePromise ??= import('weapp-tailwindcss/core')
    return coreModulePromise
  }

  const controller = createTailwindController({ compiler: resolved.options, loadCore: getCoreModule })

  async function getCompiler() {
    compilerPromise ??= controller.getCompiler()
    const compiler = await compilerPromise
    if (!loaded) {
      loaded = true
      resolved.options.onLoad?.()
    }
    return compiler
  }

  async function stripResidualTailwindSourceDirectives(css: string) {
    if (!TAILWIND_SOURCE_DIRECTIVE_RE.test(css)) {
      return css
    }
    const { postcss, removeTailwindSourceDirectivesRoot } = await getCoreModule()
    const root = postcss.parse(css)
    removeTailwindSourceDirectivesRoot(root)
    return root.toString()
  }

  function createEntryRequest(index: number, entry: string): CompilerGenerateRequest {
    if (dirtySlots.has(index)) {
      throw new Error(`Tailwind CSS entry must be transformed after invalidation: ${entry}`)
    }
    const configuredSource = createTailwindV4SourceOptions(resolved, entry)
    const transformedSource = transformedSources.get(index)
    const sourceOptions = transformedSource === undefined
      ? compilerSourceOptions.get(index) ?? configuredSource
      : {
          ...configuredSource,
          cssEntries: [],
          cssSources: [
            ...(configuredSource.cssSources ?? []),
            { css: transformedSource, file: entry, base: path.dirname(entry), dependencies: [entry] },
          ],
        }
    compilerSourceOptions.set(index, sourceOptions)
    const id = compilerRootIds.get(index) ?? createCompilerRootId(index, entry)
    compilerRootIds.set(index, id)
    return {
      id,
      sourceOptions,
      target: resolved.generatorTarget,
      scanSources: true,
      // 编译会话拥有增量状态；额外候选缓存会在 generate 返回后异步重读模块。
      incrementalCache: false,
      bareArbitraryValues: resolved.options.arbitraryValues?.bareArbitraryValues,
      styleOptions: typeof resolved.options.generator === 'object'
        ? resolved.options.generator.styleOptions
        : undefined,
    }
  }

  async function generateRootCss(compiler: Compiler, index: number | string, request: CompilerGenerateRequest, generation?: symbol, profile?: TailwindHmrProfile): Promise<CompilerGenerateResult | TailwindGenerationEntry> {
    const frozen = await takeImportedTailwindGeneration(getCompilerSourceSnapshot(ctx.configService), index, request, resolved.options)
    if (frozen) {
      if (statefulCompiler) {
        throw new Error('Tailwind imported snapshot cannot replace an active root generation')
      }
      return frozen
    }
    // 来源解析和磁盘生成是 tailwindGenerateMs 内的累计子项，多 root 可重叠，不能再次相加。
    const checkpoint = createHmrProfileCheckpoint(profile)
    const { resolveTailwindV4Source } = await import('weapp-tailwindcss/generator')
    // 同一次已解析 CSS 同时供生成和范围登记使用，不能在编译后重读磁盘推测来源。
    const { sourceOptions, ...requestFields } = request
    const source = request.source ?? await resolveTailwindV4Source(sourceOptions)
    const input: CompilerGenerateRequest = { ...requestFields, source }
    checkpoint('tailwindSourceResolveMs')
    const confirmInputs = captureTailwindDiskInputs(ctx)
    const generated = await scanPlans.generate(input, effective => generation
      ? hmr.generateDiskRoot(compiler, effective, index, generation)
      : hmr.generateDisk(compiler, effective))
    await confirmInputs(generated)
    checkpoint('tailwindDiskGenerateMs')
    const rules = resolveTailwindContentSourceRules(generated, ctx.configService.outDir)
    return { ...generated, sourceRules: freezeTailwindSourceRules(rules) }
  }

  async function rememberContentSources(id: string, generated: TailwindGenerationEntry, generation: symbol | undefined, assertCurrent?: () => void) {
    if (!ctx.configService.isDev) {
      return
    }
    if (!generated.sourceRules) {
      throw new Error('Tailwind generation has no captured content source scope')
    }
    const { createTailwindV4SourceEntryMatcher } = await import('@weapp-tailwindcss/engine')
    assertCurrent?.()
    if (!contentSources.isCurrent(id, generation)) {
      throw new CompilerHmrResyncError([], 'Tailwind 内容来源已撤销，需要完整重同步。')
    }
    contentSources.replace(id, createTailwindV4SourceEntryMatcher(generated.sourceRules.map(rule => ({ ...rule }))), generation)
  }

  async function generateEntryCss(compiler: Compiler, index: number, request: CompilerGenerateRequest, profile?: TailwindHmrProfile) {
    const sourceGeneration = contentSources.begin(request.id)
    const generation = statefulCompiler ? hmr.beginRootGeneration(index) : undefined
    const generated = await generateRootCss(compiler, index, request, generation, profile)
    if (statefulCompiler && 'root' in generated) {
      await hmr.rememberRoot(index, request, generated, generation)
    }
    await rememberContentSources(request.id, generated, sourceGeneration)
    compilerSnapshots.set(index, generated.snapshot)
    return generated
  }

  function disposeCompiler() {
    if (!compilerDisposal) {
      entryPaths = undefined
      scriptCache = undefined
      scanPlans.close()
      contentSources.dispose()
      hmr.dispose()
      importedRoots.clear()
      importedSources.clear()
      compilerDisposal = controller.dispose()
    }
    return compilerDisposal
  }

  async function closeSnapshotCompiler() {
    if (!persistentWatch && !deferWatcherResourceCleanup(ctx.watcherService, disposeCompiler)) {
      await disposeCompiler()
    }
  }

  async function invalidateCompilerForFile(id: string, event: 'create' | 'update' | 'delete') {
    const normalizedId = normalizeFsResolvedId(id.split('?')[0], { stripLeadingNullByte: true })
    scanPlans.invalidate(normalizedId)
    // 失效已有状态不应创建编译器；尚未生成的样式仍维护下面的脏标记。
    const compiler = compilerPromise ? await compilerPromise : undefined
    const indexes = resolved.cssEntries.flatMap((entry, index) =>
      normalizeManagedTailwindcssEntryPath(entry) === normalizeManagedTailwindcssEntryPath(normalizedId) ? [index] : [],
    )
    generatedEntriesPromise = undefined
    for (const index of indexes) {
      compilerSourceOptions.delete(index)
      if (event === 'delete') {
        hmr.removeRoot(index)
        const rootId = compilerRootIds.get(index)
        if (rootId) {
          scanPlans.remove(rootId)
          contentSources.remove(rootId)
          await compiler?.remove(rootId)
        }
        transformedSources.delete(index)
        dirtySlots.delete(index)
      }
      else if (transformedSources.has(index)) {
        dirtySlots.add(index)
      }
    }
    if (event === 'delete') {
      for (const key of importedRoots.keysForFile(compilerSourceId(normalizedId))) {
        scanPlans.remove(`${MANAGED_PLUGIN_NAME}:import:${key}`)
        hmr.removeRoot(key)
        contentSources.remove(`${MANAGED_PLUGIN_NAME}:import:${key}`)
        if (compiler && await importedRoots.remove(compiler, key)) {
          importedSources.delete(key)
        }
      }
    }
    if (event === 'delete' && indexes.length > 0) {
      return
    }
    if (compiler && !(statefulCompiler && importedRoots.isReady(key => hmr.hasRoot(key)) && hmr.deferContentInvalidation(normalizedId))) {
      compiler.invalidate(resolveTailwindInvalidationIds(normalizedId, [
        ...compilerSnapshots.values(),
        ...Array.from(importedSources.values(), source => source.snapshot),
      ], compilerSourceId))
    }
  }

  function prepareBundleStyles(bundle: OutputBundle) {
    for (const output of Object.values(bundle)) {
      if (output.type !== 'asset') {
        continue
      }
      const originalSource = outputAssetSource(output)
      let source = originalSource
      for (let index = 0; index < resolved.cssEntries.length; index++) {
        source = source.replaceAll(
          createManagedTailwindcssEntryMarker(index),
          createManagedTailwindcssOutputMarker(index),
        )
      }
      if (source !== originalSource) {
        output.source = source
      }
    }
  }

  function generationEligible() {
    return !resolved.autoDetected && resolved.options.generator !== false && resolved.options.compiler === undefined
      && !importedRoots.size && !contextualSlots.size && !ctx.configService.currentSubPackageRoot
      && !ctx.scanService?.independentSubPackageMap?.size && !ctx.scanService?.workersDir
      && (ctx.currentBuildTarget ?? 'app') === 'app'
  }

  async function transformBundle(this: any, bundle: OutputBundle, pinned?: { entries: CompilerGenerateResult[], snapshot: CompilerSnapshot }) {
    if (resolved.autoDetected && resolved.cssEntries.length === 0) {
      return
    }
    // pinned preparation 属于外层 stateful 批次，不能写入当前 classic output 的事件记录。
    const profile = !pinned && ctx.configService.isDev ? ctx.runtimeState?.build?.hmr?.profile : undefined
    const checkpoint = createHmrProfileCheckpoint(profile)
    const compiler = await getCompiler()
    if (!pinned) {
      hmr.rememberBundle(bundle)
    }
    const requests = pinned || resolved.options.generator === false ? [] : resolved.cssEntries.map((entry, index) => createEntryRequest(index, entry))
    const reused = pinned ? undefined : await takeTailwindSnapshotGeneration(ctx, requests, resolved.options, generationEligible())
    for (const file of reused?.files ?? []) {
      this.addWatchFile(file)
    }
    checkpoint('tailwindPrepareMs')
    const generatedEntries: readonly TailwindGenerationEntry[] = pinned?.entries ?? reused?.entries ?? (resolved.options.generator === false
      ? []
      : await (generatedEntriesPromise ??= Promise.all(requests.map((request, index) =>
          generateEntryCss(compiler, index, request, profile)))))
    if (reused) {
      await Promise.all(reused.entries.map((generated, index) => {
        const id = requests[index]!.id
        const generation = contentSources.begin(id)
        return rememberContentSources(id, generated, generation)
      }))
    }
    const snapshots = generatedEntries.length > 0
      ? generatedEntries.map((generated, index) => compilerSnapshots.get(index) ?? generated.snapshot)
      : [compiler.createSnapshot({
          id: `${MANAGED_PLUGIN_NAME}:disabled`,
          classSet: [],
          target: resolved.generatorTarget,
        })]
    for (const file of hmr.watchFiles) {
      this.addWatchFile(file)
    }
    const snapshot = pinned?.snapshot ?? compiler.mergeSnapshots([...snapshots, ...Array.from(importedSources.values(), source => source.snapshot)])
    const seenEntries = new Set(Array.from(importedSources.values()).flatMap(source => source.entries))
    const styleExtension = ctx.configService.outputExtensions.wxss
    const templateExtension = ctx.configService.outputExtensions.wxml
    const scriptSourceMap = Boolean(resolvedConfig?.build.sourcemap)
    checkpoint('tailwindGenerateMs')

    // 输出重映射只在本次生成内稳定。下一轮需重新核对根目录、链接和入口归属。
    const plannedEntries = Array.from({ length: generatedEntries.length }, (_, index) => {
      const expected = !contextualSlots.has(index) && typeof ctx.configService.relativeOutputPath === 'function'
        ? ctx.configService.relativeOutputPath(changeFileExtension(resolved.cssEntries[index]!, styleExtension))
        : undefined
      return {
        index,
        marker: createManagedTailwindcssEntryMarker(index),
        outputMarker: createManagedTailwindcssOutputMarker(index),
        canonical: expected === undefined ? undefined : normalizeManagedTailwindcssEntryPath(expected),
      }
    })

    for (const output of Object.values(bundle)) {
      if (output.type !== 'asset') {
        continue
      }
      let source = outputAssetSource(output)
      let hasManagedEntry = false
      let isMainChunk = output.fileName === `app.${styleExtension}`
      let physicalOutput: string | undefined
      for (const { index, marker, outputMarker, canonical } of plannedEntries) {
        const hasEntryMarker = source.includes(marker)
        const hasOutputMarker = source.includes(outputMarker)
        if (!hasEntryMarker && !hasOutputMarker) {
          if (canonical === undefined) {
            continue
          }
          // realpath 成功必为绝对路径。未落盘的相对输出只可能与同名逻辑路径匹配。
          const actual = path.isAbsolute(canonical)
            ? (physicalOutput ??= normalizeManagedTailwindcssEntryPath(output.fileName))
            : normalizeFsResolvedId(output.fileName)
          if (actual !== canonical) {
            continue
          }
        }
        const generated = generatedEntries[index]
        if (!generated) {
          source = source.replaceAll(marker, '').replaceAll(outputMarker, '')
          continue
        }
        // rawCss 保留作者选择器；完整 owner CSS 统一经下方 transformCss 完成小程序降级。
        const generatedCss = await processCssWithCache(generated.rawCss, ctx.configService)
        hasManagedEntry = true
        isMainChunk ||= normalizeManagedTailwindcssEntryPath(resolved.cssEntries[index]!)
          === normalizeManagedTailwindcssEntryPath(path.resolve(ctx.configService.absoluteSrcRoot, 'app.css'))
        seenEntries.add(index)
        // 入口标记随 owner 的 emitFile 合并或改名，生成 CSS 只在最后输出阶段注入。
        if (hasEntryMarker || hasOutputMarker) {
          const pendingMarker = hasEntryMarker ? marker : outputMarker
          const markerIndex = source.indexOf(pendingMarker)
          source = source.slice(0, markerIndex)
            + generatedCss
            + source.slice(markerIndex + pendingMarker.length)
          source = source.replaceAll(marker, '').replaceAll(outputMarker, '')
        }
        else {
          source = `${generatedCss}\n${source}`
        }
        for (const dependency of generated.dependencies) {
          this.addWatchFile(dependency)
        }
      }
      if (!hasManagedEntry && !output.fileName.endsWith(`.${styleExtension}`)) {
        continue
      }
      const transformed = await compiler.transformCss(source, snapshot, {
        isMainChunk,
        ...(hasManagedEntry && typeof resolved.options.generator === 'object'
          ? resolved.options.generator.styleOptions
          : undefined),
      })
      output.source = stripManagedTailwindcssOutputMarkers(
        await stripResidualTailwindSourceDirectives(transformed.css),
      )
    }
    checkpoint('tailwindCssMs')

    if (!ctx.configService.isDev && resolved.options.generator !== false) {
      const fullProductionGraph = !resolved.autoDetected
        && !ctx.configService.currentSubPackageRoot
        && !resolveBuildScope(ctx.configService.weappViteConfig?.buildScope)?.enabled
      const independentRoots = Array.from(ctx.scanService?.independentSubPackageMap?.keys() ?? [], root =>
        path.resolve(ctx.configService.absoluteSrcRoot, root))
      const stages = resolved.cssEntries.flatMap((entry, index) => {
        // 完整主图必须消费显式入口；独立分包和筛选子图只检查本轮实际访问的入口。
        const requiredByFullGraph = fullProductionGraph && !independentRoots.some(root => isPathInside(root, entry))
        const required = requiredByFullGraph || resolvedEntryIndexes.has(index) || loadedEntryIndexes.has(index)
        return required && !seenEntries.has(index)
          ? [`${entry} (resolved: ${resolvedEntryIndexes.has(index)}, loaded: ${loadedEntryIndexes.has(index)})`]
          : []
      })
      if (stages.length > 0) {
        throw new Error(`weapp.tailwindcss CSS entries must be imported by the build graph: ${stages.join(', ')}`)
      }
    }

    const unchanged = !pinned && !scriptSourceMap && ctx.configService.isDev && !statefulCompiler
      ? unchangedScripts(snapshot)
      : undefined
    for (const output of Object.values(bundle)) {
      if (output.type === 'asset' && output.fileName.endsWith(`.${templateExtension}`)) {
        output.source = await compiler.transformTemplate(outputAssetSource(output), snapshot, {
          filename: output.fileName,
        })
        checkpoint('tailwindTemplateMs')
        continue
      }
      if (output.type !== 'chunk' || !output.fileName.endsWith('.js')) {
        continue
      }
      const code = output.code
      if (unchanged?.get(output.fileName) === code) {
        checkpoint('tailwindJavaScriptMs')
        continue
      }
      const transformed = await compiler.transformJavaScript(code, snapshot, {
        filename: output.fileName,
        generateMap: scriptSourceMap,
      })
      if (transformed.error) {
        throw transformed.error
      }
      if (unchanged && transformed.code === code && code.length <= SCRIPT_CACHE_MAX_LENGTH) {
        if (unchanged.size >= SCRIPT_CACHE_LIMIT && !unchanged.has(output.fileName)) {
          unchanged.delete(unchanged.keys().next().value!)
        }
        unchanged.set(output.fileName, code)
      }
      applyOutputChunkTransform(output as OutputChunk, transformed.code, labelSourceMapInput(transformed.map, output.fileName, code))
      checkpoint('tailwindJavaScriptMs')
    }
    reused?.validate()
    const dependenciesBySource = new Map<string, Set<string>>()
    for (const [index, generated] of generatedEntries.entries()) {
      if (!generated) {
        continue
      }
      const source = resolved.cssEntries[index]!
      const dependencies = dependenciesBySource.get(source) ?? new Set<string>()
      for (const file of generated.dependencies) {
        dependencies.add(file)
      }
      dependenciesBySource.set(source, dependencies)
    }
    for (const [source, dependencies] of dependenciesBySource) {
      ctx.moduleGraphService?.replaceTransformDependencies?.(source, dependencies)
    }
    checkpoint('tailwindFinalizeMs')
  }

  function importedSourceKey(id: string) {
    const style = parseWeappVueStyleRequest(id)
    return style ? `${compilerSourceId(style.filename)}?style=${style.index}` : compilerSourceId(id.split('?')[0]!)
  }

  async function transformImportedSource(this: any, code: string, id: string) {
    const style = parseWeappVueStyleRequest(id)
    const filename = requestSources.get(id) ?? style?.filename ?? normalizeFsResolvedId(id.split('?')[0]!, { stripLeadingNullByte: true })
    // 此 pre hook 只接管 CSS；原始预处理器语法必须留给 Vite，SFC 样式已在 load 阶段编译。
    if (!style && !/\.(?:css|pcss|postcss)$/.test(filename)) {
      return null
    }
    const query = new URLSearchParams(id.split('?')[1] ?? '')
    if (query.has('raw') || query.has('url')) {
      return null
    }
    const imports = await findManagedStyleImports(code, filename, {
      resolve: this.resolve.bind(this),
      isManaged: file => isManagedTailwindcssEntry(ctx, file),
    })
    if (!imports.managed && importedRoots.size === 0) {
      return null
    }
    const key = importedSourceKey(id)
    if (!imports.managed) {
      if (importedRoots.has(key)) {
        scanPlans.remove(`${MANAGED_PLUGIN_NAME}:import:${key}`)
        hmr.removeRoot(key)
        contentSources.remove(`${MANAGED_PLUGIN_NAME}:import:${key}`)
        if (await importedRoots.remove(await getCompiler(), key)) {
          importedSources.delete(key)
        }
      }
      return null
    }
    const compiler = await getCompiler()
    const rootId = `${MANAGED_PLUGIN_NAME}:import:${key}`
    const configuredSource = createTailwindV4SourceOptions(resolved, filename)
    const owner = importedRoots.begin(key, rootId, [filename, key.split('?')[0]!].map(compilerSourceId))
    const sourceGeneration = contentSources.begin(rootId)
    importedSources.delete(key)
    const generation = statefulCompiler ? hmr.beginRootGeneration(key) : undefined
    const request: CompilerGenerateRequest = {
      id: rootId,
      target: resolved.generatorTarget,
      scanSources: true,
      incrementalCache: false,
      sourceOptions: {
        ...configuredSource,
        cssEntries: [],
        cssSources: [...(configuredSource.cssSources ?? []), { css: code, file: filename, base: path.dirname(filename), dependencies: [...imports.dependencies] }],
      },
      bareArbitraryValues: resolved.options.arbitraryValues?.bareArbitraryValues,
      styleOptions: typeof resolved.options.generator === 'object' ? resolved.options.generator.styleOptions : undefined,
    }
    const generated = await generateRootCss(compiler, key, request, generation)
    importedRoots.assertCurrent(key, owner)
    const dependencies = new Set([...imports.dependencies, ...generated.dependencies])
    for (const dependency of dependencies) {
      this.addWatchFile(dependency)
    }
    const transformed = await compiler.transformCss(generated.rawCss, generated.snapshot, {
      isMainChunk: filename === path.resolve(ctx.configService.absoluteSrcRoot, 'app.vue'),
    })
    const css = await stripResidualTailwindSourceDirectives(transformed.css)
    importedRoots.assertCurrent(key, owner)
    if (statefulCompiler && 'root' in generated) {
      await hmr.rememberRoot(key, request, generated, generation)
      importedRoots.assertCurrent(key, owner)
    }
    await rememberContentSources(rootId, generated, sourceGeneration, () => importedRoots.assertCurrent(key, owner))
    importedSources.set(key, {
      rootId,
      snapshot: generated.snapshot,
      entries: [...imports.dependencies].flatMap((file) => {
        const index = parseManagedEntryIndex(file, entryIndex)
        return index === undefined ? [] : [index]
      }),
    })
    // 导入链由同一个编译器保留源文件基准目录，生成结果再进入 Vite 的 CSS 压缩阶段。
    return {
      code: css,
      map: null,
      meta: createStyleSourceMeta(dependencies),
    }
  }

  hmr = createTailwindHmrAdapter(ctx, {
    compiler: getCompiler,
    render: (bundle, entries, snapshot) => transformBundle.call({ addWatchFile() {} }, bundle, { entries, snapshot }),
    generationOptions: () => generationEligible() ? resolved.options : undefined,
    importedOptions: () => resolved.options,
  })

  const managerPlugin: Plugin = {
    name: MANAGED_PLUGIN_NAME,
    enforce: 'pre',
    configureServer(server) {
      if (statefulCompiler) {
        hmr.configureServer(server)
      }
    },
    generateBundle: {
      order: 'pre',
      handler(_options, bundle) {
        generatedEntriesPromise = undefined
        prepareBundleStyles(bundle as unknown as OutputBundle)
      },
    },
    async buildStart() {
      entryPaths = undefined
      generatedEntriesPromise = undefined
      checkRuntimeRequirements(resolved, (message) => {
        if (!nodeRuntimeWarningReported) {
          nodeRuntimeWarningReported = true
          // Rollup always supplies `warn`; optional invocation keeps direct hook
          // fixtures and lightweight plugin consumers from failing on diagnostics.
          this.warn?.(message)
        }
      })
      if (ctx.configService.isDev) {
        const pendingChanges = ctx.moduleGraphService?.getPendingChanges?.() ?? []
        if (pendingChanges.length > 0) {
          await Promise.all(pendingChanges.map(change => invalidateCompilerForFile(change.file, change.event as 'create' | 'update' | 'delete')))
        }
      }
      resolvedEntryIndexes.clear()
      loadedEntryIndexes.clear()
      for (const entry of resolved.cssEntries) {
        this.addWatchFile(entry)
      }
      // 仅同一轮打包的 load、transform 共享成功查询。serve 的 buildStart 可能覆盖整个会话。
      if (resolvedConfig?.command === 'build') {
        entryPaths = new Map()
      }
    },
    configResolved(config) {
      resolvedConfig = config
      // 开发语义的一次性快照没有 closeWatcher，资源寿命应由实际构建控制器决定。
      persistentWatch = config.command === 'serve' || Boolean(config.build?.watch)
      statefulCompiler = config.command === 'serve' && ctx.configService.platform === 'weapp' && Boolean(config.experimental?.bundledDev)
      if (statefulCompiler) {
        getCompilerHmrHost(ctx).register(MANAGED_PLUGIN_NAME, (request) => {
          importedRoots.assertReady(key => hmr.hasRoot(key), request.changedFiles)
          return hmr.prepare(request)
        })
      }
    },
    async buildEnd(error) {
      entryPaths = undefined
      if (error) {
        await closeSnapshotCompiler()
      }
    },
    resolveId(source) {
      if (resolved.options.generator === false) {
        return null
      }
      const sidecar = parseStyleSidecar(source)
      if (sidecar === null) {
        return null
      }
      if (!sidecar) {
        const styleRequest = parseWeappVueStyleRequest(source)
        if (!styleRequest) {
          return null
        }
        return resolveVueStyleSource(styleRequest, this.resolve.bind(this)).then((sourceId) => {
          if (!sourceId) {
            return null
          }
          requestSources.set(source, sourceId)
          const queryIndex = source.indexOf('?')
          requestSources.set(`${styleRequest.filename}${source.slice(queryIndex)}`, sourceId)
          let index = parseManagedEntryIndex(sourceId, entryIndex)
          if (index === undefined && resolved.autoDetected) {
            try {
              index = resolveAutoEntryIndex(sourceId, fs.readFileSync(sourceId, 'utf8'))
            }
            catch {
              return null
            }
          }
          if (index === undefined) {
            return null
          }
          resolvedEntryIndexes.add(index)
          return source
        })
      }
      let index = entryIndex.size > 0
        ? entryIndex.get(normalizeManagedTailwindcssEntryPath(sidecar.sourceId))
        : undefined
      if (index === undefined && resolved.autoDetected) {
        try {
          index = resolveAutoEntryIndex(sidecar.sourceId, fs.readFileSync(sidecar.sourceId, 'utf8'))
        }
        catch {
          // 入口不存在或正在被删除时交给后续模块解析处理。
        }
      }
      if (index === undefined) {
        return null
      }
      resolvedEntryIndexes.add(index)
      requestSources.set(source, sidecar.sourceId)
      return source
    },
    load(id) {
      if (resolved.options.generator === false || entryIndex.size === 0 || isResolvedGraphWrapper(id) || parseWeappVueStyleRequest(id)) {
        return null
      }
      const sidecar = parseStyleSidecar(id)
      // 非样式侧车仍可按原始路径匹配显式入口，纯依赖样式不参与发射。
      if (sidecar === null && parseSidecarSourceMetadata(id)?.dependencyOnly) {
        return null
      }
      if (sidecar && isManagedTailwindcssEntry(ctx, sidecar.sourceId)) {
        return {
          code: 'export default ""',
          map: null,
          meta: createStyleSourceMeta([sidecar.sourceId]),
        }
      }
      const normalizedId = normalizeManagedTailwindcssEntryPath(requestSources.get(id) ?? id.split('?')[0]!, entryPaths)
      const index = entryIndex.get(normalizedId)
      if (index === undefined) {
        return null
      }
      loadedEntryIndexes.add(index)
      const code = fs.readFileSync(normalizedId, 'utf8')
      const previous = previousEntrySources.get(normalizedId)
      if (previous !== undefined && previous !== code) {
        resolved.options.onUpdate?.(normalizedId, previous, code)
      }
      previousEntrySources.set(normalizedId, code)
      // load 只提供原文，用户 pre 插件必须先看到真实 CSS；占位发生在后续 transform。
      return code
    },
    transform(code, id) {
      if (resolved.options.generator === false || isResolvedGraphWrapper(id) || parseSidecarSourceMetadata(id)?.dependencyOnly) {
        return null
      }
      const sourceId = requestSources.get(id) ?? id
      const entry = parseManagedEntryIndex(sourceId, entryIndex, entryPaths) ?? resolveAutoEntryIndex(sourceId, code)
      if (entry === undefined) {
        return code.includes('@import') || (importedRoots.size > 0 && importedRoots.has(importedSourceKey(id)))
          ? transformImportedSource.call(this, code, id)
          : null
      }
      const index = getSourceSlot(id, entry)
      dirtySlots.delete(index)
      loadedEntryIndexes.add(index)
      if (transformedSources.get(index) !== code) {
        transformedSources.set(index, code)
        compilerSourceOptions.delete(index)
        generatedEntriesPromise = undefined
      }
      const previousSources: unknown = this.getModuleInfo?.(id)?.meta.weappViteStyleSources
      const style = parseWeappVueStyleRequest(id)
      const dependencies = [
        resolved.cssEntries[index]!,
        ...(Array.isArray(previousSources) ? previousSources.filter((source): source is string => typeof source === 'string') : []),
      ]
      hmr.rememberDependencies(index, [...dependencies, ...style ? [style.filename] : []])
      scanPlans.rememberDependencies(compilerRootIds.get(index) ?? createCompilerRootId(index, resolved.cssEntries[index]!), [...dependencies, ...style ? [style.filename] : []])
      return {
        code: createManagedTailwindcssEntryMarker(index),
        map: null,
        meta: createStyleSourceMeta(dependencies),
      }
    },
    shouldTransformCachedModule({ id }) {
      if (isResolvedGraphWrapper(id)) {
        return
      }
      if (importedRoots.size > 0 && importedRoots.has(importedSourceKey(id))) {
        return true
      }
      const sourceId = requestSources.get(id) ?? id
      const index = parseManagedEntryIndex(sourceId, entryIndex)
      if (index !== undefined && dirtySlots.has(getSourceSlot(id, index))) {
        return true
      }
    },
    async watchChange(id, change) {
      entryPaths?.clear()
      if (statefulCompiler) {
        await hmr.captureFile(id, change.event === 'delete')
      }
      await invalidateCompilerForFile(id, change.event)
    },
    async handleHotUpdate({ file }) {
      await invalidateCompilerForFile(file, 'update')
    },
    async closeWatcher() {
      await disposeCompiler()
    },
  }

  const outputPlugin: Plugin = {
    name: `${MANAGED_PLUGIN_NAME}:output`,
    enforce: 'post',
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        resolved.options.onStart?.()
        try {
          await transformBundle.call(this, bundle as unknown as OutputBundle)
        }
        finally {
          resolved.options.onEnd?.()
        }
      },
    },
    async closeBundle() {
      await closeSnapshotCompiler()
    },
  }

  return [
    markWeappCompilerPlugin(managerPlugin, 'source', MANAGED_PLUGIN_NAME),
    markWeappCompilerPlugin(outputPlugin, 'output', `${MANAGED_PLUGIN_NAME}:output`),
  ]
}
