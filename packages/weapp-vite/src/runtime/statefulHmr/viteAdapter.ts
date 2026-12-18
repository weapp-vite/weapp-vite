/* eslint-disable ts/no-use-before-define */

import type { dev, DevEngine, DevOptions } from 'rolldown/experimental'
import type { ResolvedConfig, ViteDevServer } from 'vite'
import type { GlassEaselNativeScriptUpdate } from '../../analyze/glassEasel/types'
import type { StatefulHmrOutputPublicationHooks, StatefulHmrOutputSource } from './outputPublication'
import type { StatefulHmrOutputFile } from './outputWriter'
import {
  WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY,
  WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE,
  WEAPP_VITE_STATEFUL_HMR_PRELOAD_FILE,
  WEAPP_VITE_STATEFUL_HMR_UPDATE_FILE,
} from '@weapp-core/constants'
import path from 'pathe'
import { getHmrRuntimeCapabilityFallback, HmrRuntimeCapabilityError } from '../hmrRuntimeCapabilities'
import { assertStatefulHmrRuntimeOutput, createStatefulHmrRolldownRuntimeSource } from './commonRuntime'
import { bindStatefulCssShutdown } from './cssShutdown'
import { resolveStatefulHmrModuleRoot, toStableModuleId } from './initialModuleGraph'
import { StatefulHmrOutputPublication } from './outputPublication'
import { createViteDevEngine } from './viteDevEngine'

export { toStableModuleId } from './initialModuleGraph'

const clientId = 'weapp-vite-stateful-hmr'
const initialBuildTimeoutMs = 60_000

export type StatefulHmrDevEngineUpdate
  = | { type: 'Noop' }
    | { type: 'FullReload', reason?: string }
    | {
      type: 'Patch'
      changedIds?: string[]
      code: string
      filename: string
      sourcemap?: string
      generation?: number
    }

export interface StatefulHmrDevEngineBatch {
  changedFiles: string[]
  updates: Array<{ clientId: string, update: StatefulHmrDevEngineUpdate }>
}

export type StatefulHmrDevWatcherOptions = Pick<
  NonNullable<NonNullable<DevOptions['watch']>['watcher']>,
  'compareContentsForPolling' | 'pollInterval' | 'usePolling'
>

function collectRolldownAliasEntries(config: ResolvedConfig) {
  const aliases = Array.isArray(config.resolve?.alias) ? config.resolve.alias : []
  const entries: Record<string, string> = {}
  for (const alias of aliases) {
    if (typeof alias.find === 'string' && typeof alias.replacement === 'string') {
      entries[alias.find] = alias.replacement
    }
  }
  return entries
}

interface BundledDevInternal {
  _devEngine?: DevEngine
  getRolldownOptions: () => Promise<Record<string, any>>
  listen: () => Promise<void>
  storeOutputFiles: (output: StatefulHmrOutputFile[], source?: StatefulHmrOutputSource) => void
}

type TrackedOutputSource = Extract<StatefulHmrOutputSource, 'additional' | 'full'>

interface TrackedChunkModules {
  moduleIds: readonly string[]
  source: TrackedOutputSource
}

function collectPatchModuleIds(code: string): Set<string> {
  const moduleIds = new Set<string>()
  const moduleIdPattern = /(?:registerFactory|create(?:Esm|Cjs)Initializer)\(\s*("(?:[^"\\]|\\.)*")/g
  for (const match of code.matchAll(moduleIdPattern)) {
    try {
      const moduleId: unknown = JSON.parse(match[1]!)
      if (typeof moduleId === 'string') {
        moduleIds.add(moduleId)
      }
    }
    catch {
      // Rolldown 生成的模块 ID 使用 JSON 字符串；不完整 payload 交由原有 patch 路径处理。
    }
  }
  return moduleIds
}

