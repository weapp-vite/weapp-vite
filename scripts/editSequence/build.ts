import type { OutputBundle, PluginContext, RolldownOutput, RolldownWatcher } from 'rolldown'
import type { DevEngine } from 'rolldown/experimental'
import type { Plugin } from 'vite'
import type { SequenceSaveOptions } from './buildSources'
import type { SequenceInput } from './driver'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'pathe'
import { build } from 'vite'
import { createStatefulHmrRolldownRuntimeSource } from '../../packages/weapp-vite/src/runtime/statefulHmr/commonRuntime'
import { createStatefulHmrHostFormatPlugin } from '../../packages/weapp-vite/src/runtime/statefulHmr/hostFormat'
import { toStableModuleId } from '../../packages/weapp-vite/src/runtime/statefulHmr/initialModuleGraph'
import { StatefulHmrOutputPublication } from '../../packages/weapp-vite/src/runtime/statefulHmr/outputPublication'
import { writeStatefulHmrOutput } from '../../packages/weapp-vite/src/runtime/statefulHmr/outputWriter'
import { createViteDevEngine } from '../../packages/weapp-vite/src/runtime/statefulHmr/viteDevEngine'
import { SequenceBuildDiagnostics } from './buildDiagnostics'
import { createSequenceFixturePlugin } from './buildFixture'
import { SequenceSourceWriter } from './buildSources'
import { bounded } from './driver'
import { observeError } from './editor'
import { SequenceMeasurements } from './measurement'
import { SequencePublicationBarrier } from './publicationBarrier'
import { observePublishedFiles, PublishedRuntime } from './published'

interface ModuleObservation {
  entry: boolean
  imports: string[]
  dynamicImports: string[]
}

interface PublicationReceipt {
  completion: PromiseWithResolvers<void>
  revision: number
  ready: boolean
}

export class BuildSequenceSession {
  private engine?: DevEngine
  private engineRun?: Promise<void>
  private watcher?: RolldownWatcher
  private readonly sources: SequenceSourceWriter
  private completion = Promise.withResolvers<void>()
  private failure: unknown
  private outputTask: Promise<void> = Promise.resolve()
  private updateTask: Promise<void> = Promise.resolve()
  private readonly publicationFailure = new AbortController()
  private readonly publication = new StatefulHmrOutputPublication()
  private readonly runtime = new PublishedRuntime()
  private readonly consumed = new SequencePublicationBarrier<ReturnType<PublishedRuntime['observe']>>()
  private modules: Record<string, ModuleObservation> = {}
  private entries: Record<string, string | null> = {}
  private readonly stateful: boolean
  private started = false
  private userFileInitialized = false
  private readonly watchedFiles = new Set<string>()
  private readonly pendingChanges = new Map<string, number>()
  private targetFiles: Readonly<Record<string, string>> = {}
  private writeRevision = 0
  private inputRevision = 0
  private publishedRevision = -1
  private writing = false
  private readonly trace = new SequenceBuildDiagnostics(() => ({
    writing: this.writing,
    inputRevision: this.inputRevision,
    publishedRevision: this.publishedRevision,
    pendingChanges: [...this.pendingChanges].map(([file, revision]) => ({ file, revision, watched: this.watchedFiles.has(file) })),
  }))

  readonly measurements: SequenceMeasurements

  constructor(mode: 'classic' | 'stateful-experimental', private readonly root: string, private readonly outDir: string) {
    this.sources = new SequenceSourceWriter(root, file => this.noteSourceWrite(file))
    this.stateful = mode === 'stateful-experimental'
    this.measurements = new SequenceMeasurements(root)
  }

