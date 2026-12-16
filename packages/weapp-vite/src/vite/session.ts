import type { InlineConfig, ViteDevServer } from 'vite'
import type { HmrRuntimeSession } from '../runtime/hmrRuntimeSession'
import { attachDevModuleGraphHost } from '../moduleGraph/host'
import { clearUniAppCompatibilitySession } from '../plugins/uniApp/cache'
import { getInitialBuildInputObservation } from '../runtime/buildPlugin/initialBuildChanges'
import { linkClassicSettlement } from '../runtime/buildPlugin/settlement'
import { checkAppWorkersOptions } from '../runtime/buildPlugin/workers'
import { prepareClassicIdeConfig } from '../runtime/classicIdeConfig/prepare'
import { CompilerSession } from '../runtime/compilerSession'
import { findSkylineRendererFiles, resolveHmrRuntimeDecision } from '../runtime/hmrRuntime'
import { getHmrRuntimeCapabilityFallback } from '../runtime/hmrRuntimeCapabilities'
import { attachHmrRuntimeSession, createHmrRuntimeSession } from '../runtime/hmrRuntimeSession'
import { createSharedBuildConfig } from '../runtime/sharedBuildConfig'
import { attachStatefulHmrHost, createStatefulHmrHostPlugins, getStatefulHmrHost } from '../runtime/statefulHmr/hostPlugins'
import { prepareStatefulClassicHandoff } from '../runtime/statefulHmr/session'
import { buildStatefulHmrSnapshot, prepareStatefulHmrSnapshot } from '../runtime/statefulHmr/snapshotBuild'
import { clearStatefulHmrSnapshot, offerStatefulHmrSnapshot, StatefulHmrSnapshotHandoff } from '../runtime/statefulHmr/snapshotHandoff'
import { assertPatchRenderer, loadViteRolldown } from '../runtime/statefulHmr/viteDevEngine'
import { syncManagedTsconfigFiles } from '../runtime/tsconfigSupport'
import { createBuildWatchFilter } from '../runtime/watch/buildWatch'
import { addHostWatchTargets } from '../runtime/watch/nativeWatch'
import { createDevConfigWatchFiles } from '../runtime/watch/options'
import { createViteInputRegistration } from '../runtime/watch/viteRegistration'
import { resolveRealpath } from '../utils/realpathScope'

const runtimeOwners = new WeakMap<HmrRuntimeSession, WeappBuildSession>()

/** 标准插件的目标校验和依赖准备，共享底层编译会话生命周期。 */
export class WeappBuildSession extends CompilerSession {
  private validating?: Promise<void>
  private hostClosing?: Promise<void>
  private terminalClosing?: Promise<void>
  private inputRegistration?: ReturnType<typeof createViteInputRegistration>
  private onHostControlReady?: () => void
  isWeb = false
  statefulController?: ReturnType<typeof createStatefulHmrHostPlugins>

  constructor(readonly hmrRuntimeSession = createHmrRuntimeSession()) {
    super()
    runtimeOwners.set(hmrRuntimeSession, this)
    this.onClose(attachHmrRuntimeSession(this.context, hmrRuntimeSession))
    this.onClose(() => clearStatefulHmrSnapshot(this.context))
  }