export class StatefulHmrViteAdapter {
  private readonly listen = () => this.start()
  private startTask?: Promise<void>
  private creatingEngine?: Promise<DevEngine>
  private cancelStartup?: (error: Error) => void
  private closeTask?: Promise<void>
  private engineCloseTask?: { engine: DevEngine, task: Promise<void> }
  private restore?: () => void
  private closed = false
  private bundledDev?: BundledDevInternal
  private engine?: DevEngine
  private initialOutputError?: Error
  private initialRuntimeValidated = false
  private expectingFullOutput = false
  outputGeneration?: number
  private hmrGeneration?: number
  private outputRevision = 0
  private readonly publication = new StatefulHmrOutputPublication()
  private readonly chunkModulesByFile = new Map<string, TrackedChunkModules>()
  private readonly outputFilesByModuleId = new Map<string, Set<string>>()
  private readonly sourceOnlyModuleIds = new Set<string>()

  constructor(
    private readonly config: ResolvedConfig,
    private readonly server: ViteDevServer,
    private readonly callbacks: {
      onError: (message: string) => void
      onNativeError?: (error: Error) => void
      onOutput: (output: StatefulHmrOutputFile[], source: StatefulHmrOutputSource) => void | Promise<void>
      onBatch: (batch: StatefulHmrDevEngineBatch) => boolean | void
      waitForInitialBundle: () => Promise<void>
    },
    private readonly watchOptions: StatefulHmrDevWatcherOptions = {},
    private readonly createDevEngine: typeof dev = createViteDevEngine,
    private readonly initialBuildTimeout = initialBuildTimeoutMs,
  ) {}

  install(): void {
    const bundledDev = this.server.environments.client.bundledDev as unknown as BundledDevInternal | undefined
    if (!bundledDev) {
      throw new HmrRuntimeCapabilityError({ code: 'runtime-contract', message: 'stateful-experimental HMR 需要 Vite experimental.bundledDev。' })
    }
    if (typeof bundledDev.getRolldownOptions !== 'function' || typeof bundledDev.storeOutputFiles !== 'function' || typeof bundledDev.listen !== 'function') {
      throw new HmrRuntimeCapabilityError({ code: 'runtime-contract', message: '当前 Vite bundled-development 私有 API 与 weapp-vite 不兼容。' })
    }
    if (this.bundledDev || this.closed) {
      throw new Error('stateful HMR 适配器不能重复安装或在关闭后安装。')
    }
    this.bundledDev = bundledDev
    // DevEngine 直接运行插件 watchChange；Vite 容器不能再为同一文件触发第二轮失效。
    const container = this.server.environments.client.pluginContainer
    const originalWatchChange = container?.watchChange
    const originals = {
      getRolldownOptions: bundledDev.getRolldownOptions,
      storeOutputFiles: bundledDev.storeOutputFiles,
      listen: bundledDev.listen,
    }
    const ignoreDuplicateChange = async () => {}
    if (container) {
      container.watchChange = ignoreDuplicateChange
    }
    this.installOptions(bundledDev)
    this.installOutput(bundledDev)
    bundledDev.listen = this.listen
    const installed = {
      getRolldownOptions: bundledDev.getRolldownOptions,
      storeOutputFiles: bundledDev.storeOutputFiles,
      listen: bundledDev.listen,
    }
    this.restore = () => {
      for (const key of Object.keys(originals) as Array<keyof typeof originals>) {
        if (bundledDev[key] === installed[key]) {
          Reflect.set(bundledDev, key, originals[key])
        }
      }
      if (container?.watchChange === ignoreDuplicateChange) {
        container.watchChange = originalWatchChange!
      }
    }
  }

  private get ownsHost(): boolean {
    return !this.closed
      && this.bundledDev?.listen === this.listen
      && this.bundledDev._devEngine === this.engine
      && this.bundledDev === (this.server.environments.client.bundledDev as unknown)
  }

  private assertOwnership(): void {
    if (!this.ownsHost) {
      throw new Error('stateful HMR 适配器已关闭或宿主已被替换。')
    }
  }