  async observe(input: SequenceInput, options: SequenceSaveOptions = {}) {
    input.signal.throwIfAborted()
    this.trace.record('observe', { step: input.step })
    this.measurements.reset()
    const topologyChange = this.started && (
      Object.keys(input.files).some(file => !Object.hasOwn(this.sources.files, file))
      || Object.keys(this.sources.files).some(file => !Object.hasOwn(input.files, file))
    )
    const configChange = input.action?.kind === 'config' || (input.action?.kind === 'rapid' && input.action.saves.some(action => action.kind === 'config'))
    // classic 的新增/删除走完整构建边界；同一进程及输出目录仍保留缓存和历史产物供校验。
    const restart = configChange || (!this.stateful && topologyChange)
    if (restart) {
      await this.close()
    }
    const previousRevision = this.inputRevision
    this.targetFiles = input.files
    this.pendingChanges.clear()
    this.publishedRevision = -1
    this.completion = Promise.withResolvers<void>()
    void this.completion.promise.catch(() => {})
    this.writing = true
    const sourceWrite = this.trace.begin('write-sources')
    try {
      await this.sources.write(input, { ...options, started: this.started })
      this.trace.end(sourceWrite, 'completed')
    }
    catch (error) {
      this.trace.end(sourceWrite, 'failed')
      throw error
    }
    finally {
      this.writing = false
      this.completeIfPublished()
    }
    input.signal.throwIfAborted()
    if (!this.started) {
      await mkdir(this.outDir, { recursive: true })
      // emptyOutDir:false 的用户边界；只在最初创建，后续绝不重写或清理。
      if (!this.userFileInitialized) {
        try {
          await writeFile(path.join(this.outDir, 'user-owned.txt'), 'owned by the user\n', { flag: 'wx' })
        }
        catch (error) {
          if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') {
            throw error
          }
        }
        this.userFileInitialized = true
      }
      await this.start()
    }
    else if (topologyChange && this.engine) {
      // 与生产会话的拓扑路径一致，新增/删除源请求原生完整发布，而非等待已有模块的文件监听。
      this.pendingChanges.clear()
      await this.rebuild(this.engine)
    }
    else if (this.inputRevision === previousRevision) {
      // 没有改写引擎监听的输入时复用已发布状态，包括上一轮的诊断。
      this.finishPublication(this.capturePublication())
    }
    const signal = AbortSignal.any([input.signal, this.publicationFailure.signal])
    let publicationWait = this.trace.begin('final-publication')
    try {
      await bounded(() => this.completion.promise, signal)
      this.trace.end(publicationWait, 'completed')
      if (this.engine) {
        publicationWait = this.trace.begin('native-build-finish')
        await bounded(() => this.engine!.ensureCurrentBuildFinish(), signal)
        this.trace.end(publicationWait, 'completed')
        if (this.failure === undefined) {
          publicationWait = this.trace.begin('native-bundle-state')
          await bounded(() => this.engine!.getBundleState(), signal)
          this.trace.end(publicationWait, 'completed')
        }
      }
    }
    catch (error) {
      this.trace.end(publicationWait, 'failed')
      throw error
    }
    await bounded(() => this.settlePublications(), signal)
    const userFile = await readFile(path.join(this.outDir, 'user-owned.txt'), 'utf8')
    if (userFile !== 'owned by the user\n') {
      throw new Error('emptyOutDir:false deleted or changed a user-owned file')
    }
    if (this.failure !== undefined) {
      // 失败轮没有可与全新失败构建比较的成功输出；下一次恢复必须比较全部发布态。
      return { diagnostics: [observeError(this.failure)] }
    }
    if (this.engine) {
      this.modules = {}
      for (const id of this.engine.moduleGraph.getModuleIds()) {
        const info = this.engine.moduleGraph.getModuleInfo(id)
        if (info) {
          this.modules[toStableModuleId(id, this.root)] = {
            entry: info.isEntry,
            imports: info.importedIds.map(dependency => toStableModuleId(dependency, this.root)).sort(),
            dynamicImports: info.dynamicallyImportedIds.map(dependency => toStableModuleId(dependency, this.root)).sort(),
          }
        }
      }
    }
    return {
      diagnostics: [],
      files: await observePublishedFiles(this.outDir),
      dependencies: this.modules,
      entries: this.entries,
      published: this.runtime.observe(this.stateful),
    }
  }

  private noteSourceWrite(file: string) {
    if (this.started) {
      this.pendingChanges.set(file, ++this.writeRevision)
      if (this.watchedFiles.has(file)) {
        this.inputRevision = this.writeRevision
      }
      this.trace.record('source-write', { file, revision: this.writeRevision })
    }
  }

  private recordSourceInput(id: string) {
    const file = toStableModuleId(id, this.root)
    this.watchedFiles.add(file)
    this.inputRevision = Math.max(this.inputRevision, this.pendingChanges.get(file) ?? 0)
    return file
  }

  private async readSource(id: string) {
    const file = this.recordSourceInput(id)
    const revision = this.pendingChanges.get(file)
    const completion = this.completion
    let source: string | undefined
    let acknowledged = false
    try {
      source = await readFile(id, 'utf8')
      acknowledged = true
      return source
    }
    catch (error) {
      acknowledged = error instanceof Error && 'code' in error && error.code === 'ENOENT'
      throw error
    }
    finally {
      if (revision !== undefined) {
        this.trace.record('source-read', { file, revision, acknowledged, matchesTarget: source === this.targetFiles[file] })
      }
      // 只确认引擎实际请求的输入；旧读取不能确认后续保存或后续步骤。
      if (acknowledged && completion === this.completion && this.pendingChanges.get(file) === revision && source === this.targetFiles[file]) {
        this.pendingChanges.delete(file)
      }
    }
  }

  private async acknowledgeSourceChange(id: string) {
    if (!this.pendingChanges.has(toStableModuleId(id, this.root))) {
      return
    }
    try {
      await this.readSource(id)
    }
    catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') {
        throw error
      }
    }
  }

  private hasPendingInputs() {
    for (const file of this.pendingChanges.keys()) {
      if (this.watchedFiles.has(file)) {
        return true
      }
    }
    return false
  }

  private capturePublication(): PublicationReceipt {
    return { completion: this.completion, revision: this.inputRevision, ready: !this.hasPendingInputs() }
  }

  private finishPublication(receipt: PublicationReceipt) {
    this.trace.record('publication-receipt', { revision: receipt.revision, ready: receipt.ready, current: receipt.completion === this.completion })
    if (receipt.completion === this.completion && receipt.ready) {
      this.publishedRevision = Math.max(this.publishedRevision, receipt.revision)
      this.completeIfPublished()
    }
  }

  private completeIfPublished() {
    if (!this.writing && !this.hasPendingInputs() && this.publishedRevision === this.inputRevision) {
      this.completion.resolve()
    }
  }

  private async start() {
    this.started = true
    this.watchedFiles.clear()
    const config = this.sources.files['sequence.config.json'] ? JSON.parse(this.sources.files['sequence.config.json']) as { define?: Record<string, string> } : {}
    const recordBundle = (bundle: OutputBundle, context: PluginContext) => {
      if (this.stateful) {
        return
      }
      this.entries = Object.fromEntries(Object.values(bundle).flatMap(item => item.type === 'chunk' && item.isEntry
        ? [[item.fileName, item.facadeModuleId && toStableModuleId(item.facadeModuleId, this.root)]]
        : []))
      this.modules = {}
      for (const id of context.getModuleIds()) {
        const info = context.getModuleInfo(id)
        if (info) {
          this.modules[toStableModuleId(id, this.root)] = {
            entry: info.isEntry,
            imports: info.importedIds.map(dependency => toStableModuleId(dependency, this.root)).sort(),
            dynamicImports: info.dynamicallyImportedIds.map(dependency => toStableModuleId(dependency, this.root)).sort(),
          }
        }
      }
    }
    const recordWatchFiles = (context: PluginContext) => {
      this.watchedFiles.clear()
      for (const id of context.getModuleIds()) {
        this.recordSourceInput(id)
        const dependencies = context.getModuleInfo(id)?.meta.editSequenceWatchFiles as readonly string[] | undefined
        if (dependencies) {
          for (const dependency of dependencies) {
            this.recordSourceInput(dependency)
          }
        }
      }
    }
    const observer: Plugin = {
      name: 'edit-sequence-read-only-observer',
      load: async (id) => {
        this.measurements.load(id)
        this.recordSourceInput(id)
        await this.acknowledgeSourceChange(id)
        return null
      },
      transform: (_code, id) => {
        this.measurements.transform(id)
      },
      writeBundle: (_options, bundle) => {
        this.measurements.publish(Object.values(bundle))
      },
      watchChange: id => this.acknowledgeSourceChange(id),
      buildStart: async () => {
        // 原生错误恢复可直接进入完整构建，不一定先发送 watchChange。
        for (const file of this.pendingChanges.keys()) {
          if (this.watchedFiles.has(file)) {
            await this.acknowledgeSourceChange(path.join(this.root, file))
          }
        }
      },
      buildEnd(error) {
        // 失败的 transform 可能尚未返回外部依赖元数据，保留本轮实际请求过的输入。
        if (!error) {
          recordWatchFiles(this)
        }
      },
      generateBundle(_options, bundle) {
        recordBundle(bundle, this)
      },
    }
    const plugins: Plugin[] = [createSequenceFixturePlugin(this.root, id => this.readSource(id)), observer]
    // 原生 ESM DevEngine 持有依赖图，宿主格式与生产路径在 bundler 写出前统一转换。
    if (this.stateful) {
      plugins.push(createStatefulHmrHostFormatPlugin())
    }
    const output = { dir: this.outDir, format: this.stateful ? 'esm' as const : 'cjs' as const, entryFileNames: '[name].js', chunkFileNames: '[name].js', sourcemap: false as const }
    if (!this.stateful) {
      const result = await build({
        root: this.root,
        configFile: false,
        publicDir: false,
        logLevel: 'silent',
        define: config.define,
        plugins,
        build: {
          emptyOutDir: false,
          minify: false,
          watch: { buildDelay: 20, chokidar: { usePolling: true, interval: 20 } },
          rolldownOptions: { preserveEntrySignatures: 'strict', input: { main: path.join(this.root, 'main.js') }, output },
        },
      })
      if (!('on' in result)) {
        throw new Error('Classic watch did not return a watcher')
      }
      this.watcher = result
      let buildFailed = false
      result.on('event', (event) => {
        if (event.code === 'START') {
          buildFailed = false
        }
        else if (event.code === 'ERROR') {
          buildFailed = true
          this.failure = event.error
          this.finishPublication(this.capturePublication())
        }
        else if (event.code === 'END' && !buildFailed) {
          const receipt = this.capturePublication()
          this.outputTask = this.runtime.load(this.outDir).then(() => {
            this.consumed.consume(() => this.runtime.observe(false), Promise.resolve())
            this.failure = undefined
            this.finishPublication(receipt)
          })
          void this.outputTask.catch(error => receipt.completion.reject(error))
          return this.outputTask
        }
      })
      return
    }
    const engine: DevEngine = await createViteDevEngine({
      cwd: this.root,
      // 此 JS/compiler fixture 显式提供全部编译选项，不读取外围工作区的 TS 项目引用。
      tsconfig: false,
      input: { main: path.join(this.root, 'main.js') },
      transform: { define: config.define },
      plugins,
      experimental: { devMode: { lazy: false, implement: createStatefulHmrRolldownRuntimeSource() } },
    }, output, {
      watch: { skipWrite: true, watcher: { usePolling: true, pollInterval: 20, compareContentsForPolling: true } },
      onOutput: result => this.publish(result),
      onAdditionalAssets: result => this.publish(result, true),
      onHmrUpdates: (result) => {
        if (!this.started || this.engine !== engine) {
          return
        }
        const receipt = this.capturePublication()
        // 拉取由上一次消费后的客户端状态决定；原生回调只入队，不能等待自己的 FullReload 事务。
        this.updateTask = this.updateTask.then(async () => {
          await this.outputTask
          if (result instanceof Error) {
            this.failure = result
            this.finishPublication(receipt)
            return
          }
          const update = result.update
          if (update.type === 'Changed') {
            const patchDelivery = this.trace.begin('patch-delivery')
            try {
              const codes = await this.runtime.apply(update, query => engine.renderPatch(query))
              for (const code of codes) {
                this.measurements.patch(code)
              }
              this.consumed.consume(() => this.runtime.observe(true), this.outputTask)
              this.trace.record('patch-consumed', { generation: update.gen })
              this.trace.end(patchDelivery, 'completed')
            }
            catch (error) {
              this.trace.end(patchDelivery, 'failed')
              throw error
            }
          }
          else if (update.type === 'FullReload') {
            await this.rebuild(engine)
            return
          }
          await this.outputTask
          this.failure = undefined
          this.finishPublication(receipt)
        })
        // 中间保存可能仍在等待首次消费，尚未进入最终的 completion 屏障。
        void this.updateTask.catch(error => this.publicationFailure.abort(error))
      },
    })
    this.engine = engine
    // 启动失败需打断当前观测；首轮输入的可见性仍以实际发布为准。
    this.engineRun = engine.run()
    void this.engineRun.catch(error => this.publicationFailure.abort(error))
  }

  private async rebuild(engine: DevEngine) {
    try {
      await this.publication.rebuild(engine, 5_000)
    }
    catch (error) {
      // onOutput 已确认本轮成功或诊断；源错误可在后续保存时恢复，不应使拉取队列永久失败。
      if (error !== this.failure) {
        throw error
      }
    }
  }

  private publish(result: Error | RolldownOutput, additional = false) {
    const receipt = this.capturePublication()
    if (result instanceof Error) {
      this.failure = result
      this.finishPublication(receipt)
      return this.publication.publish(additional ? 'additional' : 'full', () => {
        throw result
      })
    }
    const previous = this.outputTask
    this.outputTask = this.publication.publish(additional ? 'additional' : 'full', async () => {
      await previous
      await writeStatefulHmrOutput(this.outDir, result.output)
      this.measurements.publish(result.output)
      if (!additional) {
        this.entries = Object.fromEntries(result.output.flatMap(item => item.type === 'chunk' && item.isEntry
          ? [[item.fileName, item.facadeModuleId && toStableModuleId(item.facadeModuleId, this.root)]]
          : []))
        await this.runtime.load(this.outDir)
        this.consumed.consume(() => this.runtime.observe(true), this.outputTask)
        this.failure = undefined
        this.finishPublication(receipt)
      }
    })
    void this.outputTask.catch(error => this.publicationFailure.abort(error))
    return this.outputTask
  }

  private async settlePublications() {
    for (;;) {
      const updates = this.updateTask
      await updates
      const output = this.outputTask
      await output
      if (updates === this.updateTask && output === this.outputTask) {
        return
      }
    }
  }

  observeSession() {
    return { watchers: this.watcher ? 1 : 0, engines: this.engine ? 1 : 0 }
  }

  diagnostics() {
    return this.trace.snapshot()
  }

  waitForPublication(predicate: (observation: ReturnType<PublishedRuntime['observe']>) => boolean, signal: AbortSignal) {
    this.trace.record('intermediate-publication')
    return this.consumed.waitFor(predicate, async () => {
      let publicationWait = this.trace.begin(this.engine ? 'native-build-finish' : 'output-persistence')
      try {
        if (this.engine) {
          await this.engine.ensureCurrentBuildFinish()
          this.trace.end(publicationWait, 'completed')
          publicationWait = this.trace.begin('native-bundle-state')
          await this.engine.getBundleState()
          this.trace.end(publicationWait, 'completed')
          publicationWait = this.trace.begin('output-persistence')
        }
        await this.settlePublications()
        this.trace.end(publicationWait, 'completed')
      }
      catch (error) {
        this.trace.end(publicationWait, 'failed')
        throw error
      }
    }, AbortSignal.any([signal, this.publicationFailure.signal]), phase => this.trace.record('intermediate-wait', { phase }))
  }

  async close() {
    this.started = false
    try {
      await this.updateTask
    }
    finally {
      try {
        await this.watcher?.close()
        await this.engine?.close()
        await this.engineRun
      }
      finally {
        this.watcher = undefined
        this.engine = undefined
        this.engineRun = undefined
        await this.outputTask
      }
    }
  }
}
