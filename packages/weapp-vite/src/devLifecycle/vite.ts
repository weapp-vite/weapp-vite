import type { InlineConfig, Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import type { DevServerCloseRecord } from './server'
import { existsSync, unwatchFile, watchFile } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { createServer, mergeConfig, resolveConfig } from 'vite'
import { addHostWatchTargets } from '../runtime/watch/nativeWatch'
import { deduplicateCleanupErrors } from '../runtime/watcher/cleanupErrors'
import { getDevServerCloseRecord } from './server'
import { getDevShutdownScope } from './shutdown'

/** Vite 8.4.6 运行时仍保留的内部插件补丁参数，供宿主生命周期 gate 在 hook 缓存创建前接入。 */
type ResolveConfigWithPluginPatcher = (
  inlineConfig: InlineConfig,
  command: 'build' | 'serve',
  defaultMode?: string,
  defaultNodeEnv?: string,
  isPreview?: boolean,
  patchConfig?: (config: ResolvedConfig) => void,
  patchPlugins?: (resolvedPlugins: Plugin[]) => void,
) => Promise<ResolvedConfig>

interface OwnedGeneration {
  record: DevServerCloseRecord
  release: () => void
}

function throwCleanupErrors(errors: unknown[]) {
  const unique = deduplicateCleanupErrors(errors)
  if (unique.length) {
    throw unique.length === 1 ? unique[0] : new AggregateError(unique, 'Vite acquisition and cleanup failed', { cause: unique[0] })
  }
}

async function resolveOwnedConfig(config: InlineConfig, gatePlugin: Plugin) {
  // Vite 的运行时签名仍提供内部 patchPlugins 参数，但 8.4.6 的生成声明按 @internal 将其省略。
  // 在调用边界执行断言，避免测试替身在导入阶段因未提供该导出而提前失败。
  const resolveConfigWithPluginPatcher = resolveConfig as ResolveConfigWithPluginPatcher
  return await resolveConfigWithPluginPatcher(config, 'serve', undefined, undefined, undefined, undefined, (plugins) => {
    // 在 Vite 创建 hook 排序缓存前插入，首次启动与每次原生重启使用同一规则。
    plugins.unshift(gatePlugin)
  })
}

const ENV_WATCH_DISPOSE = Symbol('weapp-vite:env-watch-dispose')

/** 缺失 env 文件也由宿主 watcher 观察；add/unlink 通过 Vite restart 完成重载。 */
function installEnvWatch(server: ViteDevServer) {
  const current = (server as ViteDevServer & { [ENV_WATCH_DISPOSE]?: () => void })[ENV_WATCH_DISPOSE]
  current?.()
  const config = server.config as ViteDevServer['config'] | undefined
  const watcher = server.watcher as (ViteDevServer['watcher'] & { add?: (...args: never[]) => unknown }) | undefined
  if (!config?.server?.watch || config.envDir === false || !watcher || typeof watcher.add !== 'function') {
    return
  }
  const directory = path.resolve(config.envDir ?? config.root)
  const mode = config.mode
  const files = ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`].map(file => path.join(directory, file))
  // Vite 已递归观察项目根；重复 add 根目录会重置宿主 watcher 的轮询基线，吞掉紧随其后的保存。
  const configRoot = path.resolve(config.root)
  const relative = path.relative(configRoot, directory)
  const insideRoot = relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  const missingEnvFileWatchers = new Map<string, () => void>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const scheduleRestart = () => {
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = undefined
      void server.restart().catch(() => {})
    }, 30)
  }
  const watchForMissingEnvFiles = () => {
    for (const file of files) {
      if (existsSync(file)) {
        continue
      }
      const onFileCreated = () => {
        if (!missingEnvFileWatchers.has(file) || !existsSync(file)) {
          return
        }
        unwatchFile(file, onFileCreated)
        missingEnvFileWatchers.delete(file)
        scheduleRestart()
      }
      missingEnvFileWatchers.set(file, onFileCreated)
      watchFile(file, { interval: 100, persistent: false }, onFileCreated)
      // The env file may appear between the initial stat and watchFile registration.
      onFileCreated()
    }
  }
  if (!insideRoot && existsSync(directory)) {
    addHostWatchTargets(server, [directory, ...files])
  }
  else {
    addHostWatchTargets(server, files)
  }
  if (!existsSync(directory)) {
    watchForMissingEnvFiles()
  }
  const changed = (file: string) => {
    const resolved = path.resolve(watcher.options?.cwd ?? config.root, file)
    return files.some(candidate => path.resolve(candidate) === resolved)
  }
  const onAdd = (file: string) => {
    if (!changed(file)) {
      return
    }
    scheduleRestart()
  }
  const onUnlink = onAdd
  watcher.on('add', onAdd)
  watcher.on('unlink', onUnlink)
  let disposed = false
  const dispose = () => {
    if (disposed) {
      return
    }
    disposed = true
    if (timer) {
      clearTimeout(timer)
      timer = undefined
    }
    watcher.off('add', onAdd)
    watcher.off('unlink', onUnlink)
    for (const [file, onFileCreated] of missingEnvFileWatchers) {
      unwatchFile(file, onFileCreated)
    }
    missingEnvFileWatchers.clear()
  }
  const closeWatcher = watcher.close.bind(watcher)
  watcher.close = async () => {
    dispose()
    await closeWatcher()
  }
  ;(server as ViteDevServer & { [ENV_WATCH_DISPOSE]?: () => void })[ENV_WATCH_DISPOSE] = dispose
}

/** 启动屏障的失败上限；正常启动会在首轮登记完成后立即通过。 */
const HOST_WATCHER_STARTUP_TIMEOUT_MS = 30_000
/** Vite 8 内置 Chokidar 对同一路径 change 事件的节流窗口。 */
const HOST_WATCHER_CHANGE_THROTTLE_MS = 50
/** 启动屏障在宿主窗口结束后保留的调度余量。 */
const HOST_WATCHER_SETTLE_PADDING_MS = 20

/** 等待宿主 watcher 完成首轮登记和轮询事件窗口，避免返回后立即保存丢失。 */
export async function waitForHostWatcherStartup(server: ViteDevServer) {
  const config = server.config as ViteDevServer['config'] | undefined
  const watch = config?.server?.watch
  const watcher = server.watcher as (ViteDevServer['watcher'] & { getWatched?: () => Record<string, string[]> }) | undefined
  if (!watch || !watcher || typeof watcher.getWatched !== 'function') {
    return
  }
  const root = config!.root
  const cwd = watcher.options?.cwd ?? root
  // Vite 8 的宿主 Chokidar 在首轮扫描期间就会登记空目录；必须等待 ready 才是完整基线。
  const host = watcher as typeof watcher & { _readyEmitted?: boolean }
  const watchedRoot = () => {
    try {
      return Object.keys(watcher.getWatched()).some((directory) => {
        const relative = path.relative(root, path.resolve(cwd, directory))
        return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
      })
    }
    catch {
      return false
    }
  }
  const ready = () => typeof host._readyEmitted === 'boolean' ? host._readyEmitted : watchedRoot()
  const deadline = Date.now() + HOST_WATCHER_STARTUP_TIMEOUT_MS
  while (!ready()) {
    if (Date.now() >= deadline) {
      // 静默继续会让调用方在基线缺失时返回，重新引入本 PR 要消除的启动保存竞态。
      throw new Error(`[weapp-vite] 宿主 watcher 在 ${HOST_WATCHER_STARTUP_TIMEOUT_MS / 1000} 秒内未完成首轮文件登记，开发产物尚未就绪。`)
    }
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  const watcherOptions = watcher.options as typeof watcher.options & {
    usePolling?: boolean
    interval?: number
    awaitWriteFinish?: false | { stabilityThreshold?: number, pollInterval?: number }
  }
  const polling = watcherOptions.usePolling
    ?? (typeof watch === 'object' && watch.usePolling === true)
  if (polling) {
    // Chokidar ready 只代表已注册 watchFile。先让同一 libuv 文件队列处理首轮 stat，
    // 避免线程池拥塞时，整个稳定窗口在首次采样开始前就已耗尽。
    await stat(root)
    // 使用 Vite 实际解析后的选项。首轮扫描结束后，轮询采样、Chokidar change 节流和写入稳定窗口仍可能在事件队列中。
    const interval = typeof watcherOptions.interval === 'number' && Number.isFinite(watcherOptions.interval)
      ? watcherOptions.interval
      : typeof watch === 'object' && typeof watch.interval === 'number' && Number.isFinite(watch.interval)
        ? watch.interval
        : 100
    const awaitWriteFinish = watcherOptions.awaitWriteFinish
      ?? (typeof watch === 'object' && watch.awaitWriteFinish && typeof watch.awaitWriteFinish === 'object'
        ? watch.awaitWriteFinish
        : undefined)
    const writeFinishWindow = awaitWriteFinish && typeof awaitWriteFinish === 'object'
      ? (typeof awaitWriteFinish.stabilityThreshold === 'number' && Number.isFinite(awaitWriteFinish.stabilityThreshold)
          ? awaitWriteFinish.stabilityThreshold
          : 2_000)
        + (typeof awaitWriteFinish.pollInterval === 'number' && Number.isFinite(awaitWriteFinish.pollInterval)
          ? awaitWriteFinish.pollInterval
          : 100)
      : 0
    const settleWindow = Math.max(interval, HOST_WATCHER_CHANGE_THROTTLE_MS, writeFinishWindow)
    await new Promise(resolve => setTimeout(resolve, settleWindow + HOST_WATCHER_SETTLE_PADDING_MS))
  }
}

/** 产品自有 Vite 宿主只保留关闭与重启归属；watcher 由 Vite 自身创建。 */
export async function createDevViteServer(inlineConfig: InlineConfig): Promise<ViteDevServer> {
  const scope = getDevShutdownScope()
  const run = <T>(phase: 'startup' | 'restart' | 'cleanup', action: () => T | Promise<T>) => scope ? scope.run(phase, action) : Promise.resolve().then(action)
  const generations = new Set<OwnedGeneration>()
  const retire = (generation: OwnedGeneration) => {
    generation.release()
    generations.delete(generation)
  }
  const closeGeneration = async (generation: OwnedGeneration) => {
    await generation.record.close()
    retire(generation)
  }
  const closeGenerations = async (targets: OwnedGeneration[]) => {
    const results = await Promise.allSettled(targets.map(closeGeneration))
    return results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
  }
  const gatePlugin: Plugin = {
    name: 'weapp-vite:dev-shutdown',
    configureServer: {
      order: 'pre',
      async handler(server) {
        const record = getDevServerCloseRecord(server)
        const generation: OwnedGeneration = { record, release: () => {} }
        if (scope) {
          record.gate = closeLocal => scope.stopping && !scope.isInternalOperation()
            ? scope.done
            : scope.run('cleanup', closeLocal)
        }
        generation.release = scope?.own(() => closeGeneration(generation)) ?? (() => {})
        generations.add(generation)
        installEnvWatch(server)

        const nativeRestart = server.restart.bind(server)
        let restarting: Promise<void> | undefined
        server.restart = force => restarting ??= run('restart', async () => {
          if (scope?.stopping) {
            return
          }
          const previousConfig = server.config
          const previousGeneration = getDevServerCloseRecord(server)
          const existing = new Set(generations)
          // 每代重新读取用户配置及依赖；不能让文件配置中的 pre hook 抢在退出 gate 前。
          const nextConfig = force
            ? mergeConfig(previousConfig.inlineConfig, { forceOptimizeDeps: true })
            : previousConfig.inlineConfig
          const resolved = await resolveOwnedConfig(nextConfig, gatePlugin)
          // 此槽位的类型仍是 InlineConfig，但 Vite 的创建入口明确接受 ResolvedConfig。
          const restartConfig = { ...previousConfig, inlineConfig: resolved as unknown as InlineConfig }
          server.config = restartConfig
          const errors: unknown[] = []
          try {
            // Vite 支持 ResolvedConfig；原生重启仍负责环境交接与服务器对象替换。
            await nativeRestart(force)
          }
          catch (error) {
            errors.push(error)
          }
          finally {
            if (server.config === restartConfig) {
              server.config = previousConfig
            }
            const active = getDevServerCloseRecord(server)
            if (active !== previousGeneration) {
              // 交接后旧 native close 已指向新宿主；旧代已由 Vite 关闭，只注销其归属。
              for (const previous of existing) {
                retire(previous)
              }
            }
            // Vite 会记录并吞掉 replacement 初始化错误，这些未接管的代仍由我们释放。
            const abandoned = [...generations].filter(current => !existing.has(current) && current.record !== active)
            const cleanupErrors = await closeGenerations(abandoned)
            if (!errors.length && abandoned.length && scope?.stopping) {
              errors.push(new Error('Vite replacement server initialization failed during development shutdown'))
            }
            errors.push(...cleanupErrors)
          }
          installEnvWatch(server)
          try {
            // 原生重启会替换宿主 watcher；与首次启动一样，必须等新代登记和轮询基线完成后再交付控制权，
            // 否则重启返回后立即保存会落入这代 watcher 的初扫窗口而丢失。
            await waitForHostWatcherStartup(server)
          }
          catch (error) {
            errors.push(error)
          }
          throwCleanupErrors(errors)
        }).finally(() => {
          restarting = undefined
        })
      },
    },
  }

  return run('startup', async () => {
    try {
      const server = await createServer(await resolveOwnedConfig(inlineConfig, gatePlugin))
      await waitForHostWatcherStartup(server)
      return server
    }
    catch (error) {
      const errors = [...new Set([error, ...await closeGenerations([...generations])])]
      throwCleanupErrors(errors)
      throw error
    }
  })
}