  async start(): Promise<void> {
    if (!this.bundledDev || this.closed) {
      throw new Error('stateful HMR 适配器尚未安装或已经关闭。')
    }
    this.assertOwnership()
    await (this.startTask ??= this.startEngine(this.bundledDev))
  }

  close(): Promise<void> {
    return this.closeTask ??= this.stopEngineForRestart().finally(() => this.restore?.())
  }

  /**
   * 在入口图交接开始时先停掉旧 DevEngine，避免它在源文件删除后继续构建旧入口图。
   * 适配器本身仍由会话 close() 负责收尾，新的宿主可以安全接管 bundledDev。
   */
  async stopEngineForRestart(): Promise<void> {
    this.closed = true
    this.cancelStartup?.(new Error('stateful HMR 适配器已关闭。'))
    await this.startTask?.catch(() => {})
    // 取消启动后只等已发起的引擎创建，不等配置、run 或首次发布。创建失败时没有资源要释放。
    const engine = this.engine ?? await this.creatingEngine?.catch(() => undefined)
    if (engine) {
      await this.stopEngine(engine)
    }
  }

  private stopEngine(engine: DevEngine): Promise<void> {
    if (this.engineCloseTask?.engine === engine) {
      return this.engineCloseTask.task
    }
    const task = Promise.resolve().then(() => engine.close()).finally(() => {
      if (this.bundledDev?._devEngine === engine && this.bundledDev) {
        this.bundledDev._devEngine = undefined
      }
    })
    this.engineCloseTask = { engine, task }
    return task
  }

  async rebuild(prepare?: () => void | Promise<void>): Promise<void> {
    this.assertOwnership()
    const engine = this.engine
    if (!engine) {
      throw new Error('Vite DevEngine 未初始化，无法执行 stateful HMR 完整刷新。')
    }
    try {
      await this.publication.rebuild(engine, this.initialBuildTimeout, prepare, {
        onFullBuildRequested: () => {
          this.assertOwnership()
          this.expectingFullOutput = true
        },
        onFullOutputReceived: () => {
          this.expectingFullOutput = false
        },
      } satisfies StatefulHmrOutputPublicationHooks)
    }
    finally {
      this.expectingFullOutput = false
    }
  }

  isCurrentGeneration(expected: number | undefined): boolean {
    return this.engine !== undefined && this.ownsHost && this.hmrGeneration === expected
  }

  /** 原样传递上游的集合编码和 nonce，资源先完成发布再交付补丁。 */
  async renderPatch(query: string, generation = this.outputGeneration): Promise<Extract<StatefulHmrDevEngineUpdate, { type: 'Patch' }> | undefined> {
    const engine = this.engine
    const revision = this.outputRevision
    // 同一代也可能重新发布完整输出；旧请求不能把补丁或错误交给新基线。
    const current = () => this.engine === engine && this.outputRevision === revision && this.isCurrentGeneration(generation)
    if (!engine || !current()) {
      return undefined
    }
    try {
      await engine.ensureCurrentBuildFinish()
      if (!current()) {
        return undefined
      }
      const result = await engine.renderPatch(query)
      if (!current()) {
        return undefined
      }
      await this.publication.whenSettled()
      return current() && result.type === 'Patch' ? { ...result, filename: '__weapp_vite_hmr/pull.js' } : undefined
    }
    catch (error) {
      if (current()) {
        throw error
      }
      return undefined
    }
  }

  async waitForNativeUpdates(): Promise<void> {
    if (!this.engine || !this.ownsHost) {
      return
    }
    await this.engine.ensureCurrentBuildFinish()
    this.assertOwnership()
    const state = await this.engine.getBundleState()
    this.assertOwnership()
    if (state.lastBuildErrored) {
      throw new Error('微信状态保持 HMR 当前原生构建失败。')
    }
  }

  /** 外部验收还必须等待原生回调异步发布；内部编译回调只等待引擎，避免自等待。 */
  async whenSettled(): Promise<void> {
    await this.waitForNativeUpdates()
    await this.publication.whenSettled()
    this.assertOwnership()
  }

