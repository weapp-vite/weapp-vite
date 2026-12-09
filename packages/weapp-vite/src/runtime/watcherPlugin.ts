import type { Plugin } from 'vite'
import type { MutableCompilerContext } from '../context'
import type { SidecarWatcher, WatcherInstance } from './watcher/types'
import { AsyncLocalStorage } from 'node:async_hooks'
import { logger } from '../context/shared'
import { clearWxmlDependencies } from '../wxml/processing/dependencies'
import { clearIndependentWatchFiles } from './buildPlugin/independentWatch'
import { deduplicateCleanupErrors } from './watcher/cleanupErrors'
import { closeWatcherControllerResources, getRegisteredWatcherServiceControllers } from './watcher/controllerClose'

export type { WatcherInstance } from './watcher/types'

export interface WatcherService {
  rollupWatcherMap: Map<string, WatcherInstance>
  sidecarWatcherMap: Map<string, SidecarWatcher>
  getRollupWatcher: (root?: string) => WatcherInstance | undefined
  setRollupWatcher: (watcher: WatcherInstance, root?: string) => void
  close: (root?: string) => void
  closeAll: () => void | Promise<void>
}

interface WatcherResourceOwner {
  count: number
  cleanup: Set<() => void | Promise<void>>
}

interface WatcherServiceDrain {
  task: Promise<void>
}

interface WatcherCloseOperation {
  service: WatcherService
  drain: WatcherServiceDrain
  active: boolean
}

export interface WatcherServiceLease {
  (): Promise<void>
  releaseResources: () => Promise<void>
}

const resourceOwners = new WeakMap<WatcherService, WatcherResourceOwner>()
const serviceDrains = new WeakMap<WatcherService, WatcherServiceDrain>()
const drainCleanups = new WeakMap<WatcherService, Set<() => void>>()
const watcherCloseOperations = new AsyncLocalStorage<WatcherCloseOperation>()
const closingServices = new WeakSet<WatcherService>()

/** 配置重启和外部资源关闭需要在 watcher drain 开始时停止排队新的工作。 */
export function isWatcherServiceClosing(service: WatcherService | undefined) {
  return service ? closingServices.has(service) : false
}

/** 完整 drain 停下全部监听器后同步终结交付归属，不在此启动新的异步资源。 */
export function onWatcherServiceDrained(service: WatcherService, cleanup: () => void) {
  const callbacks = drainCleanups.get(service) ?? new Set<() => void>()
  callbacks.add(cleanup)
  drainCleanups.set(service, callbacks)
  return () => {
    callbacks.delete(cleanup)
    if (!callbacks.size && drainCleanups.get(service) === callbacks) {
      drainCleanups.delete(service)
    }
  }
}

async function settleControllerResources(tasks: Promise<void>[]): Promise<void> {
  const results = await Promise.allSettled(tasks)
  const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
  if (errors.length) {
    throw new AggregateError(errors, 'Development controller resource cleanup failed')
  }
}

/** 将可复用构建资源交给现有控制器释放；没有控制器时由调用方立即释放。 */
export function deferWatcherResourceCleanup(service: WatcherService | undefined, cleanup: () => void | Promise<void>): boolean {
  const owner = service && resourceOwners.get(service)
  if (!owner) {
    return false
  }
  owner.cleanup.add(cleanup)
  return true
}

/** 为长期运行的控制器保留共享资源，最后一个控制器退出时统一释放。 */
export function retainWatcherService(service: WatcherService): WatcherServiceLease {
  const owner = resourceOwners.get(service) ?? { count: 0, cleanup: new Set<() => void | Promise<void>>() }
  owner.count += 1
  resourceOwners.set(service, owner)
  let resources: Promise<void> | undefined
  let releasing: Promise<void> | undefined
  let finalOwner = false
  const releaseResources = () => {
    if (!resources) {
      // 先发布子任务，控制器在 closeAll 内同步重入同一 release 时只等待资源本身。
      const released = Promise.withResolvers<void>()
      resources = released.promise
      owner.count -= 1
      finalOwner = owner.count === 0
      if (finalOwner) {
        resourceOwners.delete(service)
        const cleanup = [...owner.cleanup]
        owner.cleanup.clear()
        void settleControllerResources(cleanup.map(async close => await close())).then(released.resolve, released.reject)
      }
      else {
        released.resolve()
      }
    }
    return resources
  }
  const release = () => {
    const resources = releaseResources()
    const drain = serviceDrains.get(service)
    const operation = watcherCloseOperations.getStore()
    // 只有父 drain 正在等待的本服务控制器可以省去反向 join；外部调用仍等待完整关闭结果。
    if (operation?.active && operation.service === service && operation.drain === drain) {
      return resources
    }
    if (releasing) {
      return releasing
    }
    if (!finalOwner && !drain) {
      return resources
    }
    return releasing ??= settleControllerResources([
      resources,
      (async () => await service.closeAll())(),
    ])
  }
  return Object.assign(release, { releaseResources })
}

async function closeDetached(service: WatcherService, watcher: WatcherInstance) {
  try {
    await closeWatcherControllerResources(service, watcher)
  }
  catch (error) {
    logger.warn('[weapp-vite] 关闭监听器失败：', error)
  }
}

