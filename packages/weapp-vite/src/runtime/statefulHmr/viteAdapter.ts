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
import { StatefulHmrPatchRenderer } from './patchRenderer'
import { assertPatchRenderer, createViteDevEngine } from './viteDevEngine'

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
      seq?: number
      sourcemap?: string
    }

export interface StatefulHmrDevEngineBatch {
  changedFiles: string[]
  updates: Array<{ clientId: string, update: StatefulHmrDevEngineUpdate }>
}

type NativeHmrResult = Parameters<NonNullable<DevOptions['onHmrUpdates']>>[0]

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
  const moduleIdPattern = /registerFactory\(\s*("(?:[^"\\]|\\.)*")/g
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
  private cancelStartup?: () => void
  private startTask?: Promise<void>
  private closeTask?: Promise<void>
  private engineCloseTask?: { engine: DevEngine, task: Promise<void> }
  private restore?: () => void
  private closed = false
  private bundledDev?: BundledDevInternal
  private engine?: DevEngine
  private readonly renderer = new StatefulHmrPatchRenderer()
  private pendingUpdate = Promise.resolve()
  private fullOutput?: Promise<boolean>
  private outputGeneration = -1
  private renderError?: Error
  private initialOutputError?: Error
  private initialRuntimeValidated = false
  private expectingFullOutput = false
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
      onOutput: (output: StatefulHmrOutputFile[], source: StatefulHmrOutputSource, graphSource?: 'full' | 'partial') => void | Promise<void>
      onBatch?: (batch: StatefulHmrDevEngineBatch) => void
      onPatch: (files: string[], output: StatefulHmrDevEngineUpdate) => boolean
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
    this.installListener(bundledDev)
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

  async start(): Promise<void> {
    if (!this.bundledDev || this.closed) {
      throw new Error('stateful HMR 适配器尚未安装或已经关闭。')
    }
    await this.bundledDev.listen()
  }

  close(): Promise<void> {
    return this.closeTask ??= (async () => {
      this.closed = true
      this.cancelStartup?.()
      await this.startTask?.catch(() => {})
      try {
        await this.stopEngine()
      }
      finally {
        this.restore?.()
      }
    })()
  }

  /**
   * 在入口图交接开始时先停掉旧 DevEngine，避免它在源文件删除后继续构建旧入口图。
   * 适配器本身仍由会话 close() 负责收尾，新的宿主可以安全接管 bundledDev。
   */
  async stopEngineForRestart(): Promise<void> {
    this.cancelStartup?.()
    await this.stopEngine()
  }

  private stopEngine(): Promise<void> {
    const engine = this.engine
    if (!engine) {
      return Promise.resolve()
    }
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
    const engine = this.bundledDev?._devEngine
    if (!engine) {
      throw new Error('Vite DevEngine 未初始化，无法执行 stateful HMR 完整刷新。')
    }
    try {
      await this.publication.rebuild(engine, this.initialBuildTimeout, prepare, {
        onFullBuildRequested: () => {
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

  indexBundleModules(output: StatefulHmrOutputFile[], source: 'full' | 'partial' = 'full'): number {
    const count = this.renderer.indexBundleModules(output, source)
    this.renderError = undefined
    return count
  }

  acknowledgeFactories(generation: number, ids: readonly string[]): void {
    if (!this.closed) {
      this.renderer.acknowledgeFactories(generation, ids)
    }
  }

  async waitForNativeUpdates(): Promise<void> {
    const engine = this.bundledDev?._devEngine
    await engine?.ensureCurrentBuildFinish()
    let pending: Promise<void>
    do {
      pending = this.pendingUpdate
      await pending
    } while (pending !== this.pendingUpdate)
    if (this.renderError) {
      throw this.renderError
    }
    if (engine && (await engine.getBundleState()).lastBuildErrored) {
      throw new Error('微信状态保持 HMR 当前原生构建失败。')
    }
  }

  /** 外部验收还必须等待原生回调异步发布；内部编译回调只等待引擎，避免自等待。 */
  async whenSettled(): Promise<void> {
    await this.waitForNativeUpdates()
    await this.publication.whenSettled()
    if (this.closed) {
      throw new Error('Stateful HMR adapter closed before settlement')
    }
  }

  async collectGlassEaselScriptUpdates(
    patchCode: string,
    changedIds: readonly string[],
  ): Promise<GlassEaselNativeScriptUpdate[]> {
    const engine = this.bundledDev?._devEngine
    if (!engine) {
      throw new Error('Vite DevEngine 未初始化，无法读取 GlassEasel 模块事实。')
    }
    await engine.ensureCurrentBuildFinish()
    const bundleState = await engine.getBundleState()
    if (bundleState.lastBuildErrored) {
      return []
    }

    return this.captureGlassEaselScriptUpdates(patchCode, changedIds)
  }

  captureGlassEaselScriptUpdates(patchCode: string, changedIds: readonly string[]): GlassEaselNativeScriptUpdate[] {
    const engine = this.bundledDev?._devEngine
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
      if (this.closed) {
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
        // chunk 追踪和排队写入后的模块图索引都必须保留本次回调的原生范围。
        this.rememberChunkModules(output, source)
        const graphSource = source === 'additional' ? undefined : source
        const published = this.publication.publish(publicationSource, () => this.callbacks.onOutput(output, publicationSource, graphSource))
        if (publicationSource === 'full') {
          // 完整输出写入后才提交模块编号；期间到达的新编辑不能沿用旧图。失败由发布链统一报告。
          this.fullOutput = published.then(() => true, () => false)
        }
        void published.catch((error) => {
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

  private installListener(bundledDev: BundledDevInternal): void {
    const listen = async () => {
      if (this.closed) {
        throw new Error('stateful HMR 适配器已关闭。')
      }
      const rolldownOptions = await bundledDev.getRolldownOptions()
      if (Array.isArray(rolldownOptions.output) && rolldownOptions.output.length > 1) {
        throw new HmrRuntimeCapabilityError({ code: 'runtime-contract', message: 'stateful-experimental HMR 不支持多组 Rolldown output 配置。' })
      }
      const outputOptions = Array.isArray(rolldownOptions.output)
        ? rolldownOptions.output[0]
        : rolldownOptions.output
      const engine: DevEngine = await this.createDevEngine(rolldownOptions, outputOptions, {
        onAdditionalAssets: (result) => {
          if (this.isActiveEngine(engine)) {
            bundledDev.storeOutputFiles(result.output as StatefulHmrOutputFile[], 'additional')
          }
        },
        onHmrUpdates: result => this.handleHmrUpdates(engine, result),
        onOutput: (result, info) => {
          if (!this.isActiveEngine(engine)) {
            return
          }
          if (result instanceof Error) {
            this.initialOutputError = result
            this.callbacks.onError(result.message)
            return
          }
          const output = result.output as StatefulHmrOutputFile[]
          const source = output.some(item => item.fileName === 'app.js') ? 'full' : 'partial'
          if (info && (source === 'full' || this.expectingFullOutput)) {
            this.outputGeneration = info.hmrGeneration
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
      this.engine = engine
      bundledDev._devEngine = engine
      if (this.closed) {
        throw new Error('stateful HMR 适配器已关闭。')
      }
      assertPatchRenderer(engine)
      // Rolldown 1.5 的 run() 完成启动登记后才可查询构建。各阶段共享截止时间，取消后不再进入下一阶段。
      const interrupted = Promise.withResolvers<never>()
      this.cancelStartup = () => interrupted.reject(new Error('stateful HMR 适配器已关闭。'))
      const timeout = setTimeout(() => {
        interrupted.reject(new Error(`stateful-experimental HMR 初始构建超时（>${this.initialBuildTimeout}ms）。`))
      }, this.initialBuildTimeout)
      const wait = <T>(task: Promise<T>) => Promise.race([task, interrupted.promise])
      try {
        await wait(engine.run())
        await wait(engine.ensureCurrentBuildFinish())
        if (this.initialOutputError) {
          throw this.initialOutputError
        }
        if ((await wait(engine.getBundleState())).lastBuildErrored) {
          throw new Error('微信状态保持 HMR 初次构建失败。')
        }
        await wait(this.callbacks.waitForInitialBundle())
      }
      finally {
        clearTimeout(timeout)
        this.cancelStartup = undefined
      }
    }
    bundledDev.listen = () => this.startTask ??= listen()
  }

  private isActiveEngine(engine: DevEngine): boolean {
    return !this.closed && this.engineCloseTask?.engine !== engine && this.bundledDev?._devEngine === engine
  }

  private handleHmrUpdates(engine: DevEngine, result: NativeHmrResult): Promise<void> {
    const baseline = this.fullOutput
    const active = () => this.isActiveEngine(engine)
      && baseline === this.fullOutput
      && (result instanceof Error || result.update.type !== 'Changed' || result.update.gen > this.outputGeneration)
    // 后续更新可能引用上一次补丁引入的编号。回调只等待拉取和入队，不能等待引擎自己的构建。
    this.pendingUpdate = this.pendingUpdate.then(async () => {
      if (!active()) {
        return
      }
      if (result instanceof Error) {
        this.reportNativeError(result)
        return
      }
      const published = result.update.type !== 'Changed' || !baseline || await baseline
      if (!active()) {
        return
      }
      const update: StatefulHmrDevEngineUpdate = published
        ? await this.renderer.render(engine, result.update)
        : { type: 'FullReload', reason: 'Rolldown HMR 上一次完整输出未提交。' }
      if (!active() || (result.update.type === 'Changed' && update.type === 'Noop')) {
        return
      }
      if (update.type !== 'Noop') {
        this.renderError = undefined
      }
      if (this.callbacks.onBatch) {
        this.callbacks.onBatch({ changedFiles: result.changedFiles, updates: [{ clientId, update }] })
      }
      else {
        this.callbacks.onPatch(result.changedFiles, update)
      }
    }).catch((error) => {
      if (active()) {
        this.renderError = error instanceof Error ? error : new Error(String(error))
        this.reportNativeError(this.renderError)
      }
    })
    return this.pendingUpdate
  }

  private reportNativeError(error: Error): void {
    try {
      this.callbacks.onNativeError?.(error)
    }
    catch {
      // 诊断失败不能覆盖原生错误或阻止原有日志输出。
    }
    this.callbacks.onError(error.message)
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