  async collectGlassEaselScriptUpdates(
    patchCode: string,
    changedIds: readonly string[],
  ): Promise<GlassEaselNativeScriptUpdate[]> {
    this.assertOwnership()
    const engine = this.engine
    if (!engine) {
      throw new Error('Vite DevEngine 未初始化，无法读取 GlassEasel 模块事实。')
    }
    await engine.ensureCurrentBuildFinish()
    this.assertOwnership()
    const bundleState = await engine.getBundleState()
    if (bundleState.lastBuildErrored) {
      return []
    }

    return this.captureGlassEaselScriptUpdates(patchCode, changedIds)
  }

  captureGlassEaselScriptUpdates(patchCode: string, changedIds: readonly string[]): GlassEaselNativeScriptUpdate[] {
    this.assertOwnership()
    const engine = this.engine
    if (!engine) {
      throw new Error('Vite DevEngine 未初始化，无法读取 GlassEasel 模块事实。')
    }
    const root = resolveStatefulHmrModuleRoot(this.config.root, this.config.build?.rolldownOptions.cwd)
    const rawModuleIdsByStableId = new Map<string, string[]>()
    for (const rawId of engine.moduleGraph.getModuleIds()) {
      const stableId = toStableModuleId(rawId, root)
      const rawIds = rawModuleIdsByStableId.get(stableId)
      if (rawIds) {
        rawIds.push(rawId)
      }
      else {
        rawModuleIdsByStableId.set(stableId, [rawId])
      }
    }

    const coveredStableIds = new Set<string>()
    for (const id of changedIds) {
      coveredStableIds.add(toStableModuleId(id, root))
    }
    for (const id of collectPatchModuleIds(patchCode)) {
      coveredStableIds.add(toStableModuleId(id, root))
    }

    const affectedFiles = new Set<string>()
    for (const stableId of coveredStableIds) {
      for (const file of this.outputFilesByModuleId.get(stableId) ?? []) {
        affectedFiles.add(file)
      }
    }

    const updates: GlassEaselNativeScriptUpdate[] = []
    for (const file of [...affectedFiles].sort()) {
      const tracked = this.chunkModulesByFile.get(file)
      if (!tracked) {
        continue
      }
      const modules: Array<{ id: string, code: string }> = []
      const includedRawIds = new Set<string>()
      let hasModuleWithoutCode = false
      for (const previousRawId of tracked.moduleIds) {
        const stableId = toStableModuleId(previousRawId, root)
        for (const rawId of rawModuleIdsByStableId.get(stableId) ?? []) {
          if (includedRawIds.has(rawId)) {
            continue
          }
          const moduleInfo = engine.moduleGraph.getModuleInfo(rawId)
          if (!moduleInfo) {
            continue
          }
          const code = moduleInfo.code
          if (typeof code !== 'string') {
            // 当前模块仍存在但没有可靠代码；保留整个 chunk 的上一份事实，不能按空模块清除。
            hasModuleWithoutCode = true
            break
          }
          includedRawIds.add(rawId)
          modules.push({ id: rawId, code })
        }
        if (hasModuleWithoutCode) {
          break
        }
      }
      if (!hasModuleWithoutCode) {
        modules.sort((left, right) => left.id.localeCompare(right.id))
        updates.push({ file, modules })
        for (const module of modules) {
          this.sourceOnlyModuleIds.delete(module.id)
        }
      }
    }

    const emittedSourceIds = new Set<string>()
    for (const stableId of [...coveredStableIds].sort()) {
      if (this.outputFilesByModuleId.has(stableId)) {
        continue
      }
      for (const rawId of rawModuleIdsByStableId.get(stableId) ?? []) {
        if (emittedSourceIds.has(rawId)) {
          continue
        }
        const moduleInfo = engine.moduleGraph.getModuleInfo(rawId)
        if (!moduleInfo) {
          continue
        }
        const code = moduleInfo.code
        if (typeof code !== 'string') {
          continue
        }
        emittedSourceIds.add(rawId)
        this.sourceOnlyModuleIds.add(rawId)
        updates.push({
          file: rawId,
          modules: [{ id: rawId, code }],
          sourceOnly: true,
        })
      }
    }
    for (const rawId of this.sourceOnlyModuleIds) {
      if (!rawModuleIdsByStableId.get(toStableModuleId(rawId, root))?.includes(rawId)) {
        updates.push({ file: rawId, modules: [], sourceOnly: true })
        this.sourceOnlyModuleIds.delete(rawId)
      }
    }
    return updates
  }