  async prepare(config: InlineConfig, cwd: string, mode: string, isDev = false): Promise<InlineConfig> {
    // 与 Vite 的根目录解析一致，扫描和侧车监听不能继续持有另一条目录身份。
    if (!config.resolve?.preserveSymlinks) {
      try {
        cwd = resolveRealpath(cwd)
      }
      catch {
        // 与宿主一致：不存在或不可解析的路径由后续配置/构建给出原有诊断。
      }
    }
    this.isWeb = config.weapp?.platform === 'web'
    await this.initialize({
      cwd,
      mode,
      isDev,
      emitDefaultAutoImportOutputs: false,
      hostConfig: { config: { ...config, root: cwd } },
      cliPlatform: this.isWeb ? 'web' : undefined,
      syncSupportFiles: false,
      preloadAppEntry: false,
    })
    const service = this.context.configService
    if (this.isWeb) {
      const merged = service.mergeWeb()
      if (!merged) {
        throw new Error('[weapp-vite] Web 目标不能禁用 weapp.web。')
      }
      return merged
    }
    await prepareClassicIdeConfig(this.context)
    if (isDev && this.hmrRuntimeSession.resolve(resolveHmrRuntimeDecision({
      platform: service.platform,
      configured: service.weappViteConfig.hmr?.runtime,
      compileHotReLoad: service.projectPrivateConfig.setting?.compileHotReLoad,
    })).runtime === 'stateful-experimental') {
      if (service.platform !== 'weapp') {
        this.hmrRuntimeSession.requestClassic({ code: 'platform', message: '当前小程序平台不支持状态保持热更新。' })
      }
      else {
        await this.run(async () => {
          try {
            // 在 Vite 创建 bundled-development 宿主前确定首构能力；产物仍为 write:false。
            // 完整输入版本在编译前捕获，只有编译后及正式接管时均未漂移才复用。
            const snapshot = prepareStatefulHmrSnapshot(await buildStatefulHmrSnapshot(service.loadOptions, undefined, this.context, undefined, []))
            const skylineFiles = findSkylineRendererFiles(snapshot.output)
            if (skylineFiles.length) {
              this.hmrRuntimeSession.requestClassic({ code: 'skyline', message: '微信 Skyline 暂不支持状态保持 HMR。', files: skylineFiles })
              return
            }
            // 保留编译器与 Skyline 的精确回退原因，且不让旧协议宿主启动 bundledDev。
            const { DevEngine } = await loadViteRolldown()
            assertPatchRenderer(DevEngine?.prototype)
            await offerStatefulHmrSnapshot(this.context, new StatefulHmrSnapshotHandoff(snapshot, snapshot.inputs))
            this.statefulController = createStatefulHmrHostPlugins(this.context)
          }
          catch (error) {
            const fallback = getHmrRuntimeCapabilityFallback(error)
            if (!fallback) {
              throw error
            }
            this.hmrRuntimeSession.requestClassic(fallback)
          }
        })
      }
    }
    const merged = this.context.configService.merge(undefined, createSharedBuildConfig(this.context.configService, this.context.scanService))
    return merged
  }

  /** 只关闭本代资源；宿主负责在原生 watcher 和服务器均退出后恢复 IDE 设置。 */
  closeHostGeneration(reason: 'restart' | 'close'): Promise<void> {
    if (!this.hostClosing) {
      this.inputRegistration?.cancel()
      if (reason === 'restart' && this.hmrRuntimeSession.fallback) {
        prepareStatefulClassicHandoff(this.context)
      }
      this.hostClosing = super.close()
    }
    return this.hostClosing
  }

  /** 无宿主的构建或首次配置失败可直接释放，已绑定宿主必须走其关闭门禁。 */
  override close(reason: 'restart' | 'close' = 'close'): Promise<void> {
    if (reason === 'restart') {
      return this.closeHostGeneration(reason)
    }
    return this.terminalClosing ??= (async () => {
      try {
        await this.closeHostGeneration(reason)
        await this.releaseClassicIdeConfig()
      }
      finally {
        if (runtimeOwners.get(this.hmrRuntimeSession) === this) {
          clearUniAppCompatibilitySession(this.hmrRuntimeSession)
        }
      }
    })()
  }

  /** 只释放仍未被替换宿主接管的 owner，初始化失败和遗弃交接使用同一关闭门禁。 */
  async releaseClassicIdeConfig(): Promise<void> {
    try {
      await super.close()
      if (runtimeOwners.get(this.hmrRuntimeSession) === this) {
        this.hmrRuntimeSession.sourcePublication.close()
        await this.hmrRuntimeSession.classicIdeConfig.close()
      }
    }
    finally {
      if (runtimeOwners.get(this.hmrRuntimeSession) === this) {
        clearUniAppCompatibilitySession(this.hmrRuntimeSession)
      }
    }
  }

  /** 原生宿主链已完全退出后，连同尚未绑定宿主的失败替换代一起释放。 */
  async releaseHostClassicIdeConfig(): Promise<void> {
    const current = runtimeOwners.get(this.hmrRuntimeSession)
    try {
      await current?.closeHostGeneration('close')
      this.hmrRuntimeSession.sourcePublication.close()
      await this.hmrRuntimeSession.classicIdeConfig.close()
    }
    finally {
      if (runtimeOwners.get(this.hmrRuntimeSession) === current) {
        clearUniAppCompatibilitySession(this.hmrRuntimeSession)
      }
    }
  }