function createWatcherService(ctx: MutableCompilerContext): WatcherService {
  const { rollupWatcherMap, sidecarWatcherMap } = ctx.runtimeState.watcher
  let closeAllTask: Promise<void> | undefined

  const service: WatcherService = {
    rollupWatcherMap,
    sidecarWatcherMap,
    getRollupWatcher(root: string = '/') {
      return rollupWatcherMap.get(root)
    },
    setRollupWatcher(watcher: WatcherInstance, root: string = '/') {
      const oldWatcher = rollupWatcherMap.get(root)
      if (oldWatcher) {
        void closeDetached(service, oldWatcher)
      }
      rollupWatcherMap.set(root, watcher)
    },
    closeAll() {
      const activeDrain = serviceDrains.get(service)
      if (activeDrain) {
        return activeDrain.task
      }
      // 配置重启的新代可以只登记独立依赖；空 watcher 图不代表旧 drain 已释放这些资源。
      const independent = ctx.runtimeState.build.independent
      if (closeAllTask && !rollupWatcherMap.size && !sidecarWatcherMap.size && !getRegisteredWatcherServiceControllers(service).length && !independent.watchFiles.size && !independent.watchListeners.size && !drainCleanups.get(service)?.size) {
        return closeAllTask
      }
      closingServices.add(service)
      const previous = closeAllTask
      const completed = Promise.withResolvers<void>()
      const drain: WatcherServiceDrain = { task: completed.promise }
      // 必须先发布完整任务和归属，再调用可能同步释放最后 owner 的 watcher.close。
      closeAllTask = drain.task
      serviceDrains.set(service, drain)
      const closeWatchers = () => {
        const registered = getRegisteredWatcherServiceControllers(service)
        const controllers = [...new Set([...rollupWatcherMap.values(), ...registered])]
        const sidecars = [...sidecarWatcherMap.values()]
        // 常驻 classic 控制器的在途快照仍可能消费自动导入等共享 sidecar。
        // 先启动完整 drain，但保留这批资源直到控制器完成本代释放；无 lease 的普通资源仍可并行关闭。
        const retainsBuildResources = resourceOwners.has(service) || registered.length > 0
        rollupWatcherMap.clear()
        sidecarWatcherMap.clear()
        const close = (watcher: WatcherInstance, ready?: Promise<void>) => {
          const operation: WatcherCloseOperation = { service, drain, active: true }
          return watcherCloseOperations.run(operation, async () => {
            try {
              if (ready) {
                await ready
              }
              await closeWatcherControllerResources(service, watcher)
            }
            finally {
              operation.active = false
            }
          })
        }
        const controllerTasks = controllers.map(watcher => close(watcher))
        const controllersFinished = retainsBuildResources && controllerTasks.length
          ? Promise.allSettled(controllerTasks).then(() => {})
          : undefined
        return [...controllerTasks, ...sidecars.map(watcher => close(watcher, controllersFinished))]
      }
      const tasks = closeWatchers()
      if (previous) {
        tasks.unshift(previous)
      }
      if (ctx.webService) {
        tasks.push((async () => await ctx.webService!.close())())
      }
      // 一个关闭失败不能中断其余资源回收；快照退出需等全部监听器停止。
      void (async () => {
        try {
          const errors = new Set<unknown>()
          let pending = tasks
          do {
            const results = await Promise.allSettled(pending)
            for (const result of results) {
              if (result.status === 'rejected') {
                errors.add(result.reason)
              }
            }
            // 关闭期间接管的新 watcher 也由当前 drain 释放，公共调用共用同一完整结果。
            pending = closeWatchers()
          } while (pending.length)
          clearWxmlDependencies(ctx)
          clearIndependentWatchFiles(ctx.runtimeState.build.independent.watchFiles)
          ctx.runtimeState.build.independent.watchListeners.clear()
          const callbacks = drainCleanups.get(service)
          drainCleanups.delete(service)
          for (const cleanup of callbacks ?? []) {
            try {
              cleanup()
            }
            catch (error) {
              errors.add(error)
            }
          }
          if (errors.size) {
            const failures = deduplicateCleanupErrors(errors)
            throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Watcher service cleanup failed', { cause: failures[0] })
          }
          // 空图确认与结束归属必须在同一微任务，随后注册的 watcher 才能取得新的关闭代次。
          serviceDrains.delete(service)
          completed.resolve()
        }
        catch (error) {
          serviceDrains.delete(service)
          completed.reject(error)
        }
      })()
      return closeAllTask
    },
    close(root: string = '/') {
      const watcher = rollupWatcherMap.get(root)
      if (watcher) {
        void closeDetached(service, watcher)
        rollupWatcherMap.delete(root)
      }
      const sidecarWatcher = sidecarWatcherMap.get(root)
      if (sidecarWatcher) {
        Promise.resolve(sidecarWatcher.close()).catch(() => {})
        sidecarWatcherMap.delete(root)
      }
      if (rollupWatcherMap.size === 0 && sidecarWatcherMap.size === 0) {
        void ctx.webService?.close().catch(() => {})
      }
    },
  }
  return service
}

export function createWatcherServicePlugin(ctx: MutableCompilerContext): Plugin {
  const service = createWatcherService(ctx)
  ctx.watcherService = service
  let persistentWatch = false
  let closing: Promise<void> | undefined
  const closeSnapshotResources = () => closing ??= Promise.resolve(service.closeAll())

  return {
    name: 'weapp-runtime:watcher-service',
    configResolved(config) {
      // isDev 决定编译语义，不能让开发模式的一次性快照持有常驻 watcher。
      persistentWatch = config.command === 'serve' || Boolean(config.build.watch)
      closingServices.delete(ctx.watcherService!)
      closing = undefined
    },
    async buildEnd(error) {
      if (error && !persistentWatch && !resourceOwners.has(service)) {
        await closeSnapshotResources()
      }
    },
    async closeBundle() {
      if (!persistentWatch && !resourceOwners.has(service)) {
        await closeSnapshotResources()
      }
    },
  }
}