  private rememberChunkModules(
    output: StatefulHmrOutputFile[],
    source: StatefulHmrOutputSource,
  ): void {
    if (source === 'partial') {
      return
    }
    if (source === 'full') {
      for (const [file, tracked] of this.chunkModulesByFile) {
        if (tracked.source === 'full') {
          this.chunkModulesByFile.delete(file)
        }
      }
    }
    for (const item of output) {
      if (item.type !== 'chunk') {
        continue
      }
      const file = item.fileName.replaceAll('\\', '/').replace(/^\.\/+/, '')
      this.chunkModulesByFile.set(file, {
        moduleIds: Object.keys(item.modules ?? {}),
        source,
      })
    }

    this.outputFilesByModuleId.clear()
    const root = resolveStatefulHmrModuleRoot(this.config.root, this.config.build?.rolldownOptions.cwd)
    for (const [file, tracked] of this.chunkModulesByFile) {
      for (const rawId of tracked.moduleIds) {
        const stableId = toStableModuleId(rawId, root)
        let files = this.outputFilesByModuleId.get(stableId)
        if (!files) {
          files = new Set<string>()
          this.outputFilesByModuleId.set(stableId, files)
        }
        files.add(file)
      }
    }
  }

  private installOptions(bundledDev: BundledDevInternal): void {
    const original = bundledDev.getRolldownOptions.bind(bundledDev)
    bundledDev.getRolldownOptions = async () => {
      const options = await original()
      options.plugins = await bindStatefulCssShutdown(options.plugins)
      options.cwd = resolveStatefulHmrModuleRoot(this.config.root, options.cwd)
      const output = Array.isArray(options.output)
        ? (options.output[0] ??= {})
        : (options.output ??= {})
      const aliases = collectRolldownAliasEntries(this.config)
      if (Object.keys(aliases).length > 0) {
        options.resolve = {
          ...(options.resolve ?? {}),
          alias: {
            ...(options.resolve?.alias ?? {}),
            ...aliases,
          },
        }
      }
      const configuredOutput = this.config.build.rolldownOptions.output
      const desiredOutput = Array.isArray(configuredOutput) ? configuredOutput[0] : configuredOutput
      Object.assign(output, desiredOutput)
      const userBanner = output.banner
      const userFooter = output.footer
      // DevEngine 以 ESM 生成依赖图；宿主格式由 renderChunk 转换，仍由原生 bundler 写出。
      output.format = 'esm'
      output.minify = false
      output.sourcemap = Boolean(this.config.build.sourcemap)
      output.banner = async (chunk: { fileName: string, isEntry?: boolean }) => {
        const existing = typeof userBanner === 'function' ? await userBanner(chunk) : (userBanner ?? '')
        return `${existing}${existing ? '\n' : ''}${createStatefulHmrBanner(chunk)}`
      }
      output.footer = async (chunk: { fileName: string, isEntry?: boolean }) => {
        const statefulFooter = createStatefulHmrFooter(chunk)
        const existing = typeof userFooter === 'function' ? await userFooter(chunk) : (userFooter ?? '')
        return `${statefulFooter}${statefulFooter && existing ? '\n' : ''}${existing}`
      }
      options.experimental ??= {}
      options.experimental.devMode = {
        ...(typeof options.experimental.devMode === 'object' ? options.experimental.devMode : {}),
        implement: createStatefulHmrRolldownRuntimeSource(),
        lazy: false,
        skipCommonRuntimeInjection: true,
      }
      return options
    }
  }