  validateEntries(): Promise<void> {
    if (this.validating && !this.isClosing) {
      return this.validating
    }
    if (this.state !== 'ready' && this.state !== 'building') {
      return Promise.reject(new Error(`[weapp-vite] 无法从 ${this.state} 状态开始构建。`))
    }
    return this.validating = this.run(async () => {
      if (!this.isWeb && !this.context.configService.weappLibConfig?.enabled) {
        const app = await this.context.scanService.loadAppEntry()
        checkAppWorkersOptions('app', this.context.configService, app)
      }
      if (this.isClosing) {
        throw new Error('[weapp-vite] 构建会话已关闭。')
      }
      // 仅在真实构建开始后生成支持文件，保证干净安装可构建且配置检查无落盘副作用。
      await syncManagedTsconfigFiles(this.context)
      if (this.isClosing) {
        throw new Error('[weapp-vite] 构建会话已关闭。')
      }
      this.state = 'building'
    }).catch((error) => {
      getInitialBuildInputObservation(this.context.configService)?.close()
      throw error
    }).finally(() => {
      this.validating = undefined
    })
  }

  async startDev(server: ViteDevServer) {
    if (this.isClosing) {
      throw new Error('[weapp-vite] 已关闭的会话不能启动开发宿主。')
    }
    const configService = this.context.configService
    const buildWatchFilter = createBuildWatchFilter({
      ...configService.inlineConfig.build?.watch,
      preserveSymlinks: configService.inlineConfig.resolve?.preserveSymlinks,
    }, configService.cwd, () => createDevConfigWatchFiles(configService))
    addHostWatchTargets(server, buildWatchFilter.targets)
    const registration = createViteInputRegistration(server, [
      this.isWeb ? server.config.root : configService.absoluteSrcRoot,
      ...buildWatchFilter.targets,
    ])
    this.inputRegistration = registration
    this.onClose(() => {
      if (this.inputRegistration === registration) {
        this.inputRegistration = undefined
      }
      return registration.close()
    })
    const registered = await this.run(() => registration.ready)
    if (registered === 'closed' || this.isClosing) {
      return
    }
    if (registered === 'disabled') {
      server.config.logger.warn('[weapp-vite] 检测到 server.watch 已设为 null，源码文件监听已禁用，保存更改将不会触发自动重建。')
    }
    if (this.isWeb) {
      await this.run(() => syncManagedTsconfigFiles(this.context))
      this.state = 'watching'
      return
    }
    let started = false
    let successful = false
    let reportedReady = false
    let controlReady = !this.statefulController
    const reportReady = () => {
      if (started && successful && controlReady && !reportedReady && !this.isClosing) {
        if (this.statefulController && this.hmrRuntimeSession.phase === 'switching') {
          return
        }
        reportedReady = true
        if (!this.statefulController) {
          this.hmrRuntimeSession.markClassic()
        }
        server.config.logger.info(`[weapp-vite] 小程序开发产物已就绪 (${this.statefulController ? 'stateful-experimental' : 'classic'})`)
      }
    }
    if (this.statefulController) {
      this.onClose(attachStatefulHmrHost(this.context, { server, controller: this.statefulController }))
      this.onHostControlReady = () => {
        controlReady = true
        reportReady()
      }
      this.onClose(() => {
        this.onHostControlReady = undefined
      })
    }
    else {
      this.onClose(linkClassicSettlement(this.context, server))
    }
    this.onClose(attachDevModuleGraphHost(this.context, server, (result) => {
      successful = result
      reportReady()
    }))
    this.onClose(() => this.context.watcherService.closeAll())
    await this.validateEntries()
    await this.run(() => this.context.buildService.build({}))
    if (!this.isClosing) {
      this.state = 'watching'
      if (this.statefulController) {
        successful = true
      }
      started = true
      reportReady()
    }
  }

  async refreshHostControl() {
    await getStatefulHmrHost(this.context)?.refreshControl?.()
    // 原生 listen 后才有最终端口；该轮写出完成前不能宣布控制文件可供消费者读取。
    this.onHostControlReady?.()
  }
}