  private installOutput(bundledDev: BundledDevInternal): void {
    const original = bundledDev.storeOutputFiles.bind(bundledDev)
    bundledDev.storeOutputFiles = (output, source = 'full') => {
      if (!this.ownsHost) {
        return
      }
      try {
        if (!this.initialRuntimeValidated && output.some(item => item.fileName === 'app.js')) {
          assertStatefulHmrRuntimeOutput(output)
          this.initialRuntimeValidated = true
        }
        original(output)
        const publicationSource = source === 'partial' && this.expectingFullOutput ? 'full' : source
        // partial 输出只在显式完整重建请求的首个回调中升级为 publication full；
        // chunk 追踪仍保留原生 source，避免不完整批次清空既有完整映射。
        this.rememberChunkModules(output, source)
        void this.publication.publish(publicationSource, () => this.callbacks.onOutput(output, publicationSource)).catch((error) => {
          if (!this.ownsHost) {
            return
          }
          this.initialOutputError = error instanceof Error ? error : new Error(String(error))
          if (!getHmrRuntimeCapabilityFallback(error)) {
            this.callbacks.onError(this.initialOutputError.message)
          }
        })
      }
      catch (error) {
        this.initialOutputError = error instanceof Error ? error : new Error(String(error))
        throw error
      }
    }
  }

  private async startEngine(bundledDev: BundledDevInternal): Promise<void> {
    // 从宿主配置到首次发布共用一个截止时间。中断后，未决的原生操作仍由 race 观察。
    const interrupted = Promise.withResolvers<never>()
    this.cancelStartup = interrupted.reject
    const timeout = setTimeout(() => {
      interrupted.reject(new Error(`stateful-experimental HMR 初始构建超时（>${this.initialBuildTimeout}ms）。`))
    }, this.initialBuildTimeout)
    try {
      await Promise.race([this.initializeEngine(bundledDev), interrupted.promise])
    }
    catch (error) {
      this.closed = true
      throw error
    }
    finally {
      clearTimeout(timeout)
      this.cancelStartup = undefined
    }
  }

  private async initializeEngine(bundledDev: BundledDevInternal): Promise<void> {
    const rolldownOptions = await bundledDev.getRolldownOptions()
    this.assertOwnership()
    if (Array.isArray(rolldownOptions.output) && rolldownOptions.output.length > 1) {
      throw new HmrRuntimeCapabilityError({ code: 'runtime-contract', message: 'stateful-experimental HMR 不支持多组 Rolldown output 配置。' })
    }
    const outputOptions = Array.isArray(rolldownOptions.output)
      ? rolldownOptions.output[0]
      : rolldownOptions.output
    this.creatingEngine = this.createDevEngine(rolldownOptions, outputOptions, {
      onAdditionalAssets: (result) => {
        if (this.ownsHost) {
          bundledDev.storeOutputFiles(result.output as StatefulHmrOutputFile[], 'additional')
        }
      },
      onHmrUpdates: result => this.handleHmrUpdates(result),
      onOutput: (result, info) => {
        if (!this.ownsHost) {
          return
        }
        if (result instanceof Error) {
          this.outputRevision++
          this.initialOutputError = result
          this.callbacks.onError(result.message)
          return
        }
        const output = result.output as StatefulHmrOutputFile[]
        const source = output.some(item => item.fileName === 'app.js') ? 'full' : 'partial'
        // 局部产物可能来自旧快照或没有代次，不能覆盖 Changed 通知或使正在拉取的补丁失效。
        if (source === 'full' || this.expectingFullOutput) {
          this.outputRevision++
          this.outputGeneration = info?.hmrGeneration
          this.hmrGeneration = this.outputGeneration
        }
        bundledDev.storeOutputFiles(output, source)
      },
      watch: {
        ...(this.config.server?.watch === null ? { enabled: false } : {}),
        skipWrite: true,
        exclude: this.config.build.outDir
          ? [path.resolve(this.config.root, this.config.build.outDir), `${path.resolve(this.config.root, this.config.build.outDir)}/**`]
          : [],
        watcher: this.watchOptions,
      },
    })
    const engine = await this.creatingEngine
    this.creatingEngine = undefined
    const ownsHost = this.ownsHost
    this.engine = engine
    if (!ownsHost) {
      // 创建引擎时宿主已交接，仍须由原适配器唯一收尾，不能改写新宿主的 _devEngine。
      await this.stopEngine(engine)
      throw new Error('stateful HMR 适配器已关闭或宿主已被替换。')
    }
    if (typeof engine.renderPatch !== 'function') {
      throw new HmrRuntimeCapabilityError({
        code: 'runtime-contract',
        message: '当前 Vite 宿主的 Rolldown DevEngine 缺少 renderPatch，无法交付状态保持 HMR 补丁。',
      })
    }
    bundledDev._devEngine = engine
    // Rolldown 1.5 只有在 run 成功后才能查询构建状态。
    await engine.run()
    this.assertOwnership()
    await engine.ensureCurrentBuildFinish()
    this.assertOwnership()
    if (this.initialOutputError) {
      throw this.initialOutputError
    }
    const state = await engine.getBundleState()
    this.assertOwnership()
    if (state.lastBuildErrored) {
      throw new Error('微信状态保持 HMR 初次构建失败。')
    }
    await this.callbacks.waitForInitialBundle()
    this.assertOwnership()
  }

  private handleHmrUpdates(result: Parameters<NonNullable<DevOptions['onHmrUpdates']>>[0]): void {
    if (!this.ownsHost) {
      return
    }
    if (result instanceof Error) {
      try {
        this.callbacks.onNativeError?.(result)
      }
      catch {
        // 诊断失败不能覆盖原生错误或阻止原有日志输出。
      }
      this.callbacks.onError(result.message)
      return
    }
    const { changedFiles, update } = result
    if (update.type === 'Changed') {
      this.hmrGeneration = update.gen
    }
    // 此处只通知客户端失效，不等待原生构建，也不代客户端拉取补丁。
    this.callbacks.onBatch({
      changedFiles,
      updates: [{
        clientId,
        update: update.type === 'Changed'
          ? {
              type: 'Patch',
              generation: update.gen,
              changedIds: update.changedIds,
              filename: `__weapp_vite_hmr/notification-${update.gen}.js`,
              code: `globalThis.__rolldown_runtime__.markStale(${JSON.stringify(update.staleIds)}, ${update.gen});`,
            }
          : update,
      }],
    })
  }
}

export function createStatefulHmrBanner(chunk: { fileName: string, isEntry?: boolean }): string {
  if (chunk.fileName === 'app.js') {
    return [
      `require(${JSON.stringify(`./${WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE}`)});`,
      'require("./rolldown-runtime.js");',
      `globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}].installNative('App', definition => App(definition));`,
    ].join('')
  }
  if (!chunk.isEntry || !chunk.fileName.endsWith('.js')) {
    return ''
  }
  const prefix = '../'.repeat(chunk.fileName.split('/').length - 1)
  return [
    `require(${JSON.stringify(`${prefix}rolldown-runtime.js`)});`,
    `globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}].installNative('Page', definition => Page(definition));`,
    `globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}].installNative('Component', definition => Component(definition));`,
    `require(${JSON.stringify(`${prefix}${WEAPP_VITE_STATEFUL_HMR_PRELOAD_FILE}`)});`,
    `require(${JSON.stringify(`${prefix}${WEAPP_VITE_STATEFUL_HMR_UPDATE_FILE}`)});`,
  ].join('')
}

export function createStatefulHmrFooter(chunk: { fileName: string, isEntry?: boolean }): string {
  if (!chunk.isEntry || chunk.fileName === 'app.js' || !chunk.fileName.endsWith('.js')) {
    return ''
  }
  return `for (const definition of globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}].takeNativeDefinitions('Component')) Component(definition);`
}
